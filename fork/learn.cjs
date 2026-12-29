// SPDX-License-Identifier: AGPL-3.0-only
// Train on the incoming records before looking at the questions or plays.
// At selection time only recorded attempts can win. No response is inserted.
'use strict';
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const path=require('node:path');
const {keys}=require('../engine');
const tokens=s=>s.toLowerCase().match(/[+-]?\d+(?:[.:]\d+)*|[\p{L}]+/gu)||[];
const numeric=s=>/\d/.test(s);
const pairs=t=>t.slice(1).map((s,i)=>t[i]+' '+s);
const coverage=(ref,seen)=>ref.filter(x=>seen.has(x)).length/Math.max(1,ref.length);
function features(record,text) {
  const a=tokens(record.text), b=tokens(text);
  const A=new Set(a), B=new Set(b);
  const amounts=a.filter(numeric), proposed=b.filter(numeric);
  const left=pairs(a), right=pairs(b);
  const units=left.filter(numeric);
  return [coverage(a,B),coverage(b,A),coverage(left,new Set(right)),
          coverage(right,new Set(left)),coverage(amounts,new Set(proposed)),
          coverage(units,new Set(right)),Number(proposed.some(x=>!A.has(x))),
          Number(amounts.length>0 && !proposed.length)];
}
function design(base,record,text) {
  const x=features(record,text);
  return base.vote(record.title??record.text,text).gates.flatMap(g=>x.map(v=>v*g));
}
function preferences(base,records) {
  const rows=[];
  const n=Math.min(records.length,256);
  for(let i=0;i<n;i++) {
    const j=Math.floor(i*records.length/n), r=records[j], t=tokens(r.text);
    if(t.length<3)continue;
    const target=design(base,r,r.text);
    const pivot=Math.floor(t.length/2);
    const corrupt=[
      records[(j+1)%records.length].text,
      t.slice(0,pivot).join(' '),
      t.slice(pivot).concat(t.slice(0,pivot)).join(' '),
      t.map(x=>numeric(x)?x.replace(/\d/,d=>(Number(d)+1)%10):x).join(' ')
    ];
    for(const bad of corrupt) {
      if(tokens(bad).join(' ')===t.join(' ')) continue;
      const rival=design(base,r,bad);
      rows.push(target.map((v,k)=>v-rival[k]));
    }
  }
  return rows;
}
function fit(base,records) {
  return fitDifferences(preferences(base,records));
}
function fitDifferences(diffs) {
  if(!diffs.length)throw Error('No usable contrasts in this stream');
  const w=JSON.parse(execFileSync('python3',['-S',path.join(__dirname,'learn.py')],{
    input:JSON.stringify(diffs),encoding:'utf8'
  }));
  if(w.length!==32||!w.every(Number.isFinite))throw Error('Invalid temporary weights');
  return {weights:w,info:{parameters:w.length,pairs:diffs.length,
    digest:createHash('sha256').update(JSON.stringify(w)).digest('hex')}};
}
function lookup(records) {
  const index=new Map();
  for(const r of records)for(const k of keys(r.title??r.text,Infinity)) {
    if(!index.has(k))index.set(k,[]);
    index.get(k).push(r);
  }
  return q=>{
    const scores=new Map();
    for(const k of keys(q)) {
      const group=index.get(k)||[];
      for(const r of group)scores.set(r,(scores.get(r)||0)+1/Math.log2(group.length+2));
    }
    const sorted=[...scores].sort((a,b)=>b[1]-a[1]);
    if(!sorted.length)return null;
    const top=sorted.filter(x=>sorted[0][1]-x[1]<=1e-9).map(x=>x[0]);
    if(top.length===1)return top[0];
    // Several sentences can inherit the very same title. Break ties only
    // inside one document, by overlap with the sentence itself.
    if(!top[0].parent||!top.every(x=>x.parent===top[0].parent))return null;
    const terms=new Set(keys(q));
    const ranked=top.map(r=>{
      const cue=keys(r.text,Infinity);
      return [r,coverage(cue,terms)];
    }).sort((a,b)=>b[1]-a[1]);
    return ranked[0][1]>ranked[1][1]?ranked[0][0]:null;
  };
}
function apply(base,rows,records,weights,focused) {
  const find=lookup(records);
  for(const row of rows) {
    const ref=focused?records[0]:find(row.q);
    row.freeReply=row.reply;
    if(!ref||!row.reply)continue;
    const cache=new Map();
    const score=text=>{
      if(!cache.has(text)){
        const v=design(base,ref,text);
        cache.set(text,v.reduce((s,x,i)=>s+x*weights[i],0));
      }
      return cache.get(text);
    };
    let pick=row.plays.find(p=>p.text===row.reply);
    let best=score(row.reply);
    // A rival document can use the same syntax for a different value.
    // Never promote its verbatim answer as a paraphrase of this reference.
    const other=new Set(row.evidence.filter(x=>x.text!==ref.text).map(x=>x.text));
    let blocked=null;
    for(const p of row.plays) {
      const s=score(p.text);
      if(other.has(p.text)){
        if(s>best&&(!blocked||s>blocked.score))blocked={attempt:p.attempt,score:s};
        continue;
      }
      if(s>best){pick=p;best=s}
    }
    row.reply=pick.text;
    row.exactRecords=row.evidence.filter(e=>e.text===row.reply).map(e=>e.id);
    row.selection={id:ref.id,attempt:pick.attempt,margin:best-score(row.freeReply),
      blockedAttempt:blocked&&blocked.score>best?blocked.attempt:undefined,
      exactAttempt:row.plays.find(p=>p.text===ref.text)?.attempt??null};
  }
}
module.exports={fitDifferences,preferences,features,fit,lookup,apply};
