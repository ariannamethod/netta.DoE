// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const {createHash}=require('node:crypto');

// Nested, prompt-independent samples. Select in hash order, grow in tape order.
// The draw is independent of the generation seed. One byte budget takes the
// longest prefix that fits, including both messages without JSON overhead.
function sample(base,spec) {
  const match=/^([1-9]\d*)(b?):(\d+)$/.exec(spec);
  if(!match || !Number.isSafeInteger(+match[1]) || !Number.isSafeInteger(+match[3]))
    throw Error('Use --sample PAIRS:DRAW or --sample BYTESb:DRAW');
  const [,limit,unit,draw]=match;
  const order=Array.from({length:base.count},(_,i)=>({
    i, hash:createHash('sha256').update('netta-size-v1/'+draw+'/'+i).digest()
  })).sort((a,b)=>Buffer.compare(a.hash,b.hash));
  const selected=[];
  let bytes=0;
  if(!unit && +limit>base.count)throw Error('Too many rows requested');
  for(const {i} of order) {
    const n=Buffer.byteLength(base.read(i,0))+Buffer.byteLength(base.read(i,1));
    if(unit ? bytes+n>+limit : selected.length===+limit) break;
    bytes+=n;
    selected.push(i);
  }
  if(selected.length<2)throw Error('Sample too small');
  selected.sort((a,b)=>a-b);
  const tape={count:selected.length,read:(i,j)=>base.read(selected[i],j)};
  return {tape,selected,info:{spec,bytes,pairs:tape.count,
    digest:createHash('sha256').update(JSON.stringify(selected)).digest('hex')}};
}
module.exports={sample};
if(require.main===module) {
  const {writeTape,decode}=require('./codec.cjs');
  const [model,spec,out]=process.argv.slice(2);
  const {base}=decode(require('node:fs').readFileSync(model));
  const subset=sample(base,spec);
  writeTape(subset.tape,out);
  console.log(JSON.stringify(subset.info));
}
