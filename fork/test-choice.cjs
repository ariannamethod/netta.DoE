// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {unpack,decode}=require('./codec.cjs');
const {pack,readStream}=require('./stream.cjs');
const {replay,compare}=require('./cross.cjs');
const {panel,session,local,context,requests}=require('./thread.cjs');
const {transferScores,transfers,crossGates,uniform}=require('./routes.cjs');

async function check(model){
  const lights=await readStream('examples/Nerava.txt','txt');
  const follow='How often does it flash?';
  const opening='What powers the Nerava lighthouse?';
  for(const swap of [false,true])for(const reverse of [false,true]){
    const facts=lights.map(r=>({id:r.id,text:swap?
      r.text.replace(/39|12/g,n=>n==='39'?'12':'39'):r.text}));
    const s=session(model,local(reverse?facts.reverse():facts));
    assert.equal((await s.ask(follow)).source,'unresolved');
    assert.equal((await s.ask(opening)).id,'4');
    const first=await s.ask(follow);
    assert.equal(first.form,'quote');
    assert.equal(first.id,'3');
    assert.equal(first.reply,'The Nerava lighthouse flashes once every '+(swap?12:39)+' seconds.');
    assert.equal((await s.ask('How often does the Luro lighthouse flash?')).id,'1');
    assert.equal((await s.ask(follow)).reply,'The Luro lighthouse flashes once every '+(swap?39:12)+' seconds.');
    assert.equal((await s.ask('What powers it?')).source,'unresolved');
    assert.equal((await s.ask(follow)).reason,'no-history');
    assert.equal((await s.ask('What powers the Luro lighthouse?')).source,'unresolved');
    assert.equal((await s.ask(opening)).id,'4');
    assert.equal((await s.ask('What is beauty?')).source,'dialogue');
    assert.equal((await s.ask(follow)).source,'unresolved');
    await s.ask(opening);
    s.reset();
    assert.equal((await s.ask(follow)).source,'unresolved');
  }
  assert.equal((await session(model,local([...lights,{...lights[3],id:'twin'}])).ask(opening)).reason,'tie');
  await assert.rejects(session(model,()=>[lights[0],{...lights[1],id:lights[0].id}]).ask(opening),/changed/);
  const many=Array.from({length:80},(_,i)=>'tag'+i).join(' ');
  assert.equal(requests(context(many,[]))[0].length,48);
  assert.equal((await session(model,local([{id:'late',text:many+' '+lights[3].text}])).ask(opening)).id,'late');
  assert.equal((await transferScores(model)).complete,16);
  assert.equal((await transferScores(model,'overlap')).complete,0);
  assert.equal((await transferScores(model,'roles')).complete,16);
  const neutral=uniform();
  assert.equal((await transferScores(neutral)).complete,16);
  const frozen=transfers().map(({facts,route})=>({
    records:facts,q:route[1][0],reference:route[1][1],history:[[route[0][0],route[0][1].text]]
  }));
  assert.deepEqual(crossGates([model,neutral],frozen),[[16,16],[16,16]]);
  assert.deepEqual(crossGates([model,neutral],frozen,'questionOnly'),[[0,0],[0,0]]);
  const masks=['answerOnly','questionOnly'].map(p=>session(model,local(lights),p));
  for(const s of masks)await s.ask(opening);
  const turns=await Promise.all(masks.map(s=>s.ask(follow)));
  assert.deepEqual(turns[0].queries,turns[1].queries);
  assert.deepEqual(turns[0].candidates,turns[1].candidates);
}

async function run(){
  const [worker,file]=process.argv.slice(2);
  const input=fs.readFileSync(file), {base}=decode(input), {blocks,fork}=unpack(input);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'netta-choice-'));
  try{
    const saved=path.join(dir,'public.amws'), dialogue=path.join(dir,'stream.jsonl');
    const payload=pack(blocks['votes.f32'],fork);
    fs.writeFileSync(saved,payload);
    fs.writeFileSync(dialogue,JSON.stringify(Array.from({length:base.count},(_,i)=>({
      title:base.read(i,0),text:base.read(i,1)}))));
    const model=panel(saved);
    await check(model);
    const node=(file,...args)=>execFileSync(process.execPath,[path.join(__dirname,file),...args],
      {encoding:'utf8',maxBuffer:32<<20}).trim();
    const beauty='What is beauty?';
    const free=extra=>JSON.parse(node('eight.cjs','--binary',worker,'--records',dialogue,
      '--seed','18','--json',...extra,saved,beauty)).rows;
    const logged=free(['--ballots']),plain=free([]);
    for(const [i,row] of logged.entries()){
      assert.ok(row.ballots.length>1);
      assert.equal(replay(row,model.vote),row.reply);
      assert.equal(row.ballots.length,row.votes);
      const {ballots,...rest}=row;
      assert.deepEqual(rest,plain[i]);
      assert.throws(()=>replay({...row,ballots:[{attempt:999,value:1}]},model.vote),/attempt/);
    }
    const trip=node('thread.cjs',worker,saved,dialogue,'examples/Nerava.txt','16',
      'What powers the Nerava lighthouse?','How often does it flash?',beauty,'How often does it flash?')
      .split('\n').map(s=>JSON.parse(s));
    assert.deepEqual(trip.map(t=>t.source),['facts','facts','dialogue','unresolved']);
    assert.equal(trip[2].reply,plain[1].reply);
    assert.equal(trip[2].seed,18);
    const swapped=pack(fork,blocks['votes.f32']), donor=path.join(dir,'swapped.amws');
    fs.writeFileSync(donor,swapped);
    const crossed=panel(saved,donor);
    assert.equal(crossed.sha,model.sha);
    assert.equal(crossed.fitSha,panel(donor).sha);
    assert.notEqual(crossed.sha,crossed.fitSha);
    const t=JSON.parse(node('thread.cjs','--policy','answerOnly','--fit-with',donor,
      worker,saved,dialogue,'examples/Nerava.txt','1','How often does it flash?'));
    assert.equal(t.source,'unresolved');
    assert.equal(t.fitSha,crossed.fitSha);
    assert.deepEqual(fs.readFileSync(donor),swapped);
    assert.deepEqual(fs.readFileSync(saved),payload);
    const group=compare(['A','B'].map(v=>({vote:v,fork:'F',pool:'same',reply:v,offered:['A','B']})));
    assert.deepEqual(group.varyVote,[{fixed:'F',samePool:true,changed:true,missing:[]}]);
    console.log('PASS: frozen votes, unchanged plays, switched sources, missing facts and 16 transfers');
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
run().catch(e=>{console.error(e);process.exitCode=1});
