'use strict';
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const ask=(...args)=>JSON.parse(execFileSync(process.execPath,['run.js','--trace',...args],{encoding:'utf8'}));
const kettle='What is a kettle?', lighthouse='What is the Nerava lighthouse?';
const r=ask(kettle);
assert.equal(r.modelName,'netta.DoE');
assert.equal(r.variant,'Leo');
assert.equal(r.route,'corpus');
assert.equal(r.checkpoint,'0002.amwf');
assert.deepEqual(r.sources,['Leo #1950']);
assert.equal(r.replyForm,'corpus-reply');
assert.equal(r.options,1);
assert.equal(ask('--branch',kettle).answer,r.answer);
assert.equal(ask('What is music?').options,12);
assert.equal(ask('--branch','What is memory?').replyForm,'bpe');
const source=['--txt','examples/Nerava.txt'];
assert.equal(ask(...source,lighthouse).replyForm,'mixed');
assert.equal(ask(...source,'--branch',lighthouse).replyForm,'bpe');
assert.equal(ask(...source,'How often does the Nerava lighthouse flash?').replyForm,'source-record');
assert.equal(ask('Zxqvqzz?').replyForm,'empty');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'doe-'));
try{
 const file=path.join(dir,'Sample.amwf');
 fs.copyFileSync('0002.amwf',file);
 const other=ask('--model',file,kettle);
 assert.equal(other.variant,'Sample');
 assert.equal(other.route,'corpus');
 assert.equal(other.checkpoint,'Sample.amwf');
 assert.deepEqual(other.sources,['Sample #1950']);
 assert.deepEqual(other.gates,r.gates);
 assert.equal(other.answer,r.answer);
 assert.deepEqual(ask('--model',file,'--label','Custom',kettle).sources,['Custom #1950']);
} finally {fs.rmSync(dir,{recursive:true,force:true})}
// Give the only bridge the largest possible neural advantage in the default reader.
async function checkMemoryRanking(){
 const {core,session}=require('./engine');
 const base=core(require('./amwf').load(fs.readFileSync('0002.amwf')));
 const q='What is memory?';
 const ordinary=await session(base).ask(q,{branch:true});
 const joins=ordinary.candidates.filter(c=>c.trace);
 assert.equal(joins.length,1);
 const scoreBatch=(_,answers)=>answers.map(a=>({score:a===joins[0].text?1e6:-1e6}));
 const forced=await session(base,{scoreBatch}).ask(q,{branch:true});
 assert.deepEqual(forced.refs,['Leo #28']);
 assert.equal(forced.reply,ordinary.reply);
 const gap=forced.candidates[0].total-forced.candidates.find(c=>c.trace).total;
 assert(Math.abs(gap-.03)<1e-9);
}
checkMemoryRanking().then(()=>console.log('PASS: labels, five reply forms and the memory ranking control'))
 .catch(e=>{console.error(e);process.exitCode=1});
