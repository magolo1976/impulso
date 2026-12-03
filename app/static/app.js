const $=id=>document.getElementById(id);
let data={projects:[],tasks:[],sessions:[],notes:[]};
async function api(path,method='GET',body){
 const res=await fetch('/api'+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 if(!res.ok){let msg;try{msg=(await res.json()).detail}catch{}throw Error(msg||'Error '+res.status)}
 return res.json();
}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
async function refresh(){
 data=await api('/state');const previous=$('project').value;$('project').replaceChildren();
 for(const p of data.projects){const o=el('option','',p.name);o.value=p.id;$('project').append(o)}
 if(data.projects.some(p=>String(p.id)===previous))$('project').value=previous;
 render();
}
function render(){
 const project=Number($('project').value),context=$('context').value;
 const running=data.sessions.find(s=>!s.ended_at);
 $('running').textContent=running?'En marcha: '+(data.tasks.find(t=>t.id===running.task_id)?.title||'Tarea'):'Ninguna tarea en marcha';
 $('board').replaceChildren();
 for(const status of ['Activas','Pendientes','Terminadas']){
  const col=el('section','column');col.append(el('h2','',status));
  for(const t of data.tasks.filter(t=>t.project_id===project&&t.status===status&&(context==='Todos'||t.context===context))){
   const card=el('article','task');card.append(el('h3','',t.title),el('div','meta',t.context));
   const sessions=data.sessions.filter(s=>s.task_id===t.id);
   const seconds=sessions.reduce((sum,s)=>sum+(new Date(s.ended_at||Date.now())-new Date(s.started_at))/1000,0);
   card.append(el('div','meta',Math.round(seconds/60)+' min acumulados'));
   const actions=el('div','actions');
   const isRunning=running?.task_id===t.id;
   if(isRunning){const b=el('button','','■ Stop');b.onclick=async()=>{try{await api('/tasks/'+t.id+'/stop','POST',{completed:confirm('¿Has terminado esta tarea?')});await refresh()}catch(e){alert(e.message)}};actions.append(b)}
   else if(status!=='Terminadas'){const b=el('button','','▶ Play');b.onclick=async()=>{try{await api('/tasks/'+t.id+'/play','POST');await refresh()}catch(e){alert(e.message)}};actions.append(b)}
   const note=el('button','','+ Nota');note.onclick=async()=>{const body=prompt('Nota para '+t.title);if(body?.trim()){try{await api('/notes','POST',{body,task_id:t.id});await refresh()}catch(e){alert(e.message)}}};actions.append(note);
   card.append(actions);col.append(card);
  }
  $('board').append(col);
 }
 $('notes').replaceChildren(...data.notes.filter(n=>!n.task_id).map(n=>el('div','note',n.body)));
}
$('project').onchange=render;$('context').onchange=render;
$('add-project').onclick=async()=>{const name=prompt('Nombre del proyecto');if(name?.trim()){try{await api('/projects','POST',{name});await refresh();$('project').value=data.projects[0].id;render()}catch(e){alert(e.message)}}};
$('add-task').onclick=async()=>{const project_id=Number($('project').value);if(!project_id)return alert('Crea primero un proyecto');const title=prompt('Nombre de la tarea');if(title?.trim()){try{await api('/tasks','POST',{project_id,title,context:$('context').value==='Todos'?'Casa':$('context').value});await refresh()}catch(e){alert(e.message)}}};
$('add-note').onclick=async()=>{const body=prompt('Nueva nota o idea');if(body?.trim()){try{await api('/notes','POST',{body});await refresh()}catch(e){alert(e.message)}}};
refresh().catch(e=>alert(e.message));if('serviceWorker'in navigator)navigator.serviceWorker.register('/static/sw.js').catch(()=>{});
