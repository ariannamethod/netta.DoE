// SPDX-License-Identifier: AGPL-3.0-only
// Each mask replays the whole trajectory. Never infer influence from gate mass.
'use strict';
const {execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');
const path = require('node:path');

function compare(full, masked) {
  assert.equal(full.omitted, null);
  assert.equal(full.rows.length, 24);
  const gates = [0,0,0,0];
  let scored = 0, changed = 0, outside = 0;
  for (let i=0; i<full.rows.length; i+=2) {
    const a = full.rows[i], b = full.rows[i+1];
    assert.equal(a.count,4);
    assert.equal(b.count,8);
    assert.equal(a.seed,b.seed);
    assert.equal(a.q,b.q);
    scored += b.fork.scored;
    gates.forEach((_,j)=>{gates[j]+=b.fork.gates[j]});
    changed += Number(a.reply !== b.reply);
    outside += Number(!!b.reply && !a.plays.some(p=>p.text===b.reply));
  }
  assert.ok(scored>0);
  assert.equal(masked.length,4);
  const masks = masked.map((trial,j)=>{
    assert.equal(trial.omitted,j+1);
    assert.equal(trial.baseSha,full.baseSha);
    assert.equal(trial.forkSha,full.forkSha);
    assert.equal(trial.rows.length,full.rows.length);
    const replies=[], pools=[];
    trial.rows.forEach((row,i)=>{
      const ref=full.rows[i];
      if (i%2===0) return assert.deepEqual(row,ref);
      assert.equal(row.count,8);
      assert.equal(row.seed,ref.seed);
      assert.equal(row.q,ref.q);
      if (row.reply!==ref.reply) replies.push(row.q);
      if (!sameTexts(row.plays,ref.plays)) pools.push(row.q);
    });
    return {omitted:j+1, gate:gates[j]/scored, changed:replies.length, replies, pools};
  });
  return {changed,outside,scored,masks};
}
function sameTexts(left,right) {
  return left.length===right.length && left.every((p,i)=>p.text===right[i].text);
}
module.exports={compare};
if (require.main===module) {
  const [binary,model] = process.argv.slice(2);
  if (!binary || !model) throw Error('node fork/ablate.cjs worker model-8.amwf');
  function run(...options) {
    const args=[path.join(__dirname,'eight.cjs'),'--binary',binary,'--test','--json',...options,model];
    return JSON.parse(execFileSync(process.execPath,args,{maxBuffer:32<<20}));
  }
  const full=run();
  console.log(JSON.stringify(compare(full,[1,2,3,4].map(i=>run('--omit',String(i)))),null,2));
}
