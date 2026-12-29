// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {decode,unpack}=require('./codec.cjs');
const {pack,weights,sentences}=require('./stream.cjs');
const {lookup,apply}=require('./learn.cjs');
const {router}=require('./route.cjs');
const {sample}=require('./sample.cjs');
const [worker,model]=process.argv.slice(2);
const original=fs.readFileSync(model);
const {blocks,fork}=unpack(original), {base}=decode(original);
const payload=pack(blocks['votes.f32'],fork);
assert.equal(payload.length,15056);
assert.deepEqual(payload.subarray(48),Buffer.concat([blocks['votes.f32'],fork]));
assert.deepEqual(weights(payload).fork,fork);
for(const i of [0,4,6,8,12,16,48,15055]) {
  const broken=Buffer.from(payload);
  broken[i]^=1;
  assert.throws(()=>weights(broken),/envelope/);
}
assert.throws(()=>weights(Buffer.concat([payload,Buffer.from('hidden')])),/envelope/);
const nan=Buffer.from(fork);
nan.writeFloatLE(NaN,192);
assert.throws(()=>weights(pack(blocks['votes.f32'],nan)),/weights/);
const half=sample(base,'1376:1'), quarter=sample(base,'688:1');
const idx=new Set(half.selected);
assert.ok(quarter.selected.every(i=>idx.has(i)));
assert.deepEqual(sample(base,half.info.bytes+'b:1').selected,half.selected);
assert.throws(()=>sample(base,'0:1'));
const windows=sentences([{id:'dock',title:'Station Nerava',text:'Nerava is a station. The wind is calm.'}]);
assert.equal(lookup(windows)('Nerava wind').sentence,2);
assert.equal(lookup([...windows,{...windows[1],parent:'other'}])('Nerava wind'),null);
const route=router([{id:'a',title:'wind turbine'},{id:'b',title:'night ferry'}]);
assert.equal(route('night wind'),'dialogue');
assert.equal(route('wind wind'),'dialogue');
assert.equal(route('How does a wind turbine work?'),'facts');
// A fluent answer from another record should never displace the free
// winner just because its phrasing looks like that of the missing answer.
const foreign='Its timezone is Asia/Thimphu.';
const originalReply='Minsk is a city in Belarus.';
const trial={q:'Minsk timezone',reply:originalReply,
  plays:[{attempt:1,text:originalReply},{attempt:2,text:foreign}],
  evidence:[{id:'two',text:foreign}]};
apply(base,[trial],[{id:'one',title:'Minsk timezone',text:'Its timezone is Europe/Minsk.'},
  {id:'two',title:'Thimphu timezone',text:foreign}],Array(32).fill(1),false);
assert.equal(trial.selection.blockedAttempt,2);
assert.equal(trial.reply,originalReply);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'amws-'));
try {
  const bare=path.join(dir,'test.amws');
  fs.writeFileSync(bare,payload,{mode:0o600});
  const notes=fs.readFileSync(path.join(__dirname,'../examples/Nerava.txt'),'utf8');
  const q='How often does the Nerava lighthouse flash?';
  const run=(opts,input,questions=[q],file=bare)=>JSON.parse(execFileSync(process.execPath,
    [path.join(__dirname,'eight.cjs'),'--binary',path.resolve(worker),'--json',...opts,file,...questions],
    {input,cwd:dir,env:{...process.env,TMPDIR:dir},stdio:['pipe','pipe','pipe'],maxBuffer:16<<20}));
  for(const data of ['', '[]','[{"text":"one"}]', '{"id":2,"text":"x"}\n{"id":"2","text":"y"}',
                     Buffer.from([255])])assert.throws(()=>run(['--records','-'],data));
  assert.throws(()=>run([],''));
  assert.throws(()=>run(['--text','-','--active','33'],notes));
  assert.throws(()=>run(['--text','-','--active','1','--omit','2'],notes));
  const source=['--text','-','--learn'];
  const first=run(source,notes);
  assert.equal(first.learned.parameters,32);
  assert.equal(first.stream.count,4);
  const records=notes.trim().split('\n\n').map(text=>JSON.stringify({text})).join('\n');
  const again=run(['--records','-','--learn'],records);
  assert.deepEqual(again.learned,first.learned);
  assert.deepEqual(again.rows,first.rows);
  const swapped=notes.replace(/12|39/g,n=>n==='12'?'39':'12');
  const second=run(source,swapped);
  for(const [result,text,delay] of [[first,notes,39],[second,swapped,12]]) {
    const free=run(['--text','-'],text);
    result.rows.forEach((r,i)=>{
      assert.deepEqual(r.plays,free.rows[i].plays);
      assert.equal(r.freeReply,free.rows[i].reply);
      assert.equal(r.reply,'The Nerava lighthouse flashes once every '+delay+' seconds.');
      assert.equal(r.plays.find(p=>p.attempt===r.selection.attempt).text,r.reply);
      assert.equal(r.exactRecords[0],'3');
    });
  }
  const facts=path.join(dir,'facts.jsonl');
  fs.writeFileSync(facts,records);
  const turns=execFileSync(process.execPath,[path.join(__dirname,'route.cjs'),path.resolve(worker),
    bare,'-',facts,'7',q,'What is beauty?',q],{input:records,cwd:dir,encoding:'utf8'})
    .trim().split('\n').map(line=>JSON.parse(line));
  assert.deepEqual(turns.map(t=>t.source),['facts','facts','dialogue','dialogue','facts','facts']);
  assert.deepEqual(turns.map(t=>t.seed),[7,7,8,8,9,9]);
  assert.equal(turns[1].reply,first.rows[1].reply);
  assert.equal(turns[3].learned,undefined);
  fs.unlinkSync(facts);
  const other=run([...source,'--sentences'],notes.replace('39 seconds.', '39 seconds. Its lens rotates.'));
  assert.equal(other.stream.count,5);
  assert.notEqual(other.learned.digest,first.learned.digest);
  const questions=['What is music?','What is beauty?'];
  const originalFile=path.resolve(model);
  const control=run(['--omit','3'],undefined,questions,originalFile);
  const masked=run(['--active','124'],undefined,questions,originalFile);
  assert.deepEqual(masked.rows.map(r=>r.count),[4,7,4,7]);
  for(const r of masked.rows)if(r.count===7)r.count=8;
  assert.deepEqual(masked.rows,control.rows);
  assert.deepEqual(fs.readFileSync(model),original);
  assert.deepEqual(fs.readFileSync(bare),payload);
  assert.deepEqual(fs.readdirSync(dir),['test.amws']);
  console.log('AMWS integrity, source swaps, learning, windows, nested samples and active masks passed');
} finally {
  fs.rmSync(dir,{recursive:true,force:true});
}
