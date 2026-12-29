#!/usr/bin/env node
'use strict';
// node test.cjs path/to/voice-8.amwf [path/to/previous-voice.amwf]
const {decode}=require('./codec.cjs'),assert=require('node:assert/strict'),fs=require('node:fs');
const b=fs.readFileSync(process.argv[2]),voice=decode(b);
assert.equal(voice.fork.length,7504);
assert.equal(voice.b.length+7584,b.length);
if(process.argv[3])assert.deepEqual(voice.b,fs.readFileSync(process.argv[3]));
for(const i of [0,4,6,8,12,16,48,80,b.length-7505,b.length-7504,b.length-1]){
 const bad=Buffer.from(b);bad[i]^=1;
 assert.throws(()=>decode(bad),'byte '+i);
}
assert.throws(()=>decode(b.subarray(0,-1)));
const {execFileSync}=require('node:child_process'),path=require('node:path');
const native=process.env.DOE_NATIVE;
function run(args){
 return JSON.parse(execFileSync(process.execPath,[path.join(__dirname,'eight.cjs'),'--test','--json',...args,process.argv[2]],{maxBuffer:32<<20})).rows;
}
const rows=run([]);
assert.equal(rows.length,24);
for(let i=0;i<rows.length;i+=2){
 let a=rows[i],c=rows[i+1];
 assert.equal(a.count,4);assert.equal(c.count,8);assert.equal(a.seed,c.seed);
 assert.equal(a.q,c.q);assert.equal(a.fork.scored,0);
 assert.equal(c.fork.forks,c.fork.tri+c.fork.quad);
 assert.ok(c.fork.scored>=2*c.fork.forks);
 assert.ok(c.plays.length<=64 && a.plays.length<=64);
}
if(native){
 const ref=run(['--native',native]);
 assert.equal(ref.length,rows.length);
 for(let i=0;i<rows.length;i++){
  assert.equal(rows[i].reply,ref[i].reply);
  assert.deepEqual(rows[i].plays,ref[i].plays);
  assert.equal(rows[i].fork.redirected,ref[i].fork.redirected);
  for(let j=0;j<4;j++)assert.ok(Math.abs(rows[i].fork.gates[j]-ref[i].fork.gates[j])<1e-4);
 }
}
console.log('12 damage checks and 24 runs passed. Native comparison '+(native?'enabled':'off'));

// A second read of modified payloads with valid digests exercises data checks.
for (const [slot,value] of [[0,NaN],[24,0],[47,-1],[1875,Infinity]]) {
  const bad=Buffer.from(b);
  bad.writeFloatLE(value,b.length-7504+4*slot);
  require('node:crypto').createHash('sha256').update(bad.subarray(80)).digest().copy(bad,16);
  assert.throws(()=>decode(bad),/Invalid FORK/);
}
assert.ok(rows.some(r=>r.fork.redirected>0),'FORK never changed a draw');
const minus=run(['--omit','3',...(native?['--native',native]:[])]);
for (let i=0;i<rows.length;i+=2) assert.deepEqual(minus[i],rows[i]);
assert.ok(minus.some((r,i)=>r.plays.some((p,j)=>p.text!==rows[i].plays[j]?.text)),
          'mask did not change any play');
const {trace}=require('./trace.cjs');
const example=[{count:8,reply:'a new ending',plays:[]}];
trace(example,'play 1 1 2 a new ending\nplay 1 2 1 an exact record\nfork 1 0 0 0 0 0 0 0 0 0\n',
      1,[{id:'R',text:'an exact record'}]);
assert.equal(example[0].plays[0].startRecord,'R');
assert.deepEqual(example[0].exactRecords,[]);
assert.deepEqual(example[0].evidence,[{id:'R',attempt:2,text:'an exact record'}]);
assert.throws(()=>trace([{count:8,reply:'invented',plays:[]}],
  'play 1 1 1 actual\nfork 1 0 0 0 0 0 0 0 0 0\n',1,[]),/Incomplete trace/);
console.log('FORK mask, finite scales, provenance and winner membership passed');

if(process.argv[3]){
  const cli=path.resolve(__dirname,'..','run.js');
  function islands(model) {
    const text=execFileSync(process.execPath,[cli,'--trace','--label','Test','--model',model,
      '--txt',path.resolve(__dirname,'..','examples','Nerava.txt'),
      'How often does the Nerava lighthouse flash?','What powers it?'],
      {encoding:'utf8',stdio:['ignore','pipe','pipe']});
    return text.replace(/"checkpoint": ".+?",/g,'');
  }
  assert.equal(islands(process.argv[2]),islands(process.argv[3]));
}
