// SPDX-License-Identifier: AGPL-3.0-only
// AMWS carries only the two numerical blocks. The data source supplies every
// dialogue row, including the strings from which the worker grows its units.
'use strict';
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {parliament}=require('../engine');
const block=7504, head=48;
const hash=b=>createHash('sha256').update(b).digest();

function pack(vote,fork) {
  if(vote.length!==block || !fork || fork.length!==block)throw Error('Need two FP32 blocks');
  const b=Buffer.alloc(head+2*block);
  b.write('AMWS');
  b.writeUInt16LE(1,4);
  b.writeUInt16LE(8,6);
  b.writeUInt32LE(b.length,8);
  b.writeUInt32LE(block,12);
  b.set(vote,head);
  b.set(fork,head+block);
  hash(b.subarray(head)).copy(b,16);
  return b;
}
function weights(b) {
  if(b.length!==head+2*block || !b.subarray(0,4).equals(Buffer.from('AMWS')) ||
     b.readUInt16LE(4)!==1 || b.readUInt16LE(6)!==8 || b.readUInt32LE(8)!==b.length ||
     b.readUInt32LE(12)!==block || !hash(b.subarray(head)).equals(b.subarray(16,48)))
    throw Error('Invalid AMWS envelope');
  const vote=b.subarray(head,head+block), fork=b.subarray(head+block);
  for(const bank of [vote,fork])for(let i=0;i<block/4;i++) {
    const x=bank.readFloatLE(i*4);
    if(!Number.isFinite(x) || (i>=24 && i<48 && x<=0))throw Error('Invalid AMWS weights');
  }
  return {vote:parliament(vote),fork,sha:hash(vote).toString('hex'),forkSha:hash(fork).toString('hex')};
}
async function readStream(file,format) {
  const input=file==='-'?process.stdin:fs.createReadStream(file);
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0, data='';
  for await(const piece of input) {
    bytes+=piece.length;
    if(bytes>8*1024*1024)throw Error('Source exceeds 8 MiB');
    data+=decoder.decode(piece,{stream:true});
  }
  data=(data+decoder.decode()).trim().replace(/\r\n?/g,'\n');
  if(!data)throw Error('Empty source');
  let records;
  if(format==='txt') {
    const lines=data.split(/\n[ \t]*\n+/);
    records=(lines.length===1?data.split('\n'):lines)
      .filter(s=>s.trim()&&!s.trim().startsWith('# '))
      .map((s,i)=>({id:String(i+1),text:s.trim().replace(/\s+/g,' ')}));
  } else {
    records=data.startsWith('[')?JSON.parse(data):data.split('\n').filter(s=>s.trim()).map(s=>JSON.parse(s));
  }
  if(!Array.isArray(records)||records.length<2||records.length>32000)
    throw Error('Supply 2..32000 records');
  const ids=new Set();
  const clean=s=>typeof s==='string' && s.trim() && s.isWellFormed() && !/[\x00-\x1f\x7f]/.test(s)
    && Buffer.byteLength(s)<=65536;
  let total=0;
  return records.map(({id,title,text},i)=>{
    if(id===undefined)id=String(i+1);
    if(Number.isSafeInteger(id))id=String(id);
    if(title===undefined)title=text;
    if(!clean(id)||id.length>128||ids.has(id)||!clean(title)||!clean(text))
      throw Error('Invalid or duplicate record at row '+(i+1));
    ids.add(id);
    const size=Buffer.byteLength(JSON.stringify({messages:[
      {role:'user',content:title},{role:'assistant',content:text}
    ]}));
    total+=size;
    if(size>=262144||total>16*1024*1024)throw Error('Expanded dialogue exceeds Leo2 limits');
    return {id,title,text};
  });
}
// Preserve the original record as context for a later sentence. Only that
// sentence enters the speech transitions. No question text is supplied.
function sentences(records) {
  const parts=[];
  let total=0;
  for(const r of records) {
    const spans=r.text.split(/(?<=[.!?])\s+(?=[^\s])/u);
    for(const [i,text] of spans.entries()) {
      const title=spans.length===1?r.title:r.title+' '+text;
      total+=Buffer.byteLength(JSON.stringify({messages:[
        {role:'user',content:title},{role:'assistant',content:text}
      ]}));
      if(total>16*1024*1024 || parts.length>=32000 || Buffer.byteLength(title)>65536)
        throw Error('Too many sentence windows');
      parts.push({id:JSON.stringify([r.id,i+1]),parent:r.id,sentence:i+1,title,text});
    }
  }
  return parts;
}
async function open(model,file,format,split=false) {
  const w=weights(fs.readFileSync(model));
  const inputs=await readStream(file,format);
  const records=split?sentences(inputs):inputs;
  const base={vote:w.vote,count:records.length,read:(i,j)=>j?records[i].text:records[i].title};
  return {...w,base,records,inputCount:inputs.length};
}
module.exports={pack,weights,open,readStream,sentences};
if(require.main===module) {
  const [source,target]=process.argv.slice(2);
  if(!source||!target)throw Error('node fork/stream.cjs model-8.amwf experts.amws');
  const {blocks,fork}=require('./codec.cjs').unpack(fs.readFileSync(source));
  const data=pack(blocks['votes.f32'],fork);
  weights(data);
  fs.writeFileSync(target,data,{flag:'wx',mode:0o600});
  console.log('AMWS',data.length,'bytes');
}
