'use strict';
const assert = require('node:assert/strict');
const {session, textProvider} = require('./engine');
const {scorer} = require('./native-vote');

async function main() {
  const {makeClock, describe} = await import('./calendar.mjs');
  let ms = Date.parse('2026-12-29T21:59:59.999Z');
  const clock = await makeClock('Asia/Jerusalem',()=>ms);
  const now = await clock();
  assert.equal(now.instant.millisecond,999);
  assert.equal(now.date.hebrew_year,5787);
  assert.equal(now.date.hebrew_month,10);
  assert.equal(now.date.hebrew_day,19);
  assert.equal(now.date.offset_minutes,120);
  assert.match(describe(now),/^2026-12-29 23:59:59/);
  ms++;
  assert.match(describe(await clock()),/^2026-12-30 00:00:00/);
  ms = Date.parse('2026-07-01T12:00:00Z');
  assert.equal((await clock()).date.offset_minutes,180);
  const utc = await makeClock('UTC',()=>-1);
  assert.equal((await utc()).instant.unix_day,-1);

  // Neutral read matrix, distinct proposal biases. No checkpoint is required.
  const weights=Buffer.alloc(7504);
  for(let i=0;i<24;i++)weights.writeFloatLE(1,(24+i)*4);
  for(let i=0;i<4;i++){
    weights.writeFloatLE(i+1,(1584+i*16)*4);
    weights.writeFloatLE(1,(1648+i*16)*4);
  }
  const scoreBatch=scorer(weights);
  const [row]=scoreBatch('hi',['hello']);
  assert.deepEqual(row.gates,[.25,.25,.25,.25]);
  assert(Math.abs(row.score-[1,2,3,4].map(Math.tanh).reduce((s,x)=>s+x,0)/4)<1e-6);
  const bad=Buffer.from(weights);
  bad.writeFloatLE(0,24*4);
  assert.throws(()=>scorer(bad)('hi',['hello']),/NoTorch scorer failed/);
  const stub={df:()=>0,hasTitle:()=>false,search:()=>[]};
  const s=session(stub,{clock,scoreBatch});
  const notes=textProvider('Virello records the earthquake at noon.');
  let observed;
  s.attach({name:'Demo',async search(request){
    observed=request.time;
    return notes.search(request);
  }});
  const answer=await s.ask('What does Virello record?');
  assert.match(answer.reply,/noon/);
  assert.deepEqual(answer.time,observed);
  assert.deepEqual(answer.time,s.history()[0].time);
  observed.date.day=0;
  answer.time.date.day=1;
  assert.notEqual(s.history()[0].time.date.day,1);
  s.attach(null);
  assert.equal(s.history().length,0);
  console.log('PASS clock, midnight, DST, negative POSIX, provider, history and native voter');
}
main().catch(e=>{console.error(e);process.exitCode=1});
