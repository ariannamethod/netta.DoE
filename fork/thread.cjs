// SPDX-License-Identifier: AGPL-3.0-only
// Learned choice between source records and a fresh dialogue turn.
'use strict';
const fs=require('node:fs'), path=require('node:path');
const {execFileSync}=require('node:child_process');
const {keys}=require('../engine');
const {readStream,weights}=require('./stream.cjs');
const {fitDifferences}=require('./learn.cjs');
const lessons=require('./lessons.cjs');

const overlap=(a,b)=>a.filter(t=>b.has(t));
const implicit=q=>/\b(it|its|there|that|they|them|their|he|she|his|her|him|those|these)\b/iu.test(q);
// Keep the surface form for provider queries, even when internal keys
// merge plurals. This keeps proper names like Barbados intact.
function surface(text){
  const map=new Map();
  for(const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]){
    const term=keys(word)[0];
    if(term&&!map.has(term))map.set(term,word);
    if(map.size===48)break;
  }
  return map;
}
const cleanKeys=s=>keys(s).filter(t=>!(/^\d+$/.test(t)));
const bounded=s=>[...new Set(s)].slice(0,48);
function context(q,history) {
  const now=keys(q), [last,prior]=history.slice(-2).reverse();
  const old=last?cleanKeys(last[0]):[], answer=last?cleanKeys(last[1]):[];
  const earlier=prior?cleanKeys(prior[0]):[], before=prior?cleanKeys(prior[1]):[];
  const introduced=answer.filter(t=>!old.includes(t));
  const forms=new Map([...history.flatMap(pair=>pair.flatMap(t=>[...surface(t)])),...surface(q)]);
  return {now,old,answer,earlier,before,introduced,forms,follow:implicit(q)};
}
// Offer the same candidates to every scoring policy at a given state.
// A provider receives only lexical requests, never a target ID.
function requests(ctx) {
  const {now,old,earlier,introduced,follow}=ctx;
  if(!now.length)return [];
  const request=t=>t.map(x=>ctx.forms.get(x)||x);
  if(!follow)return [request(now)];
  const out=[bounded([...now,...introduced,...old])];
  if(earlier.length)out.push(bounded([...now,...earlier]));
  return out.map(request);
}
function design(vote,q,c,record) {
  const all=new Set(keys((record.title||'')+' '+record.text,Infinity));
  const n=overlap(c.now,all).length;
  if(!n)return null;
  // A repeated attribute is evidence for the current turn only.
  const count=a=>Math.min(2,overlap(a,all).filter(t=>!c.now.includes(t)).length);
  const h=count(c.old), a=count(c.answer), b=count(c.before), e=count(c.earlier);
  const j=count(c.introduced), f=+c.follow;
  const full=+(n===c.now.length);
  const grounded=+(a+h+b+e>0);
  const direct=+(n>=2);
  const independent=record.text.split(/(?<=[.!?])\s+/u)
    .filter(s=>!overlap(c.now,new Set(keys(s,Infinity))).length);
  const elsewhere=+(overlap(c.introduced,new Set(keys(independent.join(' '),Infinity))).length>0);
  const weak=+(!j&&Math.max(h,a,b,e)===1&&(h===1||e===1));
  const raw=keys(record.text.replace(/[\p{L}\p{N}]+(?:[\/-][\p{L}\p{N}]+)+/gu,' '),Infinity);
  const standalone=overlap(c.now,new Set(raw)).length/c.now.length;
  const adjacent=+(c.now.length>1&&raw.some((w,i)=>w===c.now[0]&&raw[i+1]===c.now[1]));
  const gates=vote(q,record.text).gates;
  return [1,Math.min(n,3),n/c.now.length,full,direct,full*direct,+(n===1),f,
    h*f,a*f,j*f,b*f,e*f,grounded*f,grounded*f*full,+(!grounded&&f),
    f*elsewhere,f*weak,standalone,adjacent,
    ...gates.flatMap(g=>[g*full,g*direct,g*f*j])];
}
function train(vote,examples=lessons){
  const diffs=[];
  for(const [history,q,target,...others] of examples){
    const ctx=context(q,history);
    const encode=s=>s===null?Array(32).fill(0):design(vote,q,ctx,{text:s});
    const good=encode(target);
    if(!good)throw Error('Inaccessible training target');
    for(const s of target===null?others:[null,...others]){
      const bad=encode(s);
      if(bad)diffs.push(good.map((x,i)=>x-bad[i]));
    }
  }
  return fitDifferences(diffs);
}
function rank(panel,q,history,records,policy='learned'){
  // Role masks affect only ranking. Retrieval always sees the intact history.
  if(policy==='answerOnly'||policy==='questionOnly'){
    history=history.map(([u,a])=>policy==='answerOnly'?['',a]:[u,'']);
    policy='learned';
  }
  const c=context(q,history);
  if(c.follow&&!history.length&&c.now.length<=1)return {source:'unresolved',reason:'no-history'};
  const candidates=[];
  for(const record of records){
    const x=design(panel.vote,q,c,record);
    if(!x)continue;
    const terms=new Set(keys((record.title||'')+' '+record.text,Infinity));
    let score;
    switch(policy){
      case 'independent':score=overlap(c.now,terms).length-1;break;
      case 'overlap':{
        const past=c.follow?[...c.old,...c.answer,...c.earlier,...c.before]:[];
        score=overlap(bounded([...c.now,...past]),terms).length-1;
        break;
      }
      case 'structure':
      case 'roles':{
        // Hand control. Require all question keys and prefer newly
        // introduced words over words already in the question.
        if(!x[3]||(!c.follow&&c.now.length<2))continue;
        score=c.follow?2*x[10]+x[8]+x[11]+x[12]:1;
        if(score>0&&policy==='structure'){
          // Extra preference for independent evidence, adjacency and
          // a new subject at the beginning of the record.
          const head=keys(record.text,1)[0];
          score+=x[16]+x[18]+x[19]+Number(c.follow&&c.introduced.includes(head));
        }
        break;
      }
      case 'learned':score=x.reduce((s,v,i)=>s+v*panel.weights[i],0);break;
      default:throw Error('Unknown policy');
    }
    candidates.push({record,score,complete:!!x[3]});
  }
  candidates.sort((a,b)=>b.score-a.score);
  const [first,second]=candidates, result={source:c.follow?'unresolved':'dialogue',reason:'no-match'};
  if(!first||first.score<=0)return result;
  if(second&&first.score-second.score<=1e-8)
    return {source:'unresolved',reason:'tie'};
  if(!first.complete)return {source:'unresolved',reason:'partial'};
  return {source:'facts',record:first.record,margin:first.score-Math.max(0,second?.score||0)};
}
function panel(file,fitWith=file){
  const active=weights(fs.readFileSync(file));
  const donor=fitWith===file?active:weights(fs.readFileSync(fitWith));
  return {vote:active.vote,sha:active.sha,fitSha:donor.sha,...train(donor.vote)};
}
function session(model,provider,policy='learned'){
  let history=[];
  return {
    reset(){history=[]},
    async ask(q){
      if(typeof q!=='string'||!q.trim()||/[\r\n\0]/.test(q)||Buffer.byteLength(q)>65535)
        throw Error('Invalid question');
      const queries=requests(context(q,history));
      const hits=new Map();
      for(const terms of queries){
        for(const r of await provider(terms)){
          if(!r||(r.title!==undefined&&typeof r.title!=='string')||typeof r.text!=='string'||!r.text.trim()||typeof r.id!=='string'||!r.id)
            throw Error('Invalid source record');
          const prev=hits.get(r.id);
          if(prev&&(r.text!==prev.text||r.title!==prev.title))throw Error('Source changed within a turn');
          hits.set(r.id,r);
        }
      }
      const picked=rank(model,q,history,[...hits.values()],policy);
      const turn={q,queries,candidates:[...hits.keys()],source:picked.source};
      if(!picked.record){
        history=[];
        return {...turn,reason:picked.reason};
      }
      const {id,text}=picked.record;
      // Repeating the same evidence should not double its support or evict the subject.
      if(!implicit(q))history=[];
      if(history.at(-1)?.[1]!==text)history=[...history,[q,text]].slice(-2);
      return {...turn,form:'quote',id,reply:text,margin:picked.margin};
    }
  };
}
function local(records){
  const postings=new Map();
  for(const r of records)for(const t of keys((r.title||'')+' '+r.text,Infinity)){
    if(!postings.has(t))postings.set(t,[]);
    postings.get(t).push(r);
  }
  return terms=>[...new Set(terms.flatMap(t=>postings.get(keys(t)[0])||[]))];
}
module.exports={context,requests,train,rank,panel,session,local};

