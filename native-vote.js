'use strict';
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {features} = require('./engine');

function scorer(votes) {
  if (votes.byteLength !== 7504) throw Error('Expected AMWF v1 VOTE');
  const binary = path.join(__dirname, 'build', 'doe-vote');
  return function batch(question, answers) {
    if (!answers.length) return [];
    const input = Buffer.alloc(7504 + 96*answers.length);
    input.set(votes);
    let at = 7504;
    for (const answer of answers)
      for (const x of features(question, answer)) at = input.writeFloatLE(x, at);
    const {status, stdout, error} = spawnSync(binary, [], {input});
    if (error || status !== 0 || stdout.length !== answers.length*36)
      throw Error('NoTorch scorer failed. Run make and check VOTE. '+(error?.message || ''));
    return answers.map((_,i) => {
      const row = Array.from({length:9}, (_,j) => stdout.readFloatLE(36*i + 4*j));
      if (!row.every(Number.isFinite)) throw Error('Nonfinite NoTorch output');
      return {score:row[0], gates:row.slice(1,5), proposals:row.slice(5)};
    });
  };
}
module.exports = {scorer};
