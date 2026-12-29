'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {load}=require('./amwf');
const {core,session,textProvider}=require('./engine');
const {append}=require('./remember');
const {scorer}=require('./native-vote');

async function test(){
  const raw=fs.readFileSync('0002.amwf'), original=load(raw);
  const q='How often does the Nerava lighthouse flash?';
  const answer=textProvider(fs.readFileSync('examples/Nerava.txt','utf8')).record(3);
  const out=append(raw,q,answer), copy=load(out);
  assert.equal(copy.count,original.count+1);
  for(const key of ['votes.f32','merges.u16'])assert.deepEqual(copy[key],original[key]);
  for(let i=0;i<original.count;i++)
    for(const role of [0,1])assert.deepEqual(copy.tokens(i,role),original.tokens(i,role));
  assert.throws(()=>append(out,q,answer));
  assert.throws(()=>append(raw,q,undefined));
  assert.deepEqual(raw,fs.readFileSync('0002.amwf'));
  const saved=core(copy,{label:'Saved'});
  assert(saved.df('nerava')>0);
  for(const native of [true,false]){
    const fresh=b=>session(core(b,{label:'Saved'}),{scoreBatch:native?scorer(b['votes.f32']):null});
    assert.equal((await fresh(original).ask(q)).reply,'');
    const s=fresh(copy);
    assert.equal((await s.ask(q)).reply,answer);
    const r=await s.ask('How often does it flash?');
    assert.deepEqual(r.refs,['Saved #2754']);
    assert.equal(r.reply,'The Nerava lighthouse flashes once every 39 seconds.');
  }
  // Consecutive writes exercise all four starting positions within a byte.
  let next=out; const positions=new Set();
  for(const ch of ['a','b','c','d']){
    positions.add(load(next).nt%4);
    next=append(next,'zz '+ch,'a!');
    const b=core(load(next));
    assert.equal(b.read(b.count-1,0),'zz '+ch);
    assert.equal(b.read(b.count-1,1),'a!');
  }
  assert.equal(positions.size,4);
  console.log('PASS explicit recall, frozen experts, original tokens and detached follow-up');
}
test().catch(e=>{console.error(e);process.exitCode=1});
