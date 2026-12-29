'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),engine=require('./engine'),{load}=require('./amwf');
const db=fs.readFileSync('Fieldnotes.txt','utf8');
(async()=>{
 for(const id of ['0001','0002']){
  const b=engine.core(load(fs.readFileSync(id+'.amwf'))),s=engine.session(b);
  const ask=async(q,opts={})=>s.ask(q,{branch:true,...opts});
  assert.equal((await ask('What makes me different?')).reply,b.read(8,1));
  assert.equal((await ask('Who are you?')).reply,b.read(0,1));
  const q='What did Virello record during the earthquake?';
  s.attach(engine.textProvider(db));
  assert.match((await ask(q)).reply,/4\.7/);
  assert.match((await ask('How long does its battery last?')).reply,/26 hours/);
  assert.match((await ask('What else?')).reply,/Lake Eno/);
  const mixed=await ask('What is the Nembri lighthouse?',{onlyBranch:true});
  assert(mixed.candidates[0].trace);
  assert.match(mixed.reply,/love at a distance/);
  const h=s.history();
  assert.equal(h[0].user,q);assert(h[0].leo.includes('4.7'));h[0].leo='modified';
  assert.notEqual(s.history()[0].leo,'modified');
  s.attach(engine.textProvider(db.replace('4.7','5.3')));
  assert.equal(s.history().length,0);
  assert.match((await ask(q)).reply,/5\.3/);
  s.attach(null);
  assert.equal((await ask(q)).reply,'');
  let resolve;
  s.attach({name:'delayed',search:()=>new Promise(r=>{resolve=r})});
  const pending=ask(q);s.attach(null);resolve([{id:1,text:'Virello earthquake station 8.1'}]);
  await assert.rejects(pending);assert.equal(s.history().length,0);
  for(let i=0;i<30;i++)await ask('Hello');
  assert.equal(s.history().length,24);
  console.log(id,'PASS');
 }
})().catch(e=>{console.error(e);process.exitCode=1});
