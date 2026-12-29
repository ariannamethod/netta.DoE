// Re-ask each stored question with no history or provider. Emit counts only.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {core,session}=require('./engine');
const {load}=require('./amwf');

async function replay(file){
  const base=core(load(fs.readFileSync(file))),s=session(base);
  const stats={checkpoint:path.basename(file),questions:base.count,
    empty:0,single:0,multiple:0,whole:0,automaticBpe:0,withBpeOption:0,preferredBpe:0};
  for(let i=0;i<base.count;i++){
    const q=base.read(i,0);
    const r=await s.ask(q,{branch:true,commit:false});
    const c=r.candidates[0];
    if(!c){stats.empty++;continue}
    if(r.candidates.length===1)stats.single++;
    else stats.multiple++;
    if(r.replyForm==='corpus-reply'){
      assert.equal(r.reply,c.origin.text);
      stats.whole++;
    } else {
      assert.equal(r.replyForm,'bpe');
      stats.automaticBpe++;
    }
    // Without a provider the only alternatives to intact replies are BPE joins.
    if(!r.candidates.some(a=>a.trace))continue;
    stats.withBpeOption++;
    const preferred=await s.ask(q,{branch:true,onlyBranch:true,commit:false});
    if(preferred.replyForm==='bpe')stats.preferredBpe++;
    else assert.equal(preferred.reply,r.reply);
  }
  assert.equal(s.history().length,0);
  return stats;
}
async function main(){
  const files=process.argv.slice(2);
  for(const file of files.length?files:['0002.amwf']){
    console.log(JSON.stringify(await replay(file)));
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
