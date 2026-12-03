const $=id=>document.getElementById(id);
let db={},project='all',context='Todos',page='proyectos',tab='kanban',selectedTask=null,weekShift=0;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>new Date(x).toLocaleDateString('es-ES');
const mins=s=>Math.max(0,Math.round((new Date(s.ended_at||Date.now())-new Date(s.started_at))/60000));
const duration=n=>Math.floor(n/60)+'h '+String(n%60).padStart(2,'0')+'min';
const total=t=>db.sessions.filter(s=>s.task_id===t.id).reduce((a,s)=>a+mins(s),0);
const running=()=>db.sessions.find(s=>!s.ended_at);
const name=id=>db.projects.find(p=>p.id===id)?.name||'Proyecto';
const children=t=>db.tasks.filter(x=>x.parent_id===t.id);
const contexts=t=>db.task_contexts.filter(x=>x.task_id===t.id).map(x=>x.context);
const cols=p=>{let id=db.project_templates.find(x=>x.project_id===p)?.template_id||1;return JSON.parse((db.templates.find(x=>x.id===id)||db.templates[0]).columns_json)};
async function api(url,method='GET',body){const r=await fetch('/api'+url,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok){let d=await r.json().catch(()=>({}));throw Error(d.detail||'HTTP '+r.status)}return r.json()}
async function action(fn){try{await fn();await load()}catch(e){alert(e.message)}}
async function load(){db=await api('/full');if(!db.projects.length)project='all';if(project!=='all'&&!db.projects.some(p=>String(p.id)===project))project='all';render()}
function modal(title,html,submit){let root=$('modal-root');root.innerHTML='<div class="modal-backdrop"><div class="dialog" role="dialog" aria-modal="true"><h2>'+esc(title)+'</h2><form id="modal-form">'+html+'<div class="dialog-actions"><button type="button" id="cancel-modal">Cancelar</button><button class="save">Guardar</button></div></form></div></div>';root.querySelector('#cancel-modal').onclick=()=>root.replaceChildren();root.querySelector('.modal-backdrop').onclick=e=>{if(e.target.classList.contains('modal-backdrop'))root.replaceChildren()};root.querySelector('form').onsubmit=async e=>{e.preventDefault();try{await submit(new FormData(e.target));root.replaceChildren();await load()}catch(err){alert(err.message)}};return root}
const field=(label,key,value='',type='text')=>'<label class="field">'+esc(label)+'<input type="'+type+'" name="'+key+'" value="'+esc(value)+'" required></label>';
function newProject(){modal('Nuevo proyecto',field('Nombre','name'),async f=>{let p=await api('/projects','POST',{name:f.get('name')});project=String(p.id)})}
function renameProject(p){modal('Renombrar proyecto',field('Nombre','name',p.name),f=>api('/projects/'+p.id,'PATCH',{name:f.get('name')}))}
function renameContext(c){modal('Renombrar entorno',field('Nombre','name',c.name),f=>api('/contexts/'+encodeURIComponent(c.name),'PATCH',{name:f.get('name')}))}
function newTask(parent=null){if(!db.projects.length)return newProject();let pid=parent?.project_id||(project==='all'?db.projects[0].id:Number(project));let root=modal(parent?'Añadir subtarea':'Nueva tarea','<label class="field">Proyecto<select name="project_id" '+(parent?'disabled':'')+'>'+db.projects.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('')+'</select></label>'+field('Título','title')+'<label class="field">Descripción<textarea name="description" rows="3"></textarea></label>'+field('Estimación en minutos','estimated_minutes',30,'number')+'<label class="field">Prioridad<select name="priority"><option value="1">Alta</option><option value="2" selected>Media</option><option value="3">Baja</option></select></label>'+field('Entornos (separados por comas)','contexts','Casa'),async f=>api('/tasks/full','POST',{project_id:parent?pid:Number(f.get('project_id')),title:f.get('title'),description:f.get('description'),estimated_minutes:Number(f.get('estimated_minutes')),priority:Number(f.get('priority')),contexts:f.get('contexts').split(',').map(x=>x.trim()).filter(Boolean),parent_id:parent?.id||null}));root.querySelector('[name="project_id"]').value=pid}
function editTask(t){let root=modal('Detalles de '+t.title,field('Título','title',t.title)+'<label class="field">Descripción<textarea name="description">'+esc(t.description||'')+'</textarea></label>'+field('Estimación (minutos)','estimated_minutes',t.estimated_minutes,'number')+field('Entornos','contexts',contexts(t).join(', '))+'<label class="field">Prioridad<select name="priority"><option value="1">Alta</option><option value="2">Media</option><option value="3">Baja</option></select></label><label class="field">Dónde lo dejé<textarea name="resume_note">'+esc(t.resume_note||'')+'</textarea></label>',async f=>api('/tasks/'+t.id,'PATCH',{title:f.get('title'),description:f.get('description'),estimated_minutes:Number(f.get('estimated_minutes')),priority:Number(f.get('priority')),contexts:f.get('contexts').split(',').map(x=>x.trim()).filter(Boolean),resume_note:f.get('resume_note')}));root.querySelector('[name="priority"]').value=t.priority}
function switchTo(t){let active=running(),old=db.tasks.find(x=>x.id===active?.task_id);if(!old)return action(()=>api('/tasks/'+t.id+'/play/full','POST'));modal('Cambiar a '+t.title,'<p>Se detendrá la sesión de '+esc(old.title)+'.</p><label class="field">¿Etapa anterior completada?<select name="completed"><option value="no">No, conservar su columna</option><option value="yes">Sí, avanzar de columna</option></select></label><label class="field">Nota para retomar la tarea anterior<textarea name="resume_note">'+esc(old.resume_note||'')+'</textarea></label>',async f=>api('/tasks/'+t.id+'/switch','POST',{completed_previous:f.get('completed')==='yes',resume_note:f.get('resume_note')}))}
function stop(t){modal('Detener · '+t.title,'<label class="field">Nota para retomar<textarea name="resume_note" rows="3">'+esc(t.resume_note||'')+'</textarea></label><label class="field">¿Has completado la etapa?<select name="completed"><option value="no">No, permanecer aquí</option><option value="yes">Sí, avanzar a la siguiente columna</option></select></label>',async f=>api('/tasks/'+t.id+'/stop/full','POST',{completed:f.get('completed')==='yes',resume_note:f.get('resume_note')}))}
function sessionHistory(t=null){
 const records=db.sessions.filter(s=>!t||s.task_id===t.id).slice().sort((a,b)=>new Date(b.started_at)-new Date(a.started_at));
 let root=modal(t?'Sesiones · '+t.title:'Historial de sesiones','<div id="session-list"></div>',async()=>{});
 root.querySelector('.dialog-actions .save').remove();
 let list=root.querySelector('#session-list');
 if(!records.length){list.innerHTML='<p class="muted">Todavía no hay sesiones.</p>';return}
 for(const s of records){
  let row=document.createElement('div');row.className='list-row';
  let task=db.tasks.find(x=>x.id===s.task_id);
  let info=document.createElement('span');
  info.textContent=(task?.title||'Tarea')+' · '+new Date(s.started_at).toLocaleString('es-ES')+' · '+(s.ended_at?duration(mins(s)):'En curso')+' · '+s.context;
  row.append(info);
  if(s.ended_at)row.append(btn('Corregir',()=>correctSession(s)));
  list.append(row)
 }
}
function correctSession(s){
 const localValue=x=>{let d=new Date(x);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
 modal('Corregir sesión',field('Inicio','started_at',localValue(s.started_at),'datetime-local')+field('Fin','ended_at',localValue(s.ended_at),'datetime-local')+field('Entorno','context',s.context)+'<p class="muted">Los cambios quedan registrados en el historial de la tarea.</p>',async f=>{
  let started=new Date(f.get('started_at')),ended=new Date(f.get('ended_at'));
  if(!Number.isFinite(started.getTime())||!Number.isFinite(ended.getTime()))throw Error('Fechas no válidas');
  await api('/sessions/'+s.id,'PATCH',{started_at:started.toISOString(),ended_at:ended.toISOString(),context:f.get('context')})
 })
}
function note(t=null){
 let root=modal(t?'Nota de tarea':'Nueva idea','<label class="field">Texto<textarea name="body" rows="6" required></textarea></label><button class="voice-btn" type="button" id="voice-btn">🎙 Iniciar dictado</button><p class="muted" id="voice-help">Dictado disponible según navegador. Pulsa de nuevo para detener.</p>',async f=>api('/notes','POST',{body:f.get('body'),task_id:t?.id||null}));
 attachDictation(root);
}
function attachDictation(root){
 const Voice=window.SpeechRecognition||window.webkitSpeechRecognition;
 const button=root.querySelector('#voice-btn'),hint=root.querySelector('#voice-help'),area=root.querySelector('textarea[name="body"]');
 if(!button||!area)return;
 if(!Voice){button.disabled=true;hint.textContent='El navegador no admite reconocimiento de voz. Escribe la nota manualmente.';return}
 let recognition=null,requested=false,finalText='',base='',stopping=false;
 function reset(){requested=false;stopping=false;recognition=null;button.textContent='🎙 Iniciar dictado'}
 function start(){
  if(requested)return;
  base=area.value.trim();finalText='';requested=true;stopping=false;
  recognition=new Voice();recognition.lang='es-ES';recognition.continuous=true;recognition.interimResults=true;
  const current=recognition;
  current.onresult=e=>{
   let interim='';
   for(let i=e.resultIndex;i<e.results.length;i++){
    const result=e.results[i],text=result[0].transcript.trim();
    if(result.isFinal){finalText+=(finalText?' ':'')+text}else interim+=(interim?' ':'')+text;
   }
   area.value=[base,finalText,interim].filter(Boolean).join(' ').trim();
  };
  current.onerror=e=>{
   hint.textContent=e.error==='not-allowed'?'Permiso de micrófono denegado.':e.error==='no-speech'?'No se ha detectado voz. Puedes reanudar el dictado.':'Reconocimiento interrumpido: '+e.error;
   if(e.error==='not-allowed'||e.error==='service-not-allowed')requested=false;
  };
  current.onend=()=>{
   if(!requested||stopping||!document.contains(button)){reset();return}
   // Algunos navegadores finalizan automáticamente tras silencio; reanudar solo mientras siga solicitado.
   try{current.start()}catch(e){hint.textContent='Pulsa Iniciar dictado para continuar.';reset()}
  };
  try{current.start();button.textContent='■ Detener dictado';hint.textContent='Escuchando. Pulsa Detener para finalizar.'}
  catch(e){hint.textContent='No se pudo iniciar el micrófono: '+e.message;reset()}
 }
 function stop(){if(!requested)return;requested=false;stopping=true;button.textContent='🎙 Iniciar dictado';hint.textContent='Dictado detenido. Puedes revisar y editar el texto.';try{recognition?.stop()}catch(e){reset()}}
 button.onclick=()=>requested?stop():start();
 root.querySelector('#cancel-modal')?.addEventListener('click',stop);
 root.querySelector('form')?.addEventListener('submit',stop);
 const observer=new MutationObserver(()=>{if(!document.contains(button)){stop();observer.disconnect()}});
 observer.observe(root,{childList:true});
}
function editNote(n){
 const meta=db.note_meta.find(x=>x.note_id===n.id)||{};
 let root=modal('Editar nota',field('Título','title',meta.title||'')+'<label class="field">Contenido<textarea name="body" rows="7" required>'+esc(n.body)+'</textarea></label><button class="voice-btn" type="button" id="voice-btn">🎙 Iniciar dictado</button><p class="muted" id="voice-help">Dictado disponible según navegador.</p><label class="field">Tarea asociada<select name="task_id"><option value="">Sin asociar</option>'+db.tasks.map(t=>'<option value="'+t.id+'">'+esc(name(t.project_id)+' · '+t.title)+'</option>').join('')+'</select></label>',f=>api('/notes/'+n.id,'PATCH',{title:f.get('title'),body:f.get('body'),task_id:f.get('task_id')?Number(f.get('task_id')):null}));
 root.querySelector('[name="task_id"]').value=n.task_id||'';attachDictation(root);
}
function convertIdea(n){
 if(!db.projects.length)return newProject();
 let root=modal('Convertir idea en tarea','<label class="field">Proyecto<select name="project_id">'+db.projects.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('')+'</select></label>'+field('Entornos (separados por comas)','contexts','Casa'),async f=>{
  let result=await api('/notes/'+n.id+'/convert','POST',{project_id:Number(f.get('project_id')),contexts:f.get('contexts').split(',').map(x=>x.trim()).filter(Boolean)});
  project=String(f.get('project_id'));page='proyectos';selectedTask=result.id
 });
 root.querySelector('[name="project_id"]').value=project==='all'?db.projects[0].id:project;
}
function btn(label,fn,cls=''){let b=document.createElement('button');b.textContent=label;b.className=cls;b.onclick=e=>{e.stopPropagation();fn()};return b}
function card(t,accent){let e=document.createElement('article');e.className='task-card'+(running()?.task_id===t.id?' active-card':'')+(t.canceled?' canceled':'');e.style.setProperty('--accent',accent);e.innerHTML='<div class="task-row"><span class="task-square"></span><h3>'+esc((t.canceled?'(cancelada) ':'')+t.title)+'</h3></div>'+(total(t)?'<div class="task-meta">◷ '+duration(total(t))+'</div>':'')+(t.resume_note?'<div class="task-meta">↳ '+esc(t.resume_note)+'</div>':'');e.onclick=()=>{selectedTask=t.id;render();editTask(t)};e.draggable=!running()||running().task_id!==t.id;e.dataset.taskId=t.id;e.ondragstart=ev=>{ev.dataTransfer.setData('text/plain',String(t.id));ev.dataTransfer.effectAllowed='move'};let actions=document.createElement('div');actions.className='task-actions';if(running()?.task_id===t.id)actions.append(btn('■ Stop',()=>stop(t)));else if(t.status!=='Terminadas'&&!t.canceled)actions.append(btn(running()?'↪ Cambiar':'▶ Play',()=>switchTo(t)));actions.append(btn('✎',()=>editTask(t)));actions.append(btn('＋ Nota',()=>note(t)));actions.append(btn('◷',()=>sessionHistory(t)));if(!t.parent_id)actions.append(btn('＋ Subtarea',()=>newTask(t)));if(!running()||running().task_id!==t.id){let select=document.createElement('select');select.title='Mover a otra columna';select.innerHTML='<option value="">Mover…</option>'+cols(t.project_id).map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join('');select.onclick=e=>e.stopPropagation();select.onchange=e=>action(()=>api('/tasks/'+t.id,'PATCH',{stage_id:e.target.value}));actions.append(select);actions.append(btn(t.canceled?'↺':'⊘',()=>action(()=>api('/tasks/'+t.id,'PATCH',t.canceled?{canceled:false,stage_id:'pending'}:{canceled:true}))))}e.append(actions);return e}
function shown(){let q=$('search').value.toLowerCase();return db.tasks.filter(t=>(project==='all'||String(t.project_id)===project)&&(context==='Todos'||contexts(t).includes(context))&&(!q||t.title.toLowerCase().includes(q)))}
function renderBoard(){let board=$('board');board.replaceChildren();let all=project==='all';let columns=all?[{id:'pending',name:'Pendiente',kind:'pending',color:'#2997ed'},{id:'active',name:'Activa',kind:'active',color:'#f4c252'},{id:'review',name:'Revisión',kind:'custom',color:'#a579df'},{id:'done',name:'Terminada',kind:'done',color:'#969da6'}]:cols(Number(project));let tasks=shown();for(const c of columns){let pale=c.kind==='pending'?'#eef4ff':c.kind==='done'?'#f5f6f8':c.kind==='active'?'#fff7ec':'#f3efff';let head=c.kind==='pending'?'#e1ebfd':c.kind==='done'?'#e8eaee':c.kind==='active'?'#fff0d9':'#ebe4fc';let column=document.createElement('section');column.className='kanban-column';column.style.cssText='--accent:'+c.color+';--pale:'+pale+';--head:'+head+';--border:'+head;let ts=tasks.filter(t=>all?(c.kind==='custom'?t.status==='Activas'&&t.stage_id!=='active':t.status===(c.kind==='pending'?'Pendientes':c.kind==='done'?'Terminadas':'Activas')&&(c.kind!=='active'||t.stage_id==='active')):t.stage_id===c.id);column.innerHTML='<div class="column-heading"><span class="dot"></span>'+esc(c.name)+' <small>('+ts.length+')</small></div>';let body=document.createElement('div');body.className='column-body';for(const t of ts)body.append(card(t,c.color))column.append(body);column.ondragover=e=>{e.preventDefault();column.classList.add('drop-target')};column.ondragleave=e=>{if(!column.contains(e.relatedTarget))column.classList.remove('drop-target')};column.ondrop=e=>{e.preventDefault();column.classList.remove('drop-target');const id=Number(e.dataTransfer.getData('text/plain'));const t=db.tasks.find(x=>x.id===id);if(!t||t.canceled)return;if(project==='all'&&t.stage_id!==c.id&&c.kind==='custom')return;let target=project==='all'?(cols(t.project_id).find(x=>x.kind===c.kind)||cols(t.project_id).find(x=>x.kind==='active')):c;if(target)action(()=>api('/tasks/'+id,'PATCH',{stage_id:target.id}))};column.append(btn('＋ Añadir subtarea',()=>newTask(selectedParent()||null),'add-subtask'));board.append(column)}}
function selectedParent(){let id=Number($('parent-task').value);return db.tasks.find(t=>t.id===id)}
function renderProgress(){let list=db.tasks.filter(t=>!t.parent_id&&(project==='all'||String(t.project_id)===project));$('parent-task').innerHTML=list.map(t=>'<option value="'+t.id+'">'+esc(t.title)+'</option>').join('');let selected=list.find(t=>t.id===selectedTask)||list[0];if(selected){$('parent-task').value=selected.id;selectedTask=selected.id}let box=$('progress-content');if(!selected){box.innerHTML='<p class="progress-content muted">Crea una tarea para empezar.</p>';return}let sub=children(selected),valid=sub.filter(t=>!t.canceled),done=valid.filter(t=>t.status==='Terminadas').length,percentage=valid.length?Math.round(done/valid.length*100):(selected.status==='Terminadas'?100:0);let sessions=db.sessions.filter(s=>s.task_id===selected.id||sub.some(t=>t.id===s.task_id)),minutes=sessions.reduce((a,s)=>a+mins(s),0),first=sessions.length?new Date(Math.min(...sessions.map(s=>new Date(s.started_at)))):null,last=sessions.length?new Date(Math.max(...sessions.map(s=>new Date(s.ended_at||Date.now())))):null;box.innerHTML='<div class="progress-content"><div class="progress-percent">Progreso: <strong>'+percentage+'%</strong></div><div class="progress-track"><div class="progress-fill" style="width:'+percentage+'%"></div></div><p class="progress-caption">Subtareas: '+done+' / '+valid.length+' completadas · '+sub.filter(t=>t.canceled).length+' canceladas</p><div class="stat-row"><span>◷ Tiempo trabajado</span><strong>'+duration(minutes)+'</strong></div><div class="stat-row"><span>◷ Tiempo desde inicio</span><strong>'+(first?Math.ceil((Date.now()-first)/86400000)+' días':'Sin iniciar')+'</strong></div><div class="stat-row"><span>▣ Última actividad</span><strong>'+(last?last.toLocaleString('es-ES'):'—')+'</strong></div></div>'}
function renderTimeline(){
 const t=db.tasks.find(x=>x.id===selectedTask)||db.tasks.find(x=>x.parent_id);
 const root=$('timeline-content');
 if(!t){root.innerHTML='<p class="progress-content muted">Selecciona una tarea.</p>';return}
 const related=[t.id,...db.tasks.filter(x=>x.parent_id===t.id).map(x=>x.id)];
 const ss=db.sessions.filter(s=>related.includes(s.task_id)).slice().sort((a,b)=>new Date(a.started_at)-new Date(b.started_at));
 if(!ss.length){root.innerHTML='<p class="progress-content muted">Todavía no hay sesiones.</p>';return}
 const first=new Date(ss[0].started_at),last=new Date(Math.max(...ss.map(x=>new Date(x.ended_at||Date.now()))));
 const elapsed=Math.max(1,last-first),worked=ss.reduce((a,x)=>a+Math.max(0,new Date(x.ended_at||Date.now())-new Date(x.started_at)),0);
 root.replaceChildren();
 let head=document.createElement('div');head.className='timeline-body';
 head.innerHTML='<div class="timeline-name">'+esc(t.title)+'</div><div class="timeline-since">Desde '+first.toLocaleString('es-ES')+'</div><div class="stat-row"><span>Tiempo activo</span><strong>'+duration(Math.round(worked/60000))+'</strong></div><div class="stat-row"><span>Tiempo transcurrido</span><strong>'+duration(Math.round(elapsed/60000))+'</strong></div><div class="stat-row"><span>Sesiones</span><strong>'+ss.length+'</strong></div>';
 let track=document.createElement('div');track.className='timeline-track';track.style.position='relative';track.style.minHeight='28px';
 for(const x of ss){let left=(new Date(x.started_at)-first)/elapsed*100,width=Math.max(.6,(new Date(x.ended_at||Date.now())-new Date(x.started_at))/elapsed*100);let bar=document.createElement('span');bar.style.cssText='position:absolute;left:'+left+'%;width:'+Math.min(width,100-left)+'%;height:14px;top:3px;background:#6296cc;border-radius:4px';bar.title=new Date(x.started_at).toLocaleString('es-ES')+' · '+duration(mins(x));track.append(bar)}
 head.append(track);head.append(btn('Ver sesiones',()=>sessionHistory(t)));root.append(head)
}
function sessionSlices(s,start,end){
 const a=new Date(s.started_at).getTime(),b=s.ended_at?new Date(s.ended_at).getTime():Date.now();
 return Math.max(0,Math.min(b,end)-Math.max(a,start));
}
function renderCalendar(){
 let mode=$('calendar-mode').value,base=new Date();
 if(mode==='month')base.setMonth(base.getMonth()+weekShift);
 else if(mode==='day')base.setDate(base.getDate()+weekShift);
 else base.setDate(base.getDate()+weekShift*7);
 let start=new Date(base);start.setHours(0,0,0,0);
 if(mode==='week')start.setDate(start.getDate()-(start.getDay()+6)%7);
 if(mode==='month')start.setDate(1);
 let days=mode==='day'?1:mode==='month'?new Date(start.getFullYear(),start.getMonth()+1,0).getDate():7;
 let end=new Date(start);end.setDate(end.getDate()+days-1);
 $('week-range').textContent=start.toLocaleDateString('es-ES',{day:'numeric',month:'short'})+' – '+end.toLocaleDateString('es-ES',{day:'numeric',month:'short',year:'numeric'});
 let root=$('calendar-content');root.replaceChildren();
 let grid=document.createElement('div');grid.className='week-grid';grid.style.setProperty('--days',days);
 grid.innerHTML='<div></div>';
 for(let i=0;i<days;i++){let d=new Date(start);d.setDate(d.getDate()+i);grid.innerHTML+='<div class="day-name">'+d.toLocaleDateString('es-ES',{weekday:'short',day:'numeric'})+'</div>'}
 let hourStart=mode==='month'?0:0,hourEnd=mode==='month'?1:24;
 for(let h=hourStart;h<hourEnd;h++){
  grid.innerHTML+='<div class="time-label">'+(mode==='month'?'':String(h).padStart(2,'0')+':00')+'</div>';
  for(let i=0;i<days;i++){
   let d=new Date(start);d.setDate(d.getDate()+i);if(mode!=='month')d.setHours(h);
   let until=new Date(d);if(mode==='month')until.setDate(until.getDate()+1);else until.setHours(until.getHours()+1);
   let matching=db.sessions.map(s=>({s,ms:sessionSlices(s,d.getTime(),until.getTime())})).filter(x=>x.ms>0);
   let cell=document.createElement('div');cell.className='hour-cell';
   for(const {s,ms} of matching){let t=db.tasks.find(t=>t.id===s.task_id);let item=document.createElement('div');item.className='calendar-event';item.textContent=(t?.title||'Tarea')+' '+Math.round(ms/60000)+' min';item.title=new Date(s.started_at).toLocaleString('es-ES')+' · '+duration(mins(s));item.onclick=()=>sessionHistory(t||null);cell.append(item)}
   grid.append(cell)
  }
 }
 root.append(grid);
}
function other(){let root=$('other-view');root.replaceChildren();const block=(title,html)=>{let div=document.createElement('section');div.className='other-card';div.innerHTML='<h2>'+esc(title)+'</h2>'+html;root.append(div);return div};if(page==='ideas'){let div=block('Bandeja de ideas','');div.append(btn('＋ Capturar idea',()=>note()));for(const n of db.notes){let meta=db.note_meta.find(x=>x.note_id===n.id)||{};if(meta.status==='archived')continue;let row=document.createElement('div');row.className='list-row';let summary=document.createElement('span');summary.textContent=(meta.title?meta.title+' · ':'')+n.body+' · '+fmt(n.created_at);row.append(summary);row.append(btn('Editar',()=>editNote(n)));row.append(btn('Convertir en tarea',()=>convertIdea(n)));row.append(btn('Archivar',()=>action(()=>api('/notes/'+n.id,'PATCH',{status:'archived'}))));div.append(row)}}else if(page==='kpis'||page==='inicio'){
 let div=block('Indicadores de actividad','<label class="field">Período<select id="kpi-period"><option value="7">Últimos 7 días</option><option value="30">Últimos 30 días</option><option value="90">Últimos 90 días</option><option value="0">Todo el historial</option></select></label><div id="kpi-content"></div>');
 const calculate=()=>{
  const days=Number($('kpi-period').value),start=days?Date.now()-days*86400000:-Infinity;
  const ss=db.sessions.map(s=>({...s,worked:Math.max(0,Math.min(Date.now(),s.ended_at?new Date(s.ended_at).getTime():Date.now())-Math.max(start,new Date(s.started_at).getTime()))})).filter(s=>s.worked>0);
  const completed=db.tasks.filter(t=>t.status==='Terminadas'&&!t.canceled);
  const worked=ss.reduce((a,s)=>a+s.worked,0);
  const content=$('kpi-content');content.replaceChildren();
  let stats=document.createElement('div');stats.className='metric-grid';
  stats.innerHTML='<div class="metric">Proyectos<strong>'+db.projects.length+'</strong></div><div class="metric">Tareas completadas<strong>'+completed.length+'</strong></div><div class="metric">Sesiones<strong>'+ss.length+'</strong></div><div class="metric">Tiempo activo<strong>'+duration(Math.round(worked/60000))+'</strong></div>';
  content.append(stats);
  for(const kind of ['Proyecto','Entorno']){
   let section=document.createElement('section');section.className='other-card';section.innerHTML='<h3>Tiempo por '+kind.toLowerCase()+'</h3>';
   let map=new Map();
   for(const session of ss){const task=db.tasks.find(t=>t.id===session.task_id);let key=kind==='Proyecto'?name(task?.project_id):session.context;map.set(key,(map.get(key)||0)+session.worked)}
   for(const [key,n] of [...map].sort((a,b)=>b[1]-a[1])){let row=document.createElement('div');row.className='list-row';row.textContent=key+' · '+duration(Math.round(n/60000));section.append(row)}
   if(!map.size)section.append(document.createTextNode('Sin actividad en el período.'));
   content.append(section)
  }
 };
 $('kpi-period').onchange=calculate;calculate();
}else if(page==='entornos'){let div=block('Entornos disponibles','');div.append(btn('＋ Nuevo entorno',()=>modal('Nuevo entorno',field('Nombre','name'),f=>api('/contexts','POST',{name:f.get('name')}))));for(const c of db.contexts){let row=document.createElement('div');row.className='list-row';row.textContent=c.name+' · '+db.task_contexts.filter(x=>x.context===c.name).length+' tareas';row.append(btn('Renombrar',()=>renameContext(c)));if(!db.task_contexts.some(x=>x.context===c.name))row.append(btn('Eliminar',()=>{if(confirm('¿Eliminar el entorno '+c.name+'?'))action(()=>api('/contexts/'+encodeURIComponent(c.name),'DELETE'))}));div.append(row)}}else if(page==='ajustes'){let projects=block('Proyectos','');for(const p of db.projects){let row=document.createElement('div');row.className='list-row';row.textContent=p.name+' · '+db.tasks.filter(t=>t.project_id===p.id).length+' tareas';row.append(btn('Renombrar',()=>renameProject(p)));projects.append(row)}projects.append(btn('＋ Nuevo proyecto',newProject));let div=block('Plantillas Kanban','');for(const t of db.templates){let row=document.createElement('div');row.className='list-row';row.append(document.createTextNode(t.name+' · '+JSON.parse(t.columns_json).map(c=>c.name).join(' → ')));row.append(btn('Editar',()=>templateEditor(t)));div.append(row)}div.append(btn('＋ Plantilla',()=>templateEditor(null)));let assign=block('Asignar plantilla a proyecto','<label class="field">Proyecto<select id="assign-project">'+db.projects.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('')+'</select></label><label class="field">Plantilla<select id="assign-template">'+db.templates.map(t=>'<option value="'+t.id+'">'+esc(t.name)+'</option>').join('')+'</select></label>');assign.append(btn('Aplicar',()=>action(()=>api('/projects/'+Number($('assign-project').value)+'/template','PUT',{template_id:Number($('assign-template').value)}))));let backup=block('Copia de seguridad','');backup.append(btn('Exportar JSON',()=>window.open('/api/export','_blank')))}else if(page==='timeline'){let div=block('Línea temporal de proyectos','');for(const t of db.tasks.filter(x=>!x.parent_id)){let ss=db.sessions.filter(s=>s.task_id===t.id||db.tasks.some(c=>c.parent_id===t.id&&c.id===s.task_id));let row=document.createElement('div');row.className='list-row';row.textContent=t.title+' · '+ss.length+' sesiones · '+duration(ss.reduce((a,s)=>a+mins(s),0));row.append(btn('Ver',()=>{selectedTask=t.id;page='proyectos';tab='detalles';render();sessionHistory(t)}));div.append(row)}}else if(page==='calendario'){let div=block('Calendario histórico','');div.append($('calendar-content').cloneNode(true))}}
function templateEditor(t){
 const old=t?JSON.parse(t.columns_json):[{id:'pending',name:'Pendientes',kind:'pending',color:'#2997ed'},{id:'active',name:'Activas',kind:'active',color:'#f4c252'},{id:'done',name:'Terminadas',kind:'done',color:'#969da6'}];
 const mandatory=old.filter(c=>c.kind!=='custom');
 const inputs=mandatory.map(c=>'<div class="template-row"><label class="field">'+esc(c.kind==='pending'?'Pendientes':c.kind==='active'?'Activas':'Terminadas')+' · nombre<input name="name_'+c.kind+'" value="'+esc(c.name)+'" required></label><label class="field">Color<input type="color" name="color_'+c.kind+'" value="'+esc(c.color)+'"></label></div>').join('');
 const custom=old.filter(c=>c.kind==='custom').map(c=>c.name+'|'+c.color).join('\n');
 modal('Plantilla Kanban',field('Nombre de la plantilla','name',t?.name||'Nueva plantilla')+inputs+'<label class="field">Columnas intermedias en orden (nombre|#color, una por línea)<textarea name="extra" rows="6">'+esc(custom)+'</textarea></label><p class="muted">Pendientes, Activas y Terminadas son obligatorias. Si eliminas una columna intermedia, sus tareas vuelven a la columna anterior.</p>',async f=>{
  const base=kind=>{let previous=old.find(c=>c.kind===kind);return {...previous,name:f.get('name_'+kind).trim(),color:f.get('color_'+kind)}};
  let used=new Set();
  let extra=f.get('extra').split('\n').filter(line=>line.trim()).map((line,i)=>{
   let [name,color]=line.split('|');name=name.trim();color=(color||'#a579df').trim();
   const previous=old.find(c=>c.kind==='custom'&&c.name===name&&!used.has(c.id));
   if(previous)used.add(previous.id);
   return {id:previous?.id||'custom-'+Date.now()+'-'+i,name,color,kind:'custom'};
  });
  await api(t?'/templates/'+t.id:'/templates',t?'PUT':'POST',{name:f.get('name'),columns:[base('pending'),base('active'),...extra,base('done')]})
 })
}
function render(){let ps=$('project-select');ps.innerHTML='<option value="all">Todos los proyectos</option>'+db.projects.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('');ps.value=project;let cf=$('context-filter');cf.innerHTML='<option>Todos</option>'+db.contexts.map(c=>'<option>'+esc(c.name)+'</option>').join('');cf.value=context;if(cf.selectedIndex<0)cf.value=context='Todos';let r=running();$('active-crumb').textContent=r?name(db.tasks.find(t=>t.id===r.task_id)?.project_id)+' › '+(db.tasks.find(t=>t.id===r.task_id)?.title||'Tarea'):'Sin tarea activa';$('pause-btn').disabled=!r;$('stop-btn').disabled=!r;tick();let kanban=page==='proyectos';$('kanban-view').hidden=!kanban;$('other-view').hidden=kanban;$('page-heading').hidden=false;$('toolbar').hidden=!kanban;document.querySelectorAll('.navigation button,[data-page="ajustes"]').forEach(b=>b.classList.toggle('selected',b.dataset.page===page));if(kanban){renderBoard();renderProgress();renderCalendar();renderTimeline();if(tab==='lista'){let root=$('board');root.style.display='block';root.replaceChildren();for(const t of shown()){let row=document.createElement('div');row.className='list-row';row.textContent=t.title+' · '+t.status+' · '+duration(total(t));row.append(btn('Editar',()=>editTask(t)));root.append(row)}}else if(tab==='detalles'){let root=$('board');root.style.display='block';root.innerHTML='<div class="other-card"><h2>Detalles del proyecto</h2><p>'+db.tasks.filter(t=>project==='all'||String(t.project_id)===project).length+' tareas registradas.</p></div>';root.append(btn('◷ Historial de sesiones',()=>sessionHistory()))}else $('board').style.display='grid'}else{ $('page-title').textContent={inicio:'Inicio',entornos:'Entornos',calendario:'Calendario',timeline:'Línea temporal',kpis:'KPIs',ideas:'Bandeja de ideas',ajustes:'Ajustes'}[page]||'Impulso';other()}}
function tick(){let r=running(),secs=r?Math.max(0,Math.floor((Date.now()-new Date(r.started_at))/1000)):0;$('live-clock').textContent=[Math.floor(secs/3600),Math.floor(secs/60)%60,secs%60].map(x=>String(x).padStart(2,'0')).join(':')}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{page=b.dataset.page;render()});
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x===b));render()});
$('project-select').onchange=e=>{project=e.target.value;render()};$('context-filter').onchange=e=>{context=e.target.value;render()};$('search').oninput=render;
$('quick-add-task').onclick=()=>newTask();$('new-project').onclick=newProject;$('new-task').onclick=()=>newTask();$('new-idea').onclick=()=>note();
$('parent-task').onchange=e=>{selectedTask=Number(e.target.value);renderTimeline();renderProgress()};
$('stop-btn').onclick=$('pause-btn').onclick=()=>{let r=running();if(r){let t=db.tasks.find(x=>x.id===r.task_id);if(t)stop(t)}};
$('prev-week').onclick=()=>{weekShift--;renderCalendar()};$('next-week').onclick=()=>{weekShift++;renderCalendar()};$('calendar-mode').onchange=renderCalendar;
async function boot(){
 try{
  const status=await api('/auth/status');
  if(status.required&&!status.authenticated){
   const root=modal('Acceder a Impulso','<label class="field">Contraseña<input name="password" type="password" autocomplete="current-password" required></label>',async f=>{await api('/auth/login','POST',{password:f.get('password')});await load()});
   root.querySelector('#cancel-modal').remove();
   root.querySelector('.modal-backdrop').onclick=null;
   return;
  }
  await load();
 }catch(e){alert('Error al cargar Impulso: '+e.message)}
}
setInterval(tick,1000);boot();if('serviceWorker'in navigator)navigator.serviceWorker.register('/static/sw.js').catch(()=>{});
