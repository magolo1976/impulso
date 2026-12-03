/* Optional browser dictation and analytics enhancements; no external libraries. */
(function(){
  function escapeText(x){return String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  function setup(){
    const nav=document.querySelector('.sidebar');
    const btn=document.createElement('button');btn.className='nav';btn.textContent='▥  Estadísticas';
    btn.onclick=async()=>{
      try{
        const r=await fetch('/api/full');if(!r.ok)throw Error('No se pudieron cargar los datos');
        const data=await r.json();const pane=document.getElementById('extra-view');
        document.getElementById('dashboard').hidden=true;document.getElementById('activity-view').hidden=true;document.getElementById('notes-view').hidden=true;
        pane.hidden=false;pane.replaceChildren();
        document.getElementById('page-title').textContent='Estadísticas';
        const card=document.createElement('div');card.className='panel';card.innerHTML='<h3>Tiempo de trabajo registrado</h3>';
        function section(title,fn){
          const totals=new Map();
          for(const s of data.sessions){const key=fn(s);const min=Math.max(0,Math.round((new Date(s.ended_at||Date.now())-new Date(s.started_at))/60000));totals.set(key,(totals.get(key)||0)+min)}
          const heading=document.createElement('h4');heading.textContent=title;card.append(heading);
          const max=Math.max(1,...totals.values());
          for(const [name,value] of [...totals].sort((a,b)=>b[1]-a[1])){
            const row=document.createElement('div');row.className='analytics-row';
            row.innerHTML='<span>'+escapeText(name)+'</span><div class="analytics-track"><div style="width:'+Math.round(value/max*100)+'%"></div></div><strong>'+Math.floor(value/60)+'h '+value%60+'m</strong>';
            card.append(row)
          }
        }
        section('Por proyecto',s=>{const task=data.tasks.find(t=>t.id===s.task_id);return data.projects.find(p=>p.id===task?.project_id)?.name||'Sin proyecto'});
        section('Por contexto',s=>s.context);
        section('Por hora de inicio',s=>String(new Date(s.started_at).getHours()).padStart(2,'0')+':00');
        pane.append(card)
      }catch(e){alert(e.message)}
    };
    nav.insertBefore(btn,document.getElementById('project-list'));
    document.addEventListener('click',e=>{
      if(e.target.closest('#add-note')||e.target.closest('.actions button')){
        setTimeout(()=>{
          const form=document.getElementById('dialog-form');
          if(!form||!form.querySelector('textarea[name="body"]')||form.querySelector('.voice-toggle'))return;
          const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
          const button=document.createElement('button');button.type='button';button.className='secondary voice-toggle';button.textContent='🎙 Iniciar dictado';
          const info=document.createElement('p');info.className='muted';info.textContent=Speech?'El dictado se detiene al pulsar el botón. Revisa el texto antes de guardar.':'El navegador no admite reconocimiento de voz.';
          button.disabled=!Speech;form.insertBefore(button,form.querySelector('.dialog-actions'));form.insertBefore(info,button);
          let recognition=null,active=false;
          button.onclick=()=>{
            if(active){recognition.stop();return}
            recognition=new Speech();recognition.lang='es-ES';recognition.continuous=true;recognition.interimResults=true;
            const area=form.querySelector('textarea[name="body"]'),prefix=area.value;
            recognition.onresult=ev=>{let words='';for(let i=0;i<ev.results.length;i++)words+=ev.results[i][0].transcript+' ';area.value=prefix+' '+words.trim()};
            recognition.onstart=()=>{active=true;button.textContent='■ Detener dictado'};
            recognition.onend=()=>{active=false;button.textContent='🎙 Iniciar dictado'};
            recognition.onerror=ev=>{info.textContent='Error: '+ev.error};
            recognition.start()
          };
          const observer=new MutationObserver(()=>{if(!document.contains(form)){if(active)recognition.stop();observer.disconnect()}});
          observer.observe(document.body,{childList:true})
        },0)
      }
    },true)
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup);else setup()
})();
