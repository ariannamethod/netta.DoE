'use strict';
// Explicitly add one selected observation to the dialogue of a new AMWF file.
const fs=require('node:fs');
const {load,crc}=require('./amwf');
const {core,terms,canon,textProvider}=require('./engine');

function append(bytes, question, answer) {
  const b=load(bytes), base=core(b);
  if(!canon(question)||!answer?.trim()||b.count===65535||base.hasTitle(question))
    throw Error('Need a new question, a valid record and room for one pair');
  const [q,a]=[question,answer].map(s=>{
    if(s.length>65535)throw Error('Row too large');
    const tokens=base.encode(s);
    if(tokens.length>65535||base.decode(tokens)!==s)throw Error('Cannot encode this row');
    return tokens;
  });
  const sections={};
  for(let at=32;at<128;at+=16){
    const start=bytes.readUInt32LE(at+4), length=bytes.readUInt32LE(at+8);
    sections[bytes.toString('ascii',at,at+4)]=bytes.subarray(start,start+length);
  }
  const count=b.nt+q.length+a.length;
  if(count>0xffffffff)throw Error('Token count overflow');
  const ends=Buffer.alloc(8);
  ends.writeUInt32LE(b.nt+q.length);
  ends.writeUInt32LE(count,4);
  sections.ENDS=Buffer.concat([sections.ENDS,ends]);
  const tape=Buffer.alloc(Math.ceil(count*10/8));
  sections.TAPE.copy(tape);
  let bit=b.nt*10;
  if(bit%8)tape[Math.floor(bit/8)]&=(1<<(bit%8))-1;
  for(const id of [...q,...a]){
    const pos=Math.floor(bit/8);
    tape.writeUInt16LE(tape[pos]|(id<<(bit%8)),pos);
    bit+=10;
  }
  sections.TAPE=tape;

  const postings=new Map(), word=sections.WORD;
  for(let i=0;i<word.length;){
    const at=word.readUInt32LE(i), len=word.readUInt16LE(i+4)*2, n=word.readUInt16LE(i+6);
    if(i+8+n>word.length||at+len>sections.PAIR.length)throw Error('Invalid posting');
    postings.set(word.toString('ascii',i+8,i+8+n),sections.PAIR.subarray(at,at+len));
    i+=8+n;
  }
  const id=Buffer.alloc(2);
  id.writeUInt16LE(b.count);
  for(const key of terms(question))postings.set(key,Buffer.concat([postings.get(key)||Buffer.alloc(0),id]));
  const keys=[], pairs=[];
  let offset=0;
  for(const key of [...postings.keys()].sort()){
    const row=postings.get(key), header=Buffer.alloc(8);
    header.writeUInt32LE(offset);
    header.writeUInt16LE(row.length/2,4);
    header.writeUInt16LE(key.length,6);
    keys.push(header,Buffer.from(key));
    pairs.push(row);
    offset+=row.length;
  }
  sections.WORD=Buffer.concat(keys);
  sections.PAIR=Buffer.concat(pairs);
  const header=Buffer.from(bytes.subarray(0,128)), parts=[header];
  let size=128, at=32;
  for(const data of Object.values(sections)){
    const padding=(4-size%4)%4;
    parts.push(Buffer.alloc(padding),data);
    size+=padding;
    header.writeUInt32LE(size,at+4);
    header.writeUInt32LE(data.length,at+8);
    header.writeUInt32LE(crc(data),at+12);
    size+=data.length;
    at+=16;
  }
  header.writeUInt32LE(size,8);
  header.writeUInt32LE(b.count+1,12);
  header.writeUInt32LE(count,16);
  header.writeUInt32LE(crc(header.subarray(32)),28);
  const out=Buffer.concat(parts), check=core(load(out));
  if(check.read(b.count,0)!==question||check.read(b.count,1)!==answer)throw Error('Write check failed');
  return out;
}

if(require.main===module){
  const [model,out,file,index,q,...rest]=process.argv.slice(2);
  if(!q||rest.length||!Number.isInteger(+index)||+index<1)
    throw Error('node remember.js in.amwf out.amwf notes.txt RECORD "Question?"');
  const provider=textProvider(new TextDecoder('utf8',{fatal:true}).decode(fs.readFileSync(file)));
  const data=append(fs.readFileSync(model),q,provider.record(+index));
  fs.writeFileSync(out,data,{flag:'wx'});
  console.log('Saved pair',load(data).count,'from record',index);
}
module.exports={append};
