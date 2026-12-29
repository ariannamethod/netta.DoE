// SPDX-License-Identifier: AGPL-3.0-only
// Two external snapshots. Choose before growth and preserve the seed of
// every prompt when adjacent requests share a worker.
'use strict';
const {keys}=require('../engine');
const {readStream}=require('./stream.cjs');
const {spawnSync}=require('node:child_process');
const path=require('node:path');

function router(records) {
  const index=new Map();
  for(const r of records)for(const term of keys(r.title,Infinity)){
    if(!index.has(term))index.set(term,[]);
    index.get(term).push(r.id);
  }
  return question=>{
    const seen=new Set();
    for(const term of keys(question))for(const id of index.get(term)||[]){
      if(seen.has(id))return 'facts';
      seen.add(id);
    }
    return 'dialogue';
  };
}
async function main() {
  const [worker,model,dialogueFile,factsFile,start,...questions]=process.argv.slice(2);
  const seed=Number(start);
  if(!questions.length||!Number.isInteger(seed)||seed<0||seed+questions.length>2**32||
     (dialogueFile==='-'&&factsFile==='-'))
    throw Error('node fork/route.cjs worker voice.amws dialogue.jsonl facts.jsonl seed "question" [...]');
  const dialogue=await readStream(dialogueFile,'records'), facts=await readStream(factsFile,'records');
  const choose=router(facts);
  const batches=[];
  for(const [i,q] of questions.entries()){
    const source=choose(q);
    if(batches.at(-1)?.source!==source)batches.push({source,seed:seed+i,questions:[]});
    batches.at(-1).questions.push(q);
  }
  for(const batch of batches) {
    const factual=batch.source==='facts';
    const result=spawnSync(process.execPath,[path.join(__dirname,'eight.cjs'),'--binary',worker,
      '--seed',String(batch.seed),'--records','-','--json',...(factual?['--sentences','--learn']:[]),
      model,...batch.questions],{encoding:'utf8',input:JSON.stringify(factual?facts:dialogue),maxBuffer:128<<20});
    if(result.error)throw result.error;
    if(result.status!==0)throw Error(result.stderr.trim()||'Worker failed');
    const run=JSON.parse(result.stdout);
    for(const row of run.rows)console.log(JSON.stringify({
      source:batch.source,seed:row.seed,count:row.count,q:row.q,reply:row.reply,
      freeReply:row.freeReply,selection:row.selection,learned:run.learned
    }));
  }
}
module.exports={router};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
