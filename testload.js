'use strict';
const fs=require('fs'),L=require('./engine.js');
const version=process.env.SNAPSHOT==='0002'?'0002':'0001';
const b=require('./amwf.js').load(fs.readFileSync(version+'.amwf'));
const base=L.core(b),db=fs.readFileSync('Fieldnotes.txt','utf8');
module.exports={base,db,L,version};
