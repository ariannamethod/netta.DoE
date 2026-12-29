/* Islands 0.4. Pure inference. Provider contract in README.md. */
'use strict';
const LeoIslands = (()=>{
const words = x=>x.toLowerCase().match(/[a-z]+/g)||[];
const stop=new Set('a an the why how what who which where when do is did does was to of it they that this you me are and or in can please about tell leo'.split(' '));
const uniq=x=>[...new Set(x)], terms=s=>uniq(words(s).filter(t=>!stop.has(t)));
const hit=(x,y)=>{const b=new Set(y);return uniq(x).filter(k=>b.has(k)).length};
const overlap=(x,y)=>hit(x,y)/Math.max(1,Math.sqrt(uniq(x).length*uniq(y).length));
const grams=(v,k)=>Array.from({length:Math.max(0,v.length-k+1)},(_,i)=>v.slice(i,i+k).join(' '));
const sum=a=>a.reduce((s,x)=>s+x,0);
function features(q,a){
 const v=words(a),n=v.length,m=n>>1,t=terms(q),u=terms(a),st=x=>x.map(w=>w.slice(0,4));
 const halves=a.trim().split(/(?<=[.!?])\s+/).filter(Boolean);
 const adj=halves.slice(1).map((x,i)=>overlap(terms(halves[i]),terms(x)));
 const tri=x=>uniq(x.flatMap(w=>grams([...w],3))), qt=tri(t);
 const f=[hit(t,u)/Math.max(t.length,1),overlap(t,u),overlap(t,v.slice(0,10)),
 overlap(st(t),st(u)),hit(qt,tri(u))/Math.max(qt.length,1),overlap(words(q),v),
 overlap(v.slice(0,m),v.slice(m)),overlap(v.slice(0,8),v.slice(-8)),uniq(v).length/Math.max(n,1),
 Math.log1p(n)/6,Math.min(1,halves.length/8),adj.length?Math.min(...adj):0,sum(adj)/Math.max(1,adj.length),
 +/[.!?]["”')]?$/.test(a),+(a[0]!==undefined&&a[0].toUpperCase()===a[0]&&a[0].toLowerCase()!==a[0]),
 (a.split('"').length-1)%2,+(a.split('(').length!==a.split(')').length),Math.min(1,(a.split(',').length-1)/10),
 +stop.has(v[n-1]),u.length/Math.max(1,n)];
 for(const k of [2,3,4,6]){const p=grams(v,k);f.push(p.length?1-uniq(p).length/p.length:0)}
 return f;
}
function parliament(bytes){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(d.byteLength!==7504)throw Error('Incorrect v0.1 weight size');
 const w=Array.from({length:1876},(_,i)=>d.getFloat32(4*i,true));
 return (q,a)=>{
  const x=features(q,a).map((f,i)=>(f-w[i])/w[i+24]),prop=[],l=[];
  for(let e=0;e<4;e++){
   let v=0,gate=w[1872+e];
   for(let i=0;i<24;i++)gate+=x[i]*w[1776+4*i+e];
   for(let j=e*16;j<(e+1)*16;j++){
    let h=w[1584+j];for(let i=0;i<24;i++)h+=x[i]*w[48+64*i+j];
    h=Math.tanh(h);v+=h*w[1648+j];gate+=h*w[1712+j];
   }
   prop.push(v);l.push(gate);
  }
  const z=l.map(a=>Math.exp(a-Math.max(...l))),gates=z.map(t=>t/sum(z));
  return {score:sum(prop.map((s,i)=>s*gates[i])),gates,proposals:prop};
 };
}
const td=new TextDecoder(), view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const extra=new Set('give explain us there from with on as at a for about again more describe any now please your its an than has have had by that be been very then and could would should were happen happened happens report reported find show say said first also his her she he we my our their of these those much many here so into up during a about look like seem just let know tell last next him there them exactly often long called name names'.split(' '));
function norm(w){
 if(w.length>5&&w.endsWith('ies'))return w.slice(0,-3)+'y';
 if(w.length>5&&/(shes|ches|xes|sses)$/.test(w))return w.slice(0,-2);
 if(w.length>6&&w.endsWith('ed'))return w.slice(0,-2);
 return w.length>4&&w.endsWith('s')&&!/(ss|is|us)$/.test(w)?w.slice(0,-1):w}
function keys(s,limit=48){
 return uniq((s.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>!stop.has(w)&&!extra.has(w)&&w.length>1).map(norm)).slice(0,limit);
}
function add(m,k,id){if(!m.has(k))m.set(k,[]);m.get(k).push(id)}
function lookup(index,tokens,limit){
 const scores=new Map();
 for(const k of tokens){
  const p=index.get(k)||[],value=1/Math.log2(2+p.length);
  for(const id of p)scores.set(id,(scores.get(id)||0)+value);
 }
 return [...scores.keys()].sort((a,b)=>scores.get(b)-scores.get(a)||a-b).slice(0,limit);
}
function core(b,{label='Leo'}={}){
 const u=Array.from({length:256},(_,i)=>[i]),m=view(b['merges.u16']),rules=new Map();
 for(let i=0;i<m.byteLength;i+=4){
  const a=m.getUint16(i,true),z=m.getUint16(i+2,true);
  if(!u[a]||!u[z]||u[a].length+u[z].length>2048)throw Error('AMWF · invalid merge');
  rules.set(a*1024+z,u.length);
  u.push(u[a].concat(u[z]));
 }
 const enc=new TextEncoder();
 function encode(s){
   const out=[];
   for(const piece of s.match(/ ?[\p{L}\p{N}_]+| ?[^\p{L}\p{N}_\s]+|\s/gu)||[]){
    let v=Array.from(enc.encode(piece));
    while(v.length>1){
     let best=1024;
     for(let i=1;i<v.length;i++)best=Math.min(best,rules.get(v[i-1]*1024+v[i])??1024);
     if(best===1024)break;
     const next=[];
     for(let i=0;i<v.length;i++){
      if(i+1<v.length&&rules.get(v[i]*1024+v[i+1])===best){next.push(best);i++}
      else next.push(v[i]);
     }
     v=next;
    }
    out.push(...v);
   }
   return out;
 }
 const decode=tokens=>td.decode(Uint8Array.from(tokens.flatMap(k=>u[k])));
 const read=(id,role)=>decode(b.tokens(id,role));
 const index=new Map(),wi=view(b['queries.idx']),pi=view(b['pairs.u16']);
 for(let i=0;i<wi.byteLength;){
  const at=wi.getUint32(i,true),n=wi.getUint16(i+4,true),len=wi.getUint16(i+6,true);i+=8;
  const s=norm(td.decode(b['queries.idx'].subarray(i,i+len)));i+=len;
  for(let j=0;j<n;j++)add(index,s,pi.getUint16(at+2*j,true));
 }
 // Title lookup also covers questions made entirely of stop words.
 const titles=new Map();
 for(let i=0;i<b.count;i++)add(titles,canon(read(i,0)),i);
 function search(ts,q=''){
   const question=canon(q);
   const matches=titles.get(question)||[];
   if(!ts.length&&!matches.length&&question.split(' ').length>=2){
    for(const [title,ids] of titles)if((' '+title+' ').includes(' '+question+' '))matches.push(...ids);
   }
   return uniq([...matches,...lookup(index,ts,12)]).slice(0,12).map(id=>({
     id:String(id+1),origin:'leo',ref:label+' #'+(id+1),title:read(id,0),text:read(id,1)}));
 }
 return {read,encode,decode,count:b.count,vote:parliament(b['votes.f32']),search,
   hasTitle:q=>titles.has(canon(q)),df:k=>index.get(k)?.length||0};
}
function textProvider(text,name='TXT'){
 // Blank lines separate records. Long unbroken paragraphs are bounded.
 const docs=[],index=new Map();
 for(const p of text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split(/\n\s*\n/)){
  const clean=p.replace(/^#.*$/gm,'').trim().replace(/\s+/g,' ');
  for(let s=clean;s;){
   const k=s.length<=1200?s.length:Math.max(1,s.lastIndexOf(' ',1200)>700?s.lastIndexOf(' ',1200):1200);
   const line=s.slice(0,k);s=s.slice(k).trim();
   const id=docs.push(line)-1;
   for(const term of keys(line,Infinity))add(index,term,id);
  }
 }
 return {name,count:docs.length,record:id=>docs[id-1],async search({tokens,limit}){
  return lookup(index,tokens,limit).map(id=>({id:String(id+1),text:docs[id]}));
 }};
}
const split=s=>s.match(/.+?(?:[.!?]+["”']?(?=\s|$)|$)/g)?.map(t=>t.trim()).filter(Boolean)||[s];
const canon=s=>(s.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).join(' ');
const questionWords=new Set('what why when where how tell which can please could who is are do does would did give show will if was describe at on i any have in and what about а как где когда какой какая какое какие сколько что кто у по ли на он она оно этом там вы про мне расскажи это для ты'.split(' '));
function cues(s,limit){return keys(s,limit).filter(k=>!questionWords.has(k))}
const isMore=q=>/^(?:(?:please |and )?(?:more|tell me more|continue|go on|what else|say more|and then|дальше|ещё|еще|продолжай|расскажи ещё|что ещё))$/i.test(canon(q));
function queryPlan(q,history,base){
 const fresh=cues(q),last=history.at(-1),more=isMore(q);
 const userNamed=uniq((q.match(/\b[A-Z][a-zA-Z]{2,}\b/g)||[])
   .filter(w=>!questionWords.has(w.toLowerCase())&&(!q.startsWith(w)||!base.df(norm(w.toLowerCase())))).flatMap(w=>cues(w)));
 const hasNewName=userNamed.some(k=>!last?.focus.includes(k));
 const pronoun=/\b(it|its|there|they|that|those|their|them|this|also|he|she|his|her)\b/i.test(q)||/(?:^|\s)(?:он|она|оно|это|там|его|её|нем|ней)(?=\s|[?.,!]|$)/i.test(q);
 const follow=!!last&&!hasNewName&&(more||(!base.hasTitle(q)&&(pronoun||(/^(?:and |а )/i.test(q)&&fresh.length<=2))));
 const carry=follow?last.focus.slice(0,1):[];
 return {tokens:uniq([...(more&&last?[]:fresh),...carry]).slice(0,48),carry,fresh,
  required:userNamed,more:!!last&&more};
}
// A bounded, variable-order BPE walk. A path follows one sentence until the
// recent context licenses a different next token. Branches never split words.
// Gate on two completed words and keep source positions for an audit trail.
function weave(base,island,ts,required){
 const tapes=[],index=new Map(),novel=new Map(),seen=new Set();
 const pair=(a,b)=>a*1024+b;
 for(const d of island){
  for(const sentence of split(d.text).slice(0,5)){
   if(sentence.length>340||sentence.length<16||/[0-9"“”]/.test(sentence)||!/[.!?]$/.test(sentence))continue;
   const v=base.encode(sentence);
   if(v.length>176||v.length<6)continue;
   const i=tapes.length;
   tapes.push({d,sentence,v});seen.add(sentence.toLowerCase());
   for(let j=2;j<v.length;j++){
    if(!base.decode([v[j]]).startsWith(' '))continue;
    add(index,pair(v[j-2],v[j-1]),[i,j]);
   }
  }
 }
 const supported=k=>k.some(w=>ts.includes(w));
 let work=0;
 for(let start=0;start<tapes.length;start++){
  const first=tapes[start];
  if(!supported(keys(first.sentence)))continue;
  const path=[];
  for(let j=0;j<first.v.length;j++){
   if(j>=3){
    const neighbors=index.get(pair(path[j-2],path[j-1]))||[];
    for(const [to,k] of neighbors.slice(0,80)){
     if(++work>24000)return [...novel.values()];
     const second=tapes[to];
     if(first.d===second.d||first.v[j]===second.v[k]||second.v.length-k<3)continue;
     let n=2;
     while(n<18&&n<k&&n<j&&path[j-1-n]===second.v[k-1-n])n++;
     let bridge=base.decode(path.slice(j-n));
     if(!bridge.startsWith(' ')){
        if(!bridge.includes(' '))continue;
        bridge=bridge.slice(bridge.indexOf(' '));
     }
     bridge=bridge.trim();
     if(!/\b(?:are|is|was|were|as|of|the|can|to|like|in|when|for|at|from|and|or|by|with|has|that|which|an|a)$/i.test(bridge))continue;
     if(words(bridge).length<2||!supported(keys(bridge))||/[.,;:!?]/.test(bridge))continue;
     const a=base.decode(path),b=base.decode(second.v.slice(k)),made=a+b;
     // Do not detach a tail from its subject. A topic qualifier present
     // in the dropped prefix and source question must survive the switch.
     const oldHead=base.decode(second.v.slice(0,k));
     const kept=keys(a),dropped=keys(oldHead).filter(w=>!kept.includes(w));
     if(dropped.length)continue;
     if(first.d.title&&keys(first.d.title).some(k=>kept.includes(k)&&!ts.includes(k)))continue;
     if(!keys(a).length||words(b).length<2)continue;
     if(second.d.title.startsWith('Tell me: ')||first.d.title.startsWith('Tell me: '))continue;
     if(/^(?:on|when|while|if|under|before|after|for|at)\s/i.test(a)&&!a.includes(',')&&!/^(?:[Aa]t|[Ff]or)\s+[A-Z]/.test(a))continue;
     const content=ts.filter(t=>keys(first.d.title).includes(t));
     if(first.d.title&&second.d.title&&content.length>1&&hit(content,keys(second.d.title))<content.length)continue;
     if(!b.startsWith(' ')||seen.has(made.toLowerCase())||novel.has(made)||
        island.some(d=>d.text.toLowerCase().includes(made.toLowerCase())))continue;
     if([first,second].some(t=>t.d.origin==='source')&&
        (made.slice(1).match(/\b[A-Z][a-z]{2,}\b/g)||[]).some(w=>!ts.includes(norm(w.toLowerCase()))))continue;
     if(!required.every(w=>keys(made).includes(w))||/[\uFFFD]|(\b\w+\b)(?:\s+\1){2}/i.test(made))continue;
     // Stay on the new supported path through its end. Every proposed next
     // token, including the branch itself, occurred after the previous pair.
     const out=path.slice();
     for(let pos=k;pos<second.v.length;pos++){
       if(out.at(-2)!==second.v[pos-2]||out.at(-1)!==second.v[pos-1])throw Error('unsupported transition');
       out.push(second.v[pos]);
     }
     const actual=base.encode(made);
     if(actual.length!==out.length||actual.some((v,i)=>v!==out[i]))continue;
     const lex=keys(made);
     const match=ts.filter(t=>lex.includes(t));
     const refs=[first.d.ref,second.d.ref];
     const kind=first.d.origin===second.d.origin?first.d.origin:'mixed';
     novel.set(made,{text:made,refs,kind,matches:match,anchor:0,sentences:1,first:0,
      trace:{bridge,at:j,tokens:out.length,support:n,left:a,right:b,from:first.sentence,to:second.sentence}});
     if(novel.size>=64)return [...novel.values()];
    }
   }
   path.push(first.v[j]);
  }
 }
 return [...novel.values()];
}
// Score whole native answers, external records, combinations, and BPE paths.
function session(base,{window=24,clock=null,scoreBatch=null}={}){
 if(!Number.isInteger(window)||window<1||window>256)throw Error('Invalid window');
 let memory=[],provider=null,epoch=0;
 function attach(p){
   if(p&&typeof p.search!=='function')throw Error('Expected a source with search()');
   provider=p;memory=[];epoch++;
 }
 async function ask(q,{use=true,commit=true,branch=false,onlyBranch=false}={}){
  q=String(q).trim().slice(0,1024);
  if(!q)throw Error('Пустой вопрос');
  const ticket=epoch,external=use?provider:null,hist=use?memory:[];
  const time=clock?await clock():undefined;
  if(ticket!==epoch)throw Error('Session changed while reading the clock');
  const plan=queryPlan(q,hist,base),ts=plan.tokens;
  const native=base.search(ts,plan.carry.length?'':q);
  let outside=[],error='';
  if(external&&ts.length){
   try{
    const rows=await external.search({question:q,tokens:ts.slice(),carry:plan.carry.slice(),limit:8,time:time&&structuredClone(time)});
    if(!Array.isArray(rows))throw Error('Expected records');
    outside=rows.slice(0,8).filter(x=>x&&typeof x.text==='string'&&x.text.trim()).map((x,i)=>({
      id:String(x.id??i+1),origin:'source',ref:String(external.name||'Source')+' #'+String(x.id??i+1),text:x.text.slice(0,1600).replace(/\s+/g,' ').trim(),title:''}));
   }catch(e){error=String(e.message||e)}
  }
  if(ticket!==epoch)throw Error('Источник или контекст изменился. Повтори запрос.');
  const island=native.concat(outside),freq=new Map();
  for(const d of island){
   // The query is bounded. Match all indexed terms in a bounded source record.
   d.keys=d.origin==='source'?cues(d.text,Infinity):cues(d.title||d.text);
   d.hits=ts.filter(t=>d.keys.includes(t));
   for(const k of d.hits)freq.set(k,(freq.get(k)||0)+1);
  }
  const weights=ts.map(k=>1+Math.log((1+island.length)/(1+(freq.get(k)||0))));
  const coverage=matches=>sum(ts.map((k,i)=>matches.includes(k)?weights[i]:0))/Math.max(sum(weights),1);
  const candidates=[],english=/[a-z]/i.test(q)&&!/[^\x00-\x7f]/.test(q.replace(/[’“”—–…]/g,''));
  const required=plan.required,topic=plan.carry[0];
  const historyRefs=new Set(hist.filter(h=>h.focus[0]===topic).flatMap(h=>h.refs));
  const sourceKeys=uniq(outside.flatMap(d=>d.hits));
  const anchors=ts.filter(k=>!base.df(k)&&sourceKeys.includes(k)&&(!plan.carry.length||k===topic));
  const needed=uniq([...required,...anchors]);
  const record=(d,text,anchor,matches,fit,extra={})=>({text,refs:[d.ref],matches,kind:d.origin,anchor,
   fit,sentences:split(text).length,first:0,origin:d,...extra});
  for(const d of island){
   const same=!!d.title&&!plan.carry.length&&canon(q)===canon(d.title);
   const phrase=!!d.title&&!ts.length&&canon(q).length>0&&(' '+canon(d.title)+' ').includes(' '+canon(q)+' ');
   if(!d.hits.length&&!same&&!phrase)continue;
   const matches=d.hits;
   d.fit=(same||phrase)?1:coverage(matches);
   candidates.push(record(d,d.text,+same,matches,d.fit));
  }
  const local=candidates.filter(c=>c.kind==='leo'),remote=candidates.filter(c=>c.kind==='source');
  for(const a of local)for(const b of remote){
   if(topic||/^(what (colou?r|time|size|date|price|number|magnitude)|how (long|much|many|often|far)|when|where)\b/i.test(q))continue;
   if(!a.matches.length||a.origin.keys.some(k=>!ts.includes(k)))continue;
   const common=a.matches.filter(k=>b.matches.includes(k));
   const lead=split(a.text)[0];
   if(!common.some(k=>keys(lead).includes(k))||!b.matches.some(k=>!a.matches.includes(k)))continue;
   if(b.text.toLowerCase().includes(lead.toLowerCase()))continue;
   const together=uniq([...a.matches,...b.matches]);
   candidates.push(record(b.origin,lead+' '+b.text,0,together,coverage(together),{
       refs:[a.refs[0],b.refs[0]],kind:'mixed',lead}));
  }
  const walked=(branch||onlyBranch)&&english?weave(base,island,ts,needed):[];
  for(const c of walked){c.fit=coverage(c.matches);candidates.push(c)}
  const input=plan.carry.length?q+' '+ts.join(' '):q;
  const votes=scoreBatch?scoreBatch(input,candidates.map(c=>c.text)):null;
  for(const [i,c] of candidates.entries()){
    const v=votes?votes[i]:base.vote(input,c.text);
    const precision=hit(words(q).filter(w=>!stop.has(w)&&w.length>=4),words(c.text));
    const sameTitle=c.kind==='leo'&&c.origin&&c.origin.keys.length?hit(c.origin.keys,ts)/c.origin.keys.length:0;
    const semantic=.22*Math.min(4,precision)+5*c.fit+1.45*c.anchor+
      .28*sameTitle+(c.kind==='mixed'?.46:0);
    c.gates=v.gates;c.proposals=v.proposals;c.neural=v.score;c.base=semantic;
    c.total=semantic+(english?.85*Math.tanh(v.score/4):0);
  }
  let show=candidates.filter(c=>{
    if(c.anchor)return true;
    if(!needed.every(t=>c.matches.includes(t)))return false;
    if(topic&&!c.matches.includes(topic))return false;
    if(plan.more&&c.refs.some(r=>historyRefs.has(r)))return false;
    if(topic&&plan.more&&c.matches.includes(topic))return true;
    if(topic&&!plan.more&&plan.fresh.length&&!hit(c.matches,plan.fresh)&&
       plan.fresh.some(t=>freq.has(t)))return false;
    return c.fit>=.50||(c.kind!=='leo'&&!!needed.length&&c.matches.length>=2)||
      (topic&&!!hit(c.matches,plan.fresh));
  }).sort((a,b)=>b.total-a.total);
  if(onlyBranch&&show.some(c=>c.trace&&c.fit>.999))
    show=show.filter(c=>c.trace&&c.fit>.999);
  const chosen=show[0];
  const focus=plan.carry.length?plan.carry:uniq([...needed,...ts.filter(k=>chosen?.matches.includes(k)).sort((a,b)=>(freq.get(a)||0)-(freq.get(b)||0))]).slice(0,3);
  const reply=chosen?.text||'';
  if(chosen&&commit&&use){
    memory.push({user:q,leo:reply,focus,refs:chosen.refs.slice(),time:time&&structuredClone(time)});memory=memory.slice(-window);epoch++;
  }
  // A BPE bridge can draw from one origin or both. Its form is independent of its route.
  const replyForm=!chosen?'empty':chosen.trace?'bpe':chosen.lead?'mixed':
    chosen.kind==='source'?'source-record':'corpus-reply';
  return {q,reply,replyForm,time,walks:walked.length,kind:chosen?.kind||'empty',refs:chosen?.refs||[],plan,island,candidates:show,english,error};
 }
 return {ask,attach,clear:()=>attach(provider),history:()=>JSON.parse(JSON.stringify(memory))};
}
// AMWF v1 has no variant field. Use the file stem as a display label for imports.
const fileLabel=name=>name.replace(/\.amwf$/i,'').trim()||'AMWF';
return {core,textProvider,session,features,keys,canon,terms,fileLabel,parliament};
})();
if(typeof module!=='undefined')module.exports=LeoIslands;
