'use strict';
// Public APIs only. Record the provider's hits before the runtime filters them.
const fs=require('node:fs'), assert=require('node:assert/strict');
const {load}=require('./amwf');
const {core,session,textProvider,keys}=require('./engine');
const {scorer}=require('./native-vote');
const term='virello', question='What is Virello?', fact='Virello recorded 4.7.';
const fill=n=>Array.from({length:n},(_,i)=>'k'+i).join(' ');
function fixture(n){return (fill(n-1)+' '+fact).trim()}
const custom=text=>({name:'Raw',async search(){return [{id:'1',text}]}});
async function check(file,native){
  const bytes=fs.readFileSync(file), data=load(bytes), base=core(data);
  const options=native?{scoreBatch:scorer(data['votes.f32'])}:{};
  const ask=async (provider,q=question)=>{
    let sent, returned;
    const s=session(base,options);
    s.attach({name:provider.name,async search(request){
      sent=request.tokens; returned=await provider.search(request);return returned;
    }});
    const result=await s.ask(q,{branch:true});
    assert.equal(result.error,'');
    return {result,sent,returned};
  };
  const failed=[];
  for(const pos of [1,47,48,49,56,100,220]){
    const text=fixture(pos);
    assert.equal(keys(text,Infinity).indexOf(term)+1,pos);
    const {result,sent,returned}=await ask(textProvider(text));
    assert.deepEqual(sent,[term]);
    assert.equal(returned.length,1);
    assert.equal(returned[0].text,text);
    if(result.reply!==text||result.refs.join()!=='TXT #1')failed.push(pos);
  }
  console.log(file,native?'CPU':'JS','provider found 7/7, missing positions',failed);
  assert.deepEqual(failed,[]);
  const repeats='crowd '.repeat(90)+fact;
  assert.equal((await ask(textProvider(repeats))).result.reply,repeats);
  const multi=await ask(textProvider(fill(2000)+' '+fact));
  assert.equal(multi.returned.length,1);
  assert(multi.result.reply.endsWith(fact));
  assert(Number(multi.returned[0].id)>1);
  assert.equal(multi.result.refs[0],'TXT #'+multi.returned[0].id);
  const limit=fixture(260).padEnd(1600,' ');
  assert.equal((await ask(custom(limit))).result.reply,limit.trim());
  const edge=fill(250).padEnd(1600-fact.length,' ')+fact;
  assert.equal((await ask(custom(edge))).result.reply,edge.replace(/\s+/g,' '));
  const beyond=await ask(custom(fill(250).padEnd(1600,' ')+fact));
  assert(!beyond.result.refs.length);
  const src=textProvider(fact);
  for(const pos of [47,48,49,56,100]){
    const {result,sent,returned}=await ask(src,fill(pos-1)+' '+term);
    assert.equal(sent.length,Math.min(pos,48));
    assert.equal(sent.includes(term),pos<=48);
    assert.equal(returned.length,Number(pos<=48));
    assert.equal(result.plan.tokens.length,Math.min(pos,48));
  }
  const tooLong=await ask(src,'x '.repeat(512)+term);
  assert.equal(tooLong.result.q.length,1024);
  assert.deepEqual(tooLong.result.plan.tokens,[]);
  assert.equal(tooLong.sent,undefined);

  // A follow-up needs the carried name and the fresh term in the same record.
  const next=fill(70)+' Virello has a backup battery lasting 26 hours.';
  const follow=session(base,options);
  follow.attach(textProvider([fact,'A different battery lasts 6 hours.',next].join('\n\n')));
  assert.equal((await follow.ask('What did Virello record?')).reply,fact);
  const second=await follow.ask('How long does its battery last?');
  assert.deepEqual(second.plan.carry,[term]);
  assert.deepEqual(second.refs,['TXT #3']);
  assert.equal(second.reply,next);

  const wrong=await ask(custom(fill(150)+' Atlantis recorded 9.9.'));
  assert(!wrong.result.refs.length);
  const off=session(base,options);
  const first=await off.ask(question,{branch:true});
  off.attach(textProvider(fixture(56)));
  assert.equal((await off.ask(question,{branch:true})).reply,fixture(56));
  off.attach(null);
  assert.deepEqual(await off.ask(question,{branch:true}),first);
  assert.deepEqual(bytes,fs.readFileSync(file));
}
async function main(){
  const files=process.argv.slice(2);
  for(const file of files.length?files:['0002.amwf']){
    await check(file,false);
    await check(file,true);
  }
  console.log('PASS external records, query bound, chunking, raw limit, detach and file identity');
}
main().catch(e=>{console.error(e);process.exitCode=1});
