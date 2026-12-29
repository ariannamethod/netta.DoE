'use strict';
const $=id=>document.getElementById(id);
const bytes=str=>Uint8Array.from(atob(str),c=>c.charCodeAt(0));
const question='What did Virello record during the earthquake?';
const opening='What makes me different?';
let model='',S,B,provider=null,source='',fileName='',log=[],serial=0,last='',custom=null,selected='2';
function add(parent,tag,text,cls=''){
 const n=document.createElement(tag);
 n.textContent=text;n.className=cls;parent.append(n);return n;
}
function notify(t=''){ $('notice').hidden=!t;$('notice').textContent=t }
function reset(){
 ++serial; S.clear(); log=[];last='';$('chat').replaceChildren();
 const n=add($('chat'),'div','Начни с любой реплики ниже или напиши свой вопрос.');n.id='guide';
 $('send').disabled=false;$('retry').disabled=$('save').disabled=true;$('q').value='';
 $('votes').replaceChildren();$('hint').textContent='Голоса появятся после ответа.';notify();
}
function example(name,q,branch=false){
 const el=add($('chips'),'button',name);
 el.onclick=()=>{$('branch').checked=branch;send(q)};
}
function controls(){
 $('chips').replaceChildren();
 if(source===demo){
  example('Станция',question);example('Батарея','How long does its battery last?');example('Ещё','What else?');
  example('Маяк','What is the Nembri lighthouse?',true);
 }else if(source){
  example('Ещё по теме','Tell me more.');example('О себе','Who are you?');example('Дом · BPE','home',true);
 }else{
  example('О себе','Who are you?');example('Язык',opening);example('Резонанс','Why does resonance matter?');example('Дом · BPE','home',true);
 }
 $('source').textContent=provider?fileName:'Только корпус';
 $('count').textContent=provider?' · '+provider.count+' абз.':'';
 $('off').hidden=!provider;$('paste').textContent=provider?'Изменить':'Вставить текст';
 $('sample').textContent=source===demo?'Вопрос о станции':'Пример со станцией';
}
function channels(node,c){
 node.replaceChildren();if(!c)return;
 c.gates.forEach((g,i)=>{
   const line=add(node,'div','','vote');add(line,'span','E'+(i+1));
   add(add(line,'i',''),'b','').style.width=(100*g)+'%';
   add(line,'span',(100*g).toFixed(1)+'%');
 });
}
function render(r,base,branch,starter){
 $('guide')?.remove();
 const t=add($('chat'),'article','','turn');
 const c=r.candidates[0];const trace=c?.trace;
 const user=add(t,'div',r.q,'user');user.dir='auto';
 const route={'corpus-reply':'Реплика целиком','source-record':'Запись целиком',
   bpe:'Ветка BPE',mixed:'Корпус + текст',empty:'Нет совпадения'}[r.replyForm];
 add(t,'div',route+'  ·  '+model.replace(/\.amwf$/i,'')+(starter?'  ·  Пример':''),'eyebrow by');
 const text=r.reply||(r.plan.more?'В этой теме я не нашёл другого подходящего фрагмента.':'В доступных фрагментах нет близкого ответа. Попробуй назвать тему или подключи текст.');
 const p=add(t,'div','','reply');p.dir='auto';
 if(trace){p.append(document.createTextNode(trace.left));add(p,'mark',trace.right)}
 else if(c?.lead){p.append(document.createTextNode(c.lead));add(p,'span',text.slice(c.lead.length),'source')}
 else p.textContent=text;
 const details=add(t,'details','');
 add(details,'summary',r.refs.length?r.refs.join('  +  ')+'　·　Разбор':'Как прошёл поиск');
 const box=add(details,'div','','analysis');
 if(branch&&!trace)add(box,'p','Нового перехода для этой фразы нет. Использован обычный режим.','quiet');
 if(trace){
  add(box,'strong','Переход после «'+trace.bridge+'»');
  add(box,'p',trace.from);add(box,'p',trace.to);
 }
 if(r.plan.carry.length)add(box,'p','Из прошлого вопроса — '+r.plan.carry.join(', '),'small');
 add(box,'p','Остров · '+r.island.length+' фрагментов. Вариантов для выбора · '+r.candidates.length+'.','small');
 if(c&&r.english){
  add(box,'h3','Голоса экспертов');channels(add(box,'div','','line'),c);
  add(box,'p','Оценки по порядку — '+c.proposals.map(n=>n.toFixed(2)).join(' / '),'quiet');
 }else if(!r.english)add(box,'p','Поиск по словам. Эксперты обучены на английском.','small');
 if(provider||r.plan.carry.length){
   add(box,'h3','Без внешнего текста и истории');add(box,'p',base.reply||'Нет совпадения.');
 }
 if(r.candidates.length>1){
  const more=add(box,'details','');add(more,'summary','Другие варианты');
  for(const alt of r.candidates.slice(1,4)){add(more,'small',alt.refs.join(' + '));add(more,'p',alt.text)}
 }
 const chat=$('chat');chat.scrollTop+=t.getBoundingClientRect().top-chat.getBoundingClientRect().top;
 channels($('votes'),r.english&&c);
 $('hint').textContent=c&&r.english?'Доля каждого голоса при выборе последней реплики.':!r.english?'Для этого языка доступен поиск по словам.':'Близких реплик нет.';
 log.push({role:'user',text:r.q},{role:'assistant',text:r.reply,refs:r.refs,route,replyForm:r.replyForm,options:r.candidates.length,branch:trace||null});
 $('save').disabled=$('retry').disabled=false;
}
async function send(q,starter=false){
 q=q.trim();if(!q){$('q').focus();return}
 const ticket=++serial,branch=$('branch').checked;
 const session=S;
 notify();$('send').disabled=true;last=q;$('q').value='';
 try{
  const r=await session.ask(q,{branch:true,onlyBranch:branch});
  if(ticket!==serial)return;
  const bare=(provider||r.plan.carry.length)?await session.ask(q,{use:false,commit:false,branch:true,onlyBranch:branch}):r;
  if(ticket!==serial)return;
  render(r,bare,branch,starter);
 }catch(e){if(ticket===serial)notify(e.message)}
 finally{if(ticket===serial)$('send').disabled=false}
}
function load(data,name,label=LeoIslands.fileLabel(name)){
 const b=AMWF.load(data),base=LeoIslands.core(b,{label}),next=LeoIslands.session(base);
 next.attach(provider);B=base;S=next;model=name;
 $('variant').textContent=label;
 $('size').textContent=(data.length/1024).toFixed(1)+' КиБ · '+B.count.toLocaleString('ru-RU')+' пар';
 const q=last;reset();controls();if(q||!provider)send(q||opening,!q);
}
function install(text,name){
 if(new TextEncoder().encode(text).length>4194304)throw Error('Размер текста превышает 4 МиБ.');
 const p=text?LeoIslands.textProvider(text,name):null;
 if(text!==null&&!p?.count)throw Error('Добавь хотя бы один непустой абзац.');
 const q=last;
 S.attach(p);provider=p;source=text||'';fileName=name||'';
 reset();controls();if(q)send(q);
}
$('model').onchange=()=>{
 const k=$('model').value;
 try{if(k==='custom')load(custom.data,custom.name);else load(bytes(weights[k]),'000'+k+'.amwf','Leo');selected=k}
 catch(e){$('model').value=selected;notify(e.message)}
};
$('load').onclick=()=>$('weight').click();
$('weight').onchange=async ev=>{
 const f=ev.target.files[0];if(!f)return;ev.target.value='';
 try{
   if(f.size>16777216)throw Error('Выбери файл .amwf до 16 МиБ.');
   const data=new Uint8Array(await f.arrayBuffer());
   load(data,f.name);custom={data,name:f.name};
   const opt=$('opt')||add($('model'),'option','');
   opt.id='opt';opt.value='custom';opt.textContent=f.name;selected=$('model').value='custom';
 }catch(e){notify('Файл весов не открыт. '+e.message)}
};
$('txt').onchange=async ev=>{
 const f=ev.target.files[0];if(!f)return;ev.target.value='';
 try{
  if(f.size>4194304)throw Error('Размер файла превышает 4 МиБ.');
  install(new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer()),f.name);
 }catch(e){notify('Текст не подключён. '+e.message)}
};
$('sample').onclick=()=>{$('branch').checked=false;last=question;install(demo,'Fieldnotes.txt')};
$('off').onclick=()=>install(null);
$('loadtxt').onclick=()=>$('txt').click();
$('paste').onclick=()=>{$('notes').value=source;$('issue').textContent='';$('editor').showModal()};
$('resetDemo').onclick=()=>{$('notes').value=demo};
$('close').onclick=()=>$('editor').close();
$('apply').onclick=()=>{
 try{install($('notes').value,'Текст');$('editor').close()}catch(e){$('issue').textContent=e.message}
};
$('clear').onclick=reset;
$('retry').onclick=()=>send(last);
$('ask').onsubmit=e=>{e.preventDefault();if(!$('send').disabled)send($('q').value)};
$('q').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!$('send').disabled)send($('q').value)}};
$('save').onclick=()=>{
 const blob=new Blob([JSON.stringify({modelName:'netta.DoE',variant:$('variant').textContent,model,source:fileName,dialogue:log},null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob);const a=document.createElement('a');
 a.href=url;a.download='dialogue-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
};
try{load(bytes(weights[2]),'0002.amwf','Leo')}catch(e){notify(e.message)}
