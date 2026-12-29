// From this directory run: node demo-provider.js

function connect(name,lookup){
  return {name,async search({question,tokens,carry,limit,time}){
    const rows=await lookup({question,tokens,carry,limit,time});
    return rows.slice(0,limit).map(({id,text})=>({id:String(id),text:String(text)}));
  }};
}
module.exports={connect};
if(require.main===module){
 const {base,L}=require('./testload.js');
 const s=L.session(base);
 const mock=async({tokens})=>tokens.includes('virello')?
  [{id:'sim-03',text:'The Virello earthquake recorder measured 3.1.'}]:[];
 s.attach(connect('Simulator',mock));
 s.ask('What did Virello record during the earthquake?').then(r=>console.log(r.reply,r.refs));
}
