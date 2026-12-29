// SPDX-License-Identifier: AGPL-3.0-only
// A route is an array of [question, {id, text}] pairs. Only the scorer
// sees the reference. Every policy makes its own subsequent requests.
'use strict';
const {session,train,rank,local}=require('./thread.cjs');

function uniform(){
  const vote=()=>({gates:[.25,.25,.25,.25]});
  return {vote,...train(vote)};
}

async function measure(model,provider,routes,policy='learned'){
  const results=[];
  for(const route of routes){
    const reader=session(model,provider,policy);
    const turns=[];
    for(const [q,reference] of route){
      const t=await reader.ask(q);
      turns.push({...t,target:reference.id,offered:t.candidates.includes(reference.id),
        correct:t.id===reference.id&&t.reply===reference.text});
    }
    results.push(turns);
  }
  return results;
}

function totals(rows){
  const count=field=>rows[0].map((_,i)=>rows.filter(r=>r[i][field]).length);
  return {routes:rows.length,correct:count('correct'),offered:count('offered'),
    complete:rows.filter(r=>r.every(t=>t.correct)).length};
}

// For each pair the same two records stay on the shelf. Swap the people
// in the opening exchange and ask exactly the same second question.
function transfers(){
  const cases=[];
  for(const [a,b,verb,follow,property,left,right] of [
    ['Nolin','Sera','invite','What does she collect?','collects','shells','keys'],
    ['Ravi','Bora','thank','What does he teach?','teaches','dance','drawing'],
    ['Jora','Kali','visit','Where does she skate?','skates at','the rink','the lake'],
    ['Otto','Lars','hire','What does he repair?','repairs','clocks','radios']
  ]){
    for(const leading of [true,false]){
      const facts=[a,b].map((name,i)=>({id:String(i),text:leading?
        name+' '+property+' '+[left,right][i]+'.':
        'On Fridays '+name+' '+property+' '+[left,right][i]+'.'}));
      for(const i of [0,1]){
        const from=[a,b][i], to=[b,a][i];
        const question='Who did '+from+' '+verb+'?';
        const intro={id:'intro',text:from+' did '+verb+' '+to+'.'};
        cases.push({facts:[intro,...facts],route:[[question,intro],[follow,facts[1-i]]]});
      }
    }
  }
  return cases;
}

async function transferScores(model,policy='learned'){
  const rows=[];
  for(const {facts,route} of transfers()){
    const [a]=await measure(model,local(facts),[route],policy);
    const [b]=await measure(model,local(facts.slice().reverse()),[route],policy);
    if(a.some((t,i)=>t.id!==b[i].id||t.reply!==b[i].reply||t.source!==b[i].source))
      throw Error('Changing record order changed the choice');
    rows.push(a);
  }
  return totals(rows);
}
// Freeze the same observed history and candidate records for every cell.
// Rows supply temporary coefficients. Columns supply the gate function.
function crossGates(models,examples,policy='learned'){
  return models.map(({weights})=>models.map(({vote})=>{
    let correct=0;
    for(const {q,history,records,reference} of examples){
      const r=rank({vote,weights},q,history,records,policy).record;
      if(r&&r.id===reference.id&&r.text===reference.text)correct++;
    }
    return correct;
  }));
}
module.exports={uniform,measure,totals,transfers,transferScores,crossGates};
if(require.main===module)(async()=>{
  const {panel}=require('./thread.cjs');
  const control=uniform();
  for(const p of ['independent','overlap','roles','structure','learned'])
    console.log(p==='learned'?'uniform':p,JSON.stringify(await transferScores(control,p)));
  for(const file of process.argv.slice(2))
    console.log(file,JSON.stringify(await transferScores(panel(file))));
})().catch(e=>{console.error(e.message);process.exitCode=1});
