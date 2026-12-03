const $=id=>document.getElementById(id);
let data={projects:[],tasks:[],sessions:[],notes:[]},view='dashboard',chosenProject='all';
const fmt=new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'long',year:'numeric'});
$('today').textContent=fmt.format(new Date());
async function api(path,method='GET',body){
 const res=await fetch('/api'+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 if(!res.ok){let msg;try{msg=(await res.json()).detail}catch{}throw Error(msg||'Error '+res.status)}
 return res.json();
}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function duration(s){return Math.max(0,(new Date(s.ended_at||Date.now())-new Date(s.started_at))/1000)}
function pretty(seconds){const m=Math.round(seconds/60);return m>=60?Math.floor(m/60)+'h '+String(m%60).padStart(2,'0')+'m':m+' min'}
async function refresh(){
 data=await api('/state');const previous=$('project').value||chosenProject;
 $('project').replaceChildren();const all=el('option','','Todos los proyectos');all.value='all';$('project').append(all);
 for(const p of data.projects){const o=el('option','',p.name);o.value=p.id;$('project').append(o)}
 $('project').value=[...$('project').options].some(o=>o.value===previous)?previous:'all';
 chosenProject=$('project').value;render();
}
function render(){
 const project=$('project').value,context=$('context').value;
 const filtered=data.tasks.filter(t=>(project==='all'||String(t.project_id)===project)&&(context==='Todos'||t.context===context));
 $('metric-projects').textContent=data.projects.length;
 $('metric-pending').textContent=data.tasks.filter(t=>t.status==='Pendientes').length;
 $('metric-active').textContent=data.tasks.filter(t=>t.status==='Activas').length;
 $('metric-time').textContent=pretty(data.sessions.reduce((a,s)=>a+duration(s),0));
 const running=data.sessions.find(s=>!s.ended_at);
 $('running').textContent=running?'● En marcha: '+(data.tasks.find(t=>t.id===running.task_id)?.title||'Tarea')+' · '+pretty(duration(running)):'';
 $('board').replaceChildren();
 for(const status of ['Activas','Pendientes','Terminadas']){
  const col=el('section','column');col.dataset.status=status;
  const tasks=filtered.filter(t=>t.status===status);
  const title=el('h2','',status);title.append(el('span','count',String(tasks.length)));col.append(title);
  if(!tasks.length)col.append(el('div','empty',status==='Activas'?'Sin tareas en marcha':'No hay tareas aquí'));
  for(const t of tasks){
   const card=el('article','task');
   card.append(el('span','pill',data.projects.find(p=>p.id===t.project_id)?.name||'Proyecto'),el('h3','',t.title));
   card.append(el('div','meta','⌖ '+t.context+'  ·  ◷ '+pretty(data.sessions.filter(s=>s.task_id===t.id).reduce((a,s)=>a+duration(s),0))));
   const actions=el('div','actions'),isRunning=running?.task_id===t.id;
   if(isRunning){const b=el('button','stop','■ Detener');b.onclick=async()=>{try{await api('/tasks/'+t.id+'/stop','POST',{completed:confirm('¿Has terminado esta tarea? Aceptar = terminada; Cancelar = seguir activa.')});await refresh()}catch(e){alert(e.message)}};actions.append(b)}
   else if(status!=='Terminadas'){const b=el('button','play','▶ Empezar');b.onclick=async()=>{try{await api('/tasks/'+t.id+'/play','POST');await refresh()}catch(e){alert(e.message)}};actions.append(b)}
   const note=el('button','','＋ Nota');note.onclick=async()=>{const body=prompt('Nota para '+t.title);if(body?.trim()){try{await api('/notes','POST',{body,task_id:t.id});await refresh()}catch(e){alert(e.message)}}};actions.append(note);
   card.append(actions);col.append(card);
  }
  $('board').append(col);
 }
 $('sessions').replaceChildren();if(!data.sessions.length)$('sessions').append(el('div','empty','Aún no has registrado sesiones.'));
 for(const s of data.sessions.slice(0,100)){const t=data.tasks.find(t=>t.id===s.task_id);$('sessions').append(el('div','session',(t?.title||'Tarea')+' · '+s.context+' · '+new Date(s.started_at).toLocaleString('es-ES')+' · '+pretty(duration(s))+(s.ended_at?'':' · En curso')))}
 $('notes').replaceChildren();if(!data.notes.length)$('notes').append(el('div','empty','Tu bandeja de ideas está vacía.'));
 for(const n of data.notes){const t=data.tasks.find(t=>t.id===n.task_id);$('notes').append(el('div','note',(t?'['+t.title+'] ':'')+n.body+'\n'+new Date(n.created_at).toLocaleString('es-ES')))}
 $('project-list').replaceChildren();for(const p of data.projects){const b=el('button','nav nav-project',(chosenProject===String(p.id)?'● ':'○ ')+p.name);b.onclick=()=>{chosenProject=String(p.id);$('project').value=chosenProject;setView('kanban')};$('project-list').append(b)}
}
function setView(next){view=next;const dash=next==='dashboard'||next==='kanban';$('dashboard').hidden=!dash;$('activity-view').hidden=next!=='activity';$('notes-view').hidden=next!=='notes';const titles={dashboard:'Panel de control',kanban:'Tablero Kanban',activity:'Registro de actividad',notes:'Ideas y notas'};$('page-title').textContent=titles[next];$('page-desc').textContent={dashboard:'Todo lo que tienes en marcha, de un vistazo.',kanban:'Organiza tu trabajo y controla el tiempo.',activity:'Historial real de tus sesiones de trabajo.',notes:'Captura ideas y conserva tus apuntes.'}[next];document.querySelector('.metrics').hidden=next!=='dashboard';document.querySelectorAll('.nav[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===next));render()}
document.querySelectorAll('.nav[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
$('project').onchange=()=>{chosenProject=$('project').value;render()};$('context').onchange=render;
$('side-add-project').onclick=async()=>{const name=prompt('Nombre del proyecto');if(name?.trim()){try{const result=await api('/projects','POST',{name});await refresh();chosenProject=String(result.id);$('project').value=chosenProject;setView('kanban')}catch(e){alert(e.message)}}};
$('add-project').onclick=()=> $('side-add-project').click();
$('add-task').onclick=async()=>{let project_id=Number($('project').value);if(!project_id&&data.projects.length===1)project_id=data.projects[0].id;if(!project_id)return alert('Selecciona un proyecto o crea uno primero.');const title=prompt('Nombre de la tarea');if(title?.trim()){try{await api('/tasks','POST',{project_id,title,context:$('context').value==='Todos'?'Casa':$('context').value});await refresh()}catch(e){alert(e.message)}}};
$('add-note').onclick=async()=>{const body=prompt('Nueva nota o idea');if(body?.trim()){try{await api('/notes','POST',{body});await refresh();setView('notes')}catch(e){alert(e.message)}}};
refresh().catch(e=>alert(e.message));if('serviceWorker'in navigator)navigator.serviceWorker.register('/static/sw.js').catch(()=>{});
