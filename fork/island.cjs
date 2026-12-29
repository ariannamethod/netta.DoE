// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const fs = require('node:fs');

// Freeze one retrieved island for the whole paired run. Titles, when present,
// come from the provider. The caller's question is never spliced into the tape.
function readIsland(file) {
  if (fs.statSync(file).size > 65536) throw Error('Island exceeds 64 KiB');
  const rows = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(fs.readFileSync(file)));
  if (!Array.isArray(rows) || !rows.length || rows.length > 8) throw Error('Expected 1..8 island records');
  const ids = new Set();
  const valid = s => typeof s==='string' && !!s.trim() && s.length<=1600 &&
    s.isWellFormed() && !/[\x00-\x1f\x7f]/.test(s);
  return rows.map(({id,title,text})=>{
    if (!valid(id) || id.length>128 || ids.has(id) || !valid(text) ||
        (title!==undefined && !valid(title))) throw Error('Invalid or duplicate island record');
    ids.add(id);
    return {id,title:title??text,text};
  });
}
function appendIsland(tape, records) {
  const data = records.map(({title,text})=>JSON.stringify({messages:[
    {role:'user',content:title},{role:'assistant',content:text}
  ]})+'\n').join('');
  fs.appendFileSync(tape,data);
}
// Ask Islands once before growth. Only a winning, complete external
// record contributes new transitions. The winner is never forced on output.
async function focusIsland(base, records, question) {
  const {session} = require('../engine');
  const reader = session(base);
  reader.attach({name:'Island', async search(){ return records }});
  const pick = await reader.ask(question,{branch:true,commit:false});
  if (pick.error) throw Error(pick.error);
  if (pick.replyForm!=='source-record') return [];
  const selected = records.find(r=>'Island #'+r.id===pick.refs[0]);
  if (!selected) throw Error('Missing selected record');
  return [selected];
}
module.exports={readIsland,appendIsland,focusIsland};
