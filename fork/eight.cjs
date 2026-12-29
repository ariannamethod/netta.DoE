#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),rl=require('node:readline');
const {spawn,execFileSync}=require('node:child_process');
const {decode,writeTape}=require('./codec.cjs');
const args=process.argv.slice(2);
function opt(s,d=null){
 const at=args.indexOf(s);
 if(at<0)return d;
 if(at+1>=args.length||!args[at+1]||args[at+1].startsWith('--'))throw Error('Value missing for '+s);
 return args.splice(at,2)[1];
}
function flag(s){
 const at=args.indexOf(s);
 if(at<0)return false;
 args.splice(at,1);return true;
}
const ballots=flag('--ballots'),dump=flag('--json'),test=flag('--test'),demo=flag('--music');
const binary=opt('--binary'),native=opt('--native'),swap=opt('--fork-from');
const txt=opt('--text'), recordsFile=opt('--records');
const subset=opt('--sample'), roster=opt('--active');
const omit=opt('--omit'), island=opt('--island');
const split=flag('--sentences'), learn=flag('--learn'), focus=flag('--focus'), credit=flag('--quote-credit');
const {readIsland,appendIsland,focusIsland}=require('./island.cjs');
const seed=Number(opt('--seed',demo?0:7));
const model=args.shift(),qs=test?fs.readFileSync(path.join(__dirname,'questions.txt'),'utf8').trimEnd().split('\n'):demo?Array(32).fill('What is music?'):args;
async function main(){
 if(model==='--help'||!model||!qs.length){
  if(model!=='--help')process.exitCode=1;
  console.log('node fork/eight.cjs [--island records.json [--focus [--quote-credit]]] [--sample PAIRS:DRAW] [--omit 1|2|3|4 | --active 13] [--native path/to/libdoe.so | --binary worker] [--seed 7] [--json [--ballots]] [--test | --music] [--fork-from other-8.amwf] [--text file | --records file] [--learn] [--sentences] model "What is music?"');return
 }
 if([model,...args].some(a=>a.startsWith('--')))throw Error('Unknown option');
 if(roster && (omit || !/^1?2?3?4?$/.test(roster)))throw Error('Use --active with distinct ascending IDs from 1234, without --omit');
 if(omit!==null&&!/^[1-4]$/.test(omit))throw Error('--omit expects FORK expert 1..4');
 if(binary&&native)throw Error('Choose a built worker or a native library');
 if((test||demo)&&args.length)throw Error('Prompts are fixed in test and music modes');
 if(test&&demo||qs.some(q=>!q.trim()||Buffer.byteLength(q)>65535||/[\r\n\0]/.test(q))||!Number.isInteger(seed)||seed<0||seed+qs.length-1>4294967295)throw Error('Check run options');
 if(ballots&&(!dump||credit||learn))throw Error('--ballots needs --json and free scoring');
 const stream=txt||recordsFile;
 if(split&&!stream)throw Error('--sentences requires AMWS input');
 if(stream&&(txt&&recordsFile||island||focus||credit||subset||swap))
  throw Error('Use one source with standalone AMWS weights');
 const load=f=>decode(fs.readFileSync(f));
 const bare=stream?await require('./stream.cjs').open(model,stream,txt?'txt':'records',split):null;
 const {base,fork,sha,forkSha}=bare||load(model),extra=swap?load(swap):null;
 if(!fork||extra&&!extra.fork)throw Error('Need an eight-expert AMWF');
 if(credit&&!focus)throw Error('--quote-credit requires --focus');
 if(focus&&(!island||new Set(qs).size!==1||qs[0].length>1024))throw Error('--focus takes one distinct question (up to 1024 characters) and --island');
 if(subset && island)throw Error('The tape-size control runs without a provider');
 const slice=subset?require('./sample.cjs').sample(base,subset):null;
 const active=slice?.tape||base;
 const hits=island?readIsland(island):[];
 const records=focus?await focusIsland(base,hits,qs[0]):hits;
 if(island&&!dump)console.log('Temporary records:',records.map(r=>r.id).join(', ')||'none');
 if(learn && ((!bare&&!focus)||credit))throw Error('--learn uses a stream or a focused island without quote credit');
 const training=bare?.records||hits;
 const fitted=learn?require('./learn.cjs').fit(base,training):null;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'netta8-'));
 let p;
 const cleanup=()=>{if(p)p.kill();fs.rmSync(dir,{force:true,recursive:true})};
 for(const signal of ['SIGTERM','SIGHUP','SIGINT'])process.once(signal,()=>{cleanup();process.exit(1)});
 try{
  const worker=binary?path.resolve(binary):path.join(dir,'worker');
  const tape=path.join(dir,'tape.jsonl'),weights=path.join(dir,'fork');
  if(!binary)execFileSync('python3',[path.join(__dirname,'build.py'),worker,...(native?['--native',path.resolve(native)]:[])]);
  writeTape(active,tape);
  if(records.length)appendIsland(tape,records);
  fs.writeFileSync(weights,extra?extra.fork:fork,{mode:0o600});
  const rows=qs.flatMap((q,i)=>[4,8].map(count=>({q,seed:seed+i,count,plays:[],votes:0})));
  p=spawn(worker,[tape,'--trace','--no-heard','--seed',String(seed),'--rounds','64'],{env:{...process.env,FORK_BALLOTS:ballots?'1':'',FORK_WEIGHTS:weights,FORK_OMIT:omit||'',FORK_ACTIVE:roster||'',FORK_QUOTE:credit&&records.length?'1':'',LC_ALL:'C'}});
  let failure;
  const finished=new Promise(resolve=>{p.once('error',e=>{failure=e});p.on('close',resolve)});
  p.stdin.on('error',e=>{if(e.code!=='EPIPE')p?.kill()});
  let log='',pos=0;
  p.stderr.setEncoding('utf8');p.stderr.on('data',t=>{log+=t});
  const reader=rl.createInterface({input:p.stdout,crlfDelay:Infinity});
  function send(){if(pos<rows.length)p.stdin.write(String(rows[pos].count)+rows[pos].q+'\n');else p.stdin.end()}
  send();
  for await(const line of reader){
   const r=rows[pos],v=line.match(/^vote (\d+) (\d+) (.*)$/);
   if(v&&+v[1]===pos+1){
    const factor=Math.pow(2,Math.tanh(base.vote(r.q,v[3]).score/4));
    if(!Number.isFinite(factor))throw Error('Nonfinite VOTE');
    r.votes++;p.stdin.write(factor+'\n');
   }else if(line.startsWith('reply '+(pos+1)+' ')){
    r.reply=line.slice(('reply '+(pos+1)+' ').length);
    if(!dump&&!learn)console.log((r.count===8&&roster?(4+roster.length)+' with FORK '+roster:r.count===8&&omit?'8 minus FORK '+omit:r.count)+' · '+r.q+'\n'+r.reply+'\n');
    pos++;send();
   }else throw Error('Unexpected Leo2 protocol');
  }
  const status=await finished;
  if(failure)throw failure;
  if(status!==0||pos!==rows.length)throw Error('C engine failed. '+log.slice(-200));
  p=null;
  if(roster && !log.split('\n').includes('roster '+roster))throw Error('Rebuild this worker for --active');
  require('./trace.cjs').trace(rows,log,bare?0:active.count,bare?.records||records);
  if(ballots)for(const row of rows){
   if(!row.ballots)row.ballots=[];
   if(row.ballots.length!==row.votes)throw Error('Rebuild this worker for --ballots');
  }
  if(roster)for(const row of rows)if(row.count===8)row.count=4+roster.length;
  if(slice)for(const row of rows)for(const play of row.plays){
   const original=slice.selected[play.origin-1];
   if(original===undefined)throw Error('Unknown sampled row');
   play.origin=original+1;
  }
  if(fitted){
   require('./learn.cjs').apply(base,rows,bare?.records||records,fitted.weights,focus);
   if(!dump)for(const row of rows)console.log(row.count+' · '+row.q+'\n'+row.reply+'\n');
  }
  if(dump)console.log(JSON.stringify({
   learned:fitted?.info,
   stream:bare?{format:txt?'txt':'records',inputs:bare.inputCount,count:base.count,split}:undefined,
   active:roster||undefined,sample:slice?.info,focus,credit,islandIds:records.map(r=>r.id),baseSha:sha,forkSha:extra?.forkSha||forkSha,
   omitted:omit?Number(omit):null,meta:log.split('\n').find(x=>x.startsWith('rows=')),rows
  }));
 }finally{cleanup()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
