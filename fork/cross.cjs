// SPDX-License-Identifier: AGPL-3.0-only
// Cross every VOTE with every FORK on one external dialogue snapshot.
'use strict';
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {createHash}=require('node:crypto');
const {pack,weights}=require('./stream.cjs');
const digest=x=>createHash('sha256').update(x).digest('hex');

// Replace only the final multiplier. Never feed the new score back into
// the search. Duplicated plays skipped by Leo2 have no ballot.
function replay(arm,vote) {
  const byAttempt=new Map(arm.plays.map(p=>[p.attempt,p.text]));
  let best=-Infinity,reply='';
  for(const {attempt,value} of arm.ballots){
    const text=byAttempt.get(attempt);
    if(text===undefined)throw Error('Missing attempt');
    const score=value*Math.pow(2,Math.tanh(vote(arm.q,text).score/4));
    if(!Number.isFinite(score))throw Error('Invalid score');
    if(score>best){best=score;reply=text}
  }
  return reply;
}
function compare(cells) {
  const by=(column,other)=>{
    const groups=new Map();
    for(const cell of cells){
      if(!groups.has(cell[column]))groups.set(cell[column],[]);
      groups.get(cell[column]).push(cell);
    }
    return [...groups].map(([fixed,group])=>{
      const pools=new Set(group.map(c=>c.pool));
      const winners=new Set(group.map(c=>c.reply));
      return {fixed,changed:winners.size>1,samePool:pools.size===1,
        missing:group.flatMap(a=>group.flatMap(b=>a.reply&&!b.offered.includes(a.reply)?
          [{winner:a[other],absent:b[other]}]:[]))};
    });
  };
  return {varyVote:by('fork','vote'),varyFork:by('vote','fork')};
}

function run(worker,source,panels,repeats=1){
  const prompts=fs.readFileSync(path.join(__dirname,'questions.txt'),'utf8').trimEnd().split('\n');
  const questions=Array.from({length:repeats},()=>prompts).flat();
  const rows=questions.map((q,i)=>({q,seed:i+7,cells:[]}));
  const tapes=fs.readFileSync(source);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'amws-cross-'));
  try{
    const target=path.join(dir,'pair.amws');
    for(const a of panels)for(const b of panels){
      fs.writeFileSync(target,pack(a.vote,b.fork),{mode:0o600});
      const run=JSON.parse(execFileSync(process.execPath,[path.join(__dirname,'eight.cjs'),
        '--binary',worker,'--records','-','--json','--ballots',target,...questions],{input:tapes,maxBuffer:64<<20}));
      if(run.baseSha!==a.sha||run.forkSha!==b.forkSha||run.rows.length!==2*rows.length)
        throw Error('Unexpected panel identity or turn count');
      for(const [i,row] of rows.entries()){
        const arm=run.rows[2*i+1];
        if(arm.count!==8||arm.q!==row.q||arm.seed!==row.seed)throw Error('Unpaired request');
        const frozen=Object.fromEntries(panels.map(p=>[p.id,replay(arm,p.evaluate)]));
        if(frozen[a.id]!==arm.reply)throw Error('Native winner failed replay at '+row.seed);
        row.cells.push({frozen,vote:a.id,fork:b.id,reply:arm.reply,n:arm.plays.length,
          pool:digest(JSON.stringify(arm.plays)),offered:arm.plays.map(p=>p.text)});
      }
    }
    for(const row of rows){
      Object.assign(row,compare(row.cells));
      for(const cell of row.cells)delete cell.offered;
    }
    return {source:digest(tapes),panels:panels.map(({id,sha,forkSha})=>({id,sha,forkSha})),rows};
  } finally{fs.rmSync(dir,{recursive:true,force:true})}
}
if(require.main===module){
  const [worker,source,repeat,...files]=process.argv.slice(2);
  if(!worker||!source||files.length<2||!(/^[1-9]$/).test(repeat))
    throw Error('node fork/cross.cjs worker dialogue.jsonl repetitions voice1.amws voice2.amws [...]');
  const panels=files.map(file=>{
    const blob=fs.readFileSync(file);
    const {vote:evaluate,fork,sha,forkSha}=weights(blob);
    return {evaluate,id:path.basename(file,'.amws'),vote:blob.subarray(48,48+fork.length),fork,sha,forkSha};
  });
  if(new Set(panels.map(p=>p.id)).size!==panels.length)throw Error('Use distinct panel names');
  console.log(JSON.stringify(run(worker,source,panels,+repeat)));
}
module.exports={compare,replay};
