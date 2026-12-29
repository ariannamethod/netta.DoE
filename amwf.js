'use strict';
const AMWF=(()=>{
const crcTable=Uint32Array.from({length:256},(_,i)=>{
 for(let b=0;b<8;b++)i=(i>>>1)^((i&1)?0xedb88320:0);return i>>>0;
});
function crc(bytes){
 let c=0xffffffff;
 for(const x of bytes)c=(c>>>8)^crcTable[(c^x)&255];
 return (~c)>>>0;
}
function load(bytes){
 const need=(cond,label)=>{if(!cond)throw Error('AMWF · '+label)};
 need(bytes instanceof Uint8Array&&bytes.byteLength>=128,'header');
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const u=i=>d.getUint32(i,true),h=i=>d.getUint16(i,true);
 const tag=i=>String.fromCharCode(...bytes.subarray(i,i+4));
 need(tag(0)==='AMWF'&&h(4)===1&&h(6)===6&&u(8)===bytes.length,'format');
 need(h(20)===1024&&h(22)===4&&h(24)===16&&h(26)===24,'shape');
 need(u(28)===crc(bytes.subarray(32,128)),'directory');
 const blocks={},names=['VOTE','MERG','ENDS','WORD','PAIR','TAPE'];
 let end=128;
 for(let i=32;i<128;i+=16){
   const name=tag(i),off=u(i+4),n=u(i+8);
   need(name===names[(i-32)/16]&&off%4===0&&off>=end&&off+n<=bytes.length,name);
   end=off+n;const s=bytes.subarray(off,end);
   need(crc(s)===u(i+12),name+' CRC');blocks[name]=s;
 }
 const count=u(12),nt=u(16);
 need(count>0&&count<=65535&&end===bytes.length&&blocks.ENDS.length===8*count&&
  blocks.MERG.length===3072&&blocks.PAIR.length%2===0&&blocks.VOTE.length===7504&&
  blocks.TAPE.length===Math.ceil(nt*10/8),'size');
 const rows=new DataView(blocks.ENDS.buffer,blocks.ENDS.byteOffset,blocks.ENDS.length);
 const stop=k=>k?rows.getUint32((k-1)*4,true):0;
 for(let k=1;k<=count*2;k++)need(stop(k)>=stop(k-1)&&stop(k)-stop(k-1)<=65535,'row');
 need(stop(count*2)===nt,'token count');
 function tokens(id,role){
  need(Number.isInteger(id)&&id>=0&&id<count&&(role===0||role===1),'role');
  const k=id*2+role,s=stop(k),z=stop(k+1),t=blocks.TAPE;
  const a=[];
  for(let i=s;i<z;i++){
   const pos=Math.floor(i*10/8);
   a.push(((t[pos]|(t[pos+1]<<8))>>((10*i)%8))&1023);
  }
  return a;
 }
 return {count,nt,tokens,'votes.f32':blocks.VOTE,'merges.u16':blocks.MERG,'queries.idx':blocks.WORD,'pairs.u16':blocks.PAIR};
}
return {load,crc};
})();
if(typeof module!=='undefined')module.exports=AMWF;
