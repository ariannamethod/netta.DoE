'use strict';
const fs = require('node:fs'), assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {load} = require('./amwf');
const {core, session, textProvider} = require('./engine');
const {scorer} = require('./native-vote');
const expected = {
  '0001':'651910487b4e108cb05633aa8df9df800bf5db6c626cf72cc5a473aa5e288529',
  '0002':'2d79193b65815b43b5616136a62c7018763b9c1afc1dd653ed67d90643cd71ea'
};
async function verify(id) {
  const raw = fs.readFileSync(id+'.amwf');
  assert.equal(crypto.createHash('sha256').update(raw).digest('hex'), expected[id]);
  const blocks = load(raw), b = core(blocks), batch = scorer(blocks['votes.f32']);
  let max = 0, count = 0;
  // Match every question to its real answer and to a different dialogue turn.
  const input = Buffer.alloc(7504 + b.count*2*96);
  input.set(blocks['votes.f32']);
  const reference = [];
  let pos = 7504;
  for (let i=0; i<b.count; i++) {
    const q = b.read(i,0);
    for (const a of [b.read(i,1),b.read((i+43)%b.count,1)]) {
      const v = b.vote(q,a);
      for (const f of require('./engine').features(q,a)) pos = input.writeFloatLE(f,pos);
      reference.push(v.score,...v.gates,...v.proposals);
    }
  }
  const {stdout,status} = require('node:child_process').spawnSync('./build/doe-vote',[],{input});
  assert.equal(status,0);
  assert.equal(stdout.length,reference.length*4);
  for (const value of reference) max=Math.max(max,Math.abs(value-stdout.readFloatLE(4*count++)));
  assert(max<3e-5, String(max));
  const js=session(b), nt=session(b,{scoreBatch:batch});
  for(const s of [js,nt])s.attach(textProvider(fs.readFileSync('Fieldnotes.txt','utf8')));
  for(const q of ['What did Virello record during the earthquake?', 'How long does its battery last?',
                  'What else?', 'What is the Nembri lighthouse?', 'What are tides?', 'What is honey?']){
    const opts={branch:true,onlyBranch:q.includes('lighthouse')};
    const a=await js.ask(q,opts), c=await nt.ask(q,opts);
    assert(a.reply);
    assert.equal(a.reply,c.reply);
    assert.deepEqual(a.refs,c.refs);
  }
  console.log(id,count,'values, max absolute error',max);
}
(async()=>{for(const id of Object.keys(expected))await verify(id)})()
  .catch(e=>{console.error(e);process.exitCode=1});
