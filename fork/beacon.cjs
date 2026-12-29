// SPDX-License-Identifier: AGPL-3.0-only
// Replay the seven retrieved records from the public fixtures, in search order.
// The worker receives no answer key. The swapped condition keeps order and IDs.
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const [worker, model, runs='16'] = process.argv.slice(2);
const n = Number(runs);
if (!worker || !model || !Number.isInteger(n) || n<1 || n>32)
  throw Error('node fork/beacon.cjs worker model-8.amwf [1..32]');
const q = 'How often does the Nerava lighthouse flash?';
const read = name => fs.readFileSync(path.join(__dirname,'..',name),'utf8').trim().split(/\r?\n\r?\n/);
const notes = read('examples/Nerava.txt'), field = read('Fieldnotes.txt');
const hits = [...[3,1,4,2].map(i=>({id:'notes-'+i,text:notes[i-1]})),
              ...[7,6,11].map(i=>({id:'field-'+i,text:field[i-1]}))];
assert.match(hits[0].text,/Nerava.*39 seconds/);
assert.match(hits[1].text,/Luro.*12 seconds/);
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'fork-island-'));
const file = path.join(dir,'island.json');
const before = fs.readFileSync(model);
function run(label, records, ...options) {
  if (records.length) fs.writeFileSync(file,JSON.stringify(records));
  const args=[path.join(__dirname,'eight.cjs'),'--binary',worker,'--json','--seed','0',
              ...(records.length?['--island',file]:[]), ...options,model,...Array(n).fill(q)];
  const trial=JSON.parse(execFileSync(process.execPath,args,{maxBuffer:32<<20}));
  const rows=trial.rows;
  assert.equal(rows.length,2*n);
  assert.deepEqual(trial.islandIds,(trial.focus?records.slice(0,1):records).map(r=>r.id));
  for (const count of [4,8]) {
    const subset=rows.filter(r=>r.count===count);
    assert.equal(subset.length,n);
    const offered=subset.filter(r=>r.evidence?.some(e=>e.id==='notes-3')).length;
    const selected=subset.filter(r=>r.exactRecords?.includes('notes-3')).length;
    const restored=subset.filter(r=>r.restored).length;
    console.log(JSON.stringify({label,count,n,offered,selected,restored}));
    for (const row of subset) {
      for(const e of row.evidence||[]) {
        assert.equal(row.plays.find(p=>p.attempt===e.attempt).text,e.text);
        assert.equal(records.find(r=>r.id===e.id).text,e.text);
      }
      if (row.restored) {
        assert.ok(trial.credit);
        assert.equal(row.reply,records[0].text);
        assert.equal(row.plays.find(p=>p.attempt===row.restored.to).text,row.reply);
      }
    }
  }
  return rows;
}
try {
  for (const swap of [false,true]) {
    const rows=structuredClone(hits), label=swap?'swap':'original';
    if (swap) {
      rows[0].text=rows[0].text.replace('39 seconds','12 seconds');
      rows[1].text=rows[1].text.replace('12 seconds','39 seconds');
    }
    run(label+'/all',rows);
    const focused=run(label+'/focus',rows,'--focus');
    const credit=run(label+'/credit',rows,'--focus','--quote-credit');
    const learned=run(label+'/learn',rows,'--focus','--learn');
    for (let i=0;i<focused.length;i++) {
      assert.deepEqual(learned[i].plays,focused[i].plays);
      assert.deepEqual(learned[i].fork,focused[i].fork);
      assert.equal(learned[i].freeReply,focused[i].reply);
      assert.equal(learned[i].reply,rows[0].text);
      assert.deepEqual(credit[i].plays,focused[i].plays);
      assert.deepEqual(credit[i].fork,focused[i].fork);
      if (!credit[i].restored) assert.equal(credit[i].reply,focused[i].reply);
    }
  }
  const off=run('detached',[]);
  assert.ok(off.every(r=>!r.plays.some(p=>p.startRecord)));
  assert.deepEqual(fs.readFileSync(model),before);
} finally {
  fs.rmSync(dir,{recursive:true,force:true});
}
