// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {load} = require('../amwf');
const {core} = require('../engine');
const sha = b => createHash('sha256').update(b).digest();
const header = 80, extra = 7504;

function unpack(b) {
  let fork = null;
  if (b.length >= header && b.readUInt16LE(4) === 2) {
    const payload = b.subarray(header), inner = payload.subarray(0, -extra);
    if (!b.subarray(0, 8).equals(Buffer.from([65,77,87,70,2,0,8,0])) ||
        b.length < header + 128 + extra || b.readUInt32LE(8) !== b.length ||
        b.readUInt32LE(12) !== inner.length || !sha(payload).equals(b.subarray(16,48)) ||
        !sha(inner).equals(b.subarray(48,80))) throw Error('AMWF 2 integrity');
    fork = payload.subarray(-extra);
    for (let i=0; i<extra/4; i++) {
      const f = fork.readFloatLE(4*i);
      if (!Number.isFinite(f) || (i >= 24 && i < 48 && f <= 0)) throw Error('Invalid FORK');
    }
    b = inner;
  }
  return {blocks:load(b), fork, b};
}
function decode(bytes) {
  const {blocks, fork, b} = unpack(bytes);
  return {base:core(blocks), fork, b, sha:sha(b).toString('hex'),
          forkSha:fork && sha(fork).toString('hex')};
}
function writeTape(base, path) {
  const fd = fs.openSync(path, 'wx', 0o600);
  try {
    for (let i=0; i<base.count; i++) {
      const messages = ['user','assistant'].map((role,j)=>({role,content:base.read(i,j)}));
      fs.writeFileSync(fd, JSON.stringify({messages})+'\n');
    }
  } finally {fs.closeSync(fd)}
}
module.exports = {unpack, decode, writeTape};
if (require.main === module) writeTape(decode(fs.readFileSync(process.argv[2])).base, process.argv[3]);