async function main(){
  const args=process.argv.slice(2);
  const policy=args[0]==='--policy'?args.splice(0,2)[1]:'learned';
  const fitWith=args[0]==='--fit-with'?args.splice(0,2)[1]:undefined;
  if(!['independent','overlap','roles','structure','learned','answerOnly','questionOnly'].includes(policy))
    throw Error('Unknown policy');
  const [worker,file,dialogueFile,factsFile,start,...questions]=args;
  const seed=Number(start);
  if(!questions.length||!Number.isInteger(seed)||seed<0||seed+questions.length>2**32||
     (dialogueFile==='-'&&factsFile==='-')||questions.some(q=>q.startsWith('--')))
    throw Error('node fork/thread.cjs [--policy learned] [--fit-with donor.amws] worker voice.amws dialogue.jsonl facts.jsonl seed "question" [...]');
  const model=panel(file,fitWith);
  const dialogue=await readStream(dialogueFile,'records');
  const facts=await readStream(factsFile,factsFile.endsWith('.txt')?'txt':'records');
  const s=session(model,local(facts),policy);
  for(const [i,q] of questions.entries()){
    const turn=await s.ask(q);
    turn.policy=policy;
    turn.voteSha=model.sha;
    turn.fitSha=model.fitSha;
    turn.seed=seed+i;
    if(turn.source==='dialogue'){
      const run=JSON.parse(execFileSync(process.execPath,[path.join(__dirname,'eight.cjs'),
        '--binary',worker,'--seed',String(turn.seed),'--records','-','--json',file,q],
        {input:JSON.stringify(dialogue),maxBuffer:32<<20}));
      if(run.baseSha!==model.sha||run.rows[1].q!==q)throw Error('Unexpected dialogue worker result');
      turn.reply=run.rows[1].reply;
      turn.form='growth';
    }
    console.log(JSON.stringify(turn));
  }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
