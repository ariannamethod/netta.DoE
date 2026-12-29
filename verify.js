'use strict';
const fs=require('fs'),assert=require('node:assert/strict');
const {base,db,L,version}=require('./testload');
const parser=require('./amwf');
const bytes=fs.readFileSync(version+'.amwf'),b=parser.load(bytes);
function verifyContainer(){
 const tables=process.env.TABLES;
 const rows=tables&&fs.readFileSync(tables+'/roles.idx'),t=tables&&fs.readFileSync(tables+'/corpus.u16');
 let total=0;
 for(let i=0;i<base.count*2;i++){
   const r=i%2,id=i>>1;
   const tokens=b.tokens(id,r);
   if(tables){
   const offset=rows.readUInt32LE(8*i);
   assert.equal(rows[8*i+6],r);
   assert.equal(tokens.length,rows.readUInt16LE(8*i+4));
   for(let j=0;j<tokens.length;j++)assert.equal(tokens[j],t.readUInt16LE(offset+2*j));
   }
   assert.deepEqual(tokens,base.encode(base.read(id,r)));total+=tokens.length;
 }
 assert.equal(total,b.nt);
 for(const offset of [0,4,8,12,20,32,128,10000,bytes.length-1]){
   const altered=Buffer.from(bytes);altered[offset]^=1;
   assert.throws(()=>parser.load(altered));
 }
 assert.throws(()=>parser.load(bytes.subarray(0,-5)));
 return {pairs:base.count,tokens:total,bytes:bytes.length};
}
async function main(){
 const stats=verifyContainer();
 const s=L.session(base);
 const question='What is the Nembri lighthouse?';
 assert(!(await s.ask(question,{commit:false,branch:true})).reply.includes('Nembri'));
 s.attach(L.textProvider(db,'Fieldnotes.txt'));
 const probe=await s.ask(question,{onlyBranch:true}),win=probe.candidates[0];
 assert(win?.trace&&win.kind==='mixed');
 assert(!db.includes(win.text));
 for(let i=0;i<base.count;i++)assert(!base.read(i,1).includes(win.text));
 assert.equal(win.text,win.trace.left+win.trace.right);
 const prev=s.history();
 const again=await s.ask(question,{onlyBranch:true,commit:false});
 assert.equal(again.reply,probe.reply);assert.deepEqual(prev,s.history());
 s.attach(null);assert(!(await s.ask(question,{branch:true})).reply.includes('Nembri'));
 const heart=await s.ask('What is a heart?',{branch:true,commit:false});
 assert(!heart.reply.includes('small car')&&!heart.refs.includes('Leo #1350'));
 const out={version,autoBranch:0,complete:0,autoEmpty:0,container:stats,mixedExample:{phrase:win.text,refs:win.refs,...win.trace},sample:0,newReplies:0,verbatimOrEmpty:0,empty:0,examples:[]};
 for(let i=0;i<base.count;i++){
   const q=base.read(i,0),r=await s.ask(q,{commit:false,branch:true});
   out.sample++;
   const auto=r.candidates[0];
   if(!auto)out.autoEmpty++;
   if(auto?.trace)out.autoBranch++;
   if(auto?.origin&&auto.origin.text===auto.text)out.complete++;
   const c=r.candidates.find(c=>c.trace&&c.fit>.999)||auto;
   if(!c?.trace){out.verbatimOrEmpty++;if(!r.reply)out.empty++;continue}
   assert(!r.island.some(d=>d.text.toLowerCase().includes(c.text.toLowerCase())));
   assert(!c.text.includes('\ufffd'));
   const seq=base.encode(c.text),left=base.encode(c.trace.from),right=base.encode(c.trace.to);
   const grams=new Set([left,right].flatMap(x=>x.slice(2).map((_,k)=>x.slice(k,k+3).join(','))));
   for(let j=2;j<seq.length;j++)assert(grams.has(seq.slice(j-2,j+1).join(',')));
   if(out.examples.length<6||q==='home')out.examples.push({q,answer:c.text,refs:c.refs,bridge:c.trace.bridge});
   out.newReplies++;
 }
 console.log(JSON.stringify(out,null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1});
