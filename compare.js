'use strict';
// Hold each dialogue fixed and swap only VOTE (including its normalization).
const fs=require('node:fs');
const {load}=require('./amwf');
const {core,session,canon}=require('./engine');
const {scorer}=require('./native-vote');

function titles(base){
  const map=new Map();
  for(let i=0;i<base.count;i++){
    const q=base.read(i,0);
    if(canon(q))map.set(canon(q),q);
  }
  return map;
}
async function compare(left,right,native=false){
  const data=[left,right].map(f=>load(fs.readFileSync(f)));
  const bases=data.map((b,i)=>core(b,{label:['A','B'][i]}));
  const indexes=bases.map(titles);
  const prompts=[...indexes[0].keys()].filter(k=>indexes[1].has(k)).sort();
  if(!prompts.length)throw Error('No shared normalized question');
  const votes=data.map((b,i)=>native?scorer(b['votes.f32']):(q,answers)=>answers.map(a=>bases[i].vote(q,a)));
  const rows=[];
  for(const key of prompts){
    const question=indexes[0].get(key);
    const sides=[];
    for(const [i,base] of bases.entries()){
      async function read(j){
        const r=await session(base,{scoreBatch:votes[j]}).ask(question,{branch:true,commit:false});
        return {reply:r.reply, refs:r.refs, options:r.candidates.length, score:r.candidates[0]?.neural};
      }
      const own=await read(i), swapped=await read(1-i);
      sides.push({own,swapped,changed:own.reply!==swapped.reply});
    }
    rows.push({question,sides});
  }
  return {shared:rows.length,backend:native?'NoTorch':'JS',
    sides:[0,1].map(i=>({pairs:bases[i].count,
      answered:rows.filter(row=>row.sides[i].own.reply).length,
      competitive:rows.filter(row=>row.sides[i].own.options>1).length,
      changed:rows.filter(row=>row.sides[i].changed).length})),rows};
}
module.exports={compare};
if(require.main===module){
  const [a,b,flag]=process.argv.slice(2);
  if(!a||!b||flag&&flag!=='--notorch')throw Error('node compare.js A.amwf B.amwf [--notorch]');
  compare(a,b,flag==='--notorch').then(r=>console.log(JSON.stringify(r,null,2)))
    .catch(e=>{console.error(e);process.exitCode=1});
}
