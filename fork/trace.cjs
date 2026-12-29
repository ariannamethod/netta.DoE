// SPDX-License-Identifier: AGPL-3.0-only
'use strict';

// A starting row can diverge at the very next fork. An attested attempt
// requires equality of the full text, regardless of where the play began.
function trace(rows, log, count, records) {
  const at = i => {
    if (!rows[i-1]) throw Error('Unknown turn in worker trace');
    return rows[i-1];
  };
  let cut=null;
  for (const line of log.split('\n')) {
    const play=line.match(/^play (\d+) (\d+) (\d+) (.*)$/);
    if (play) {
      const [,turn,attempt,origin,text] = play;
      const item = {attempt:+attempt, origin:+origin, text};
      if (item.origin>count) {
        const start = records[item.origin-count-1];
        if (!start) throw Error('Invalid source row');
        item.startRecord=start.id;
      }
      at(turn).plays.push(item);
    } else if (line.startsWith('ballot ')) {
      const [,turn,attempt,value]=line.split(' ').map(Number);
      const row=at(turn), p=row.plays.at(-1);
      if(!p||p.attempt!==attempt||!Number.isFinite(value))throw Error('Invalid ballot');
      (row.ballots??=[]).push({attempt,value});
    } else if (line.startsWith('restore ')) {
      const m=line.match(/^restore (\d+) from=(\d+) to=(\d+)$/);
      if (!m) throw Error('Invalid restore');
      at(m[1]).restored={from:+m[2],to:+m[3]};
    } else if (line.startsWith('cut ')) {
      cut=line.split(' ').slice(1).map(Number);
    } else if (line.startsWith('fork ')) {
      const [n,forks,redirected,tri,quad,scored,...gates]=line.split(' ').slice(1).map(Number);
      if (at(n).fork || ![forks,redirected,tri,quad,scored].every(v=>Number.isInteger(v)&&v>=0) ||
          redirected>forks || tri+quad>forks || scored<2*forks || gates.length!==4 ||
          !gates.every(v=>Number.isFinite(v)&&v>=0) ||
          Math.abs(gates.reduce((a,b)=>a+b)-scored)>1e-5*(scored+1)) throw Error('Invalid metrics');
      at(n).fork={forks,redirected,tri,quad,scored,gates,cut};
      cut=null;
    }
  }
  for (const row of rows) {
    if (!row.fork || (row.count===4 && row.fork.forks) || row.plays.length>64 ||
        (row.reply && !row.plays.some(p=>p.text===row.reply))) throw Error('Incomplete trace');
    if (!records.length) continue;
    row.evidence=[];
    const first=new Map();
    for(const p of row.plays)if(!first.has(p.text))first.set(p.text,p);
    for (const {id,text} of records) {
      const play=first.get(text);
      if (play) row.evidence.push({id,attempt:play.attempt,text:play.text});
    }
    row.exactRecords=row.evidence.filter(e=>e.text===row.reply).map(e=>e.id);
  }
}
module.exports={trace};
