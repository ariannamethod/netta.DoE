#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),readline=require('node:readline');
const {unpack}=require('./fork/codec.cjs'),engine=require('./engine.js');
async function main(){
 const args=process.argv.slice(2);
 let label,native=false,calendar=false,zone,branch=false,trace=false,filename=null,model=path.join(__dirname,'0002.amwf'),window=24;
 const prompts=[];
 for(let i=0;i<args.length;i++){
  const a=args[i];
  if(a==='--branch')branch=true;
  else if(a==='--notorch')native=true;
  else if(a==='--calendar')calendar=true;
  else if(a==='--tz'&&args[i+1]){zone=args[++i];calendar=true}
  else if(a==='--trace')trace=true;
  else if(a==='--txt'&&args[i+1])filename=args[++i];
  else if(a==='--label'&&args[i+1])label=args[++i];
  else if(a==='--model'&&args[i+1])model=args[++i];
  else if(a==='--window'&&args[i+1])window=Number(args[++i]);
  else if(a==='--help'){console.log('node run.js [--model 0002.amwf] [--label NAME] [--txt notes.txt] [--window 24] [--branch] [--trace] [--notorch] [--calendar] [--tz Asia/Jerusalem] ["question" ...]');return}
  else if(a.startsWith('--'))throw Error('Unknown or incomplete option '+a);
  else prompts.push(a);
 }
 const {blocks,fork}=unpack(fs.readFileSync(model));
 if(fork)console.error('Islands uses the four VOTE experts. Use fork/eight.cjs to activate FORK during generation.');
 const checkpoint=path.basename(model);
 const builtIn=['0001.amwf','0002.amwf'].includes(checkpoint)&&path.resolve(model)===path.join(__dirname,checkpoint);
 label=label?.trim()||(builtIn?'Leo':engine.fileLabel(checkpoint));
 const base=engine.core(blocks,{label});
 const scoreBatch=native?require('./native-vote').scorer(blocks['votes.f32']):null;
 let clock,describe;
 async function startClock(){
   const aml=await import('./calendar.mjs');
   clock=await aml.makeClock(zone);
   describe=aml.describe;
 }
 if(calendar)await startClock();
 const s=engine.session(base,{window,scoreBatch,clock});
 function attach(f){
   if(!f){s.attach(null);return}
   if(fs.statSync(f).size>4194304)throw Error('TXT exceeds 4 MiB');
   const text=new TextDecoder('utf-8',{fatal:true}).decode(fs.readFileSync(f));
   const p=engine.textProvider(text,path.basename(f));
   if(!p.count)throw Error('No records');
   s.attach(p);
 }
 if(filename)attach(filename);
 async function turn(q){
  if(q==='/time'){
    if(!clock)await startClock();
    const time=await clock();
    console.log(trace?JSON.stringify(time,null,2):describe(time));
    return;
  }
  const r=await s.ask(q,{branch:true,onlyBranch:branch}),c=r.candidates[0];
  if(trace)console.log(JSON.stringify({modelName:'netta.DoE',variant:label,checkpoint,replyForm:r.replyForm,
     question:q,answer:r.reply,time:r.time,backend:native?"notorch":"js",sources:r.refs,route:r.kind==='leo'?'corpus':r.kind,branch:c?.trace||null,
     gates:r.english?c?.gates:undefined,keys:r.plan.tokens,carry:r.plan.carry,options:r.candidates.length,error:r.error},null,2));
  else console.log(r.reply||'[no match]',r.refs.join(' + '));
 }
 if(prompts.length){for(const q of prompts)await turn(q);return}
 const chat=readline.createInterface({input:process.stdin,output:process.stdout,prompt:'> '});
 if(process.stdin.isTTY){console.log('netta.DoE ·',label,'·',checkpoint,'• /txt file.txt   /off   /branch   /time   /trace   /reset   /quit');chat.prompt()}
 for await(const line of chat){
  const q=line.trim();if(q==='/quit')break;
  try{
   if(q.startsWith('/txt '))attach(q.slice(5).trim());
   else if(q==='/off')attach(null);
   else if(q==='/branch')console.log('Prefer BPE:',branch=!branch);
   else if(q==='/trace')console.log('Trace:',trace=!trace);
   else if(q==='/reset')s.clear();
   else if(q)await turn(q);
  }catch(e){console.error(e.message)}
  if(process.stdin.isTTY)chat.prompt();
 }
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
