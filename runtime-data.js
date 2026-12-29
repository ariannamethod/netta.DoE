// Decode with exactly the same AMWF validation, BPE and vocabulary as the CLI.
'use strict';
const fs=require('node:fs');
const {load}=require('./amwf');
const {core}=require('./engine');
const model=core(load(fs.readFileSync(0)));
for(let i=0;i<model.count;i++){
  process.stdout.write(JSON.stringify([model.read(i,0),model.read(i,1)])+'\n');
}
