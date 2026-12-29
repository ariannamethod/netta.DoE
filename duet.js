'use strict';
// Embed both models and the portable scorer. Derive the menu from shared
// questions, then compute every answer live in the browser.
const fs=require('node:fs'), path=require('node:path');
const {compare}=require('./compare');

async function build(a,b,out,left='A',right='B'){
  const study=await compare(a,b);
  const payload=JSON.stringify({
    weights:[a,b].map(f=>fs.readFileSync(f).toString('base64')),
    names:[left,right],
    questions:study.rows.map(r=>[r.question,r.sides.some(s=>s.changed)])
  }).replaceAll('<','\\u003c');
  const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
  const html=read('duet.html')
    .replace('/* ENGINE */',()=>read('amwf.js')+'\n'+read('engine.js'))
    .replace('/* MODELS */',()=>payload);
  fs.writeFileSync(out,html,{flag:'wx'});
}
if(require.main===module){
  const args=process.argv.slice(2);
  if(args.length!==3&&args.length!==5)throw Error('node duet.js A.amwf B.amwf OUTPUT.html [LABEL_A LABEL_B]');
  build(...args).catch(e=>{console.error(e);process.exitCode=1});
}
