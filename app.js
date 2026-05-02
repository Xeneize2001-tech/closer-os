// ── CONSTANTS ──
const ESTADOS={no_show:'No show',asistio_no_calif:'No calificado',calificado:'Calificado',objecion:'Objeción',cerrado:'Cerrado'};
const ETAPAS={lead:'Lead frío',agendado:'Agendado',llamada:'Llamada hecha',seguimiento:'Seguimiento',cerrado:'Cerrado'};
const BADGE={no_show:'bg-red',asistio_no_calif:'bg-muted',calificado:'bg-lav',objecion:'bg-yellow',cerrado:'bg-green'};
const OBJ_LBL={precio:'Precio',tiempo:'Tiempo',pareja:'Consultarlo',confianza:'Confianza',urgencia:'Sin urgencia',noencaja:'No encaja'};

// ── STATE ──
let DB=JSON.parse(localStorage.getItem('closeros_v4')||'{"calls":[],"followups":[],"battlecard":[]}');
let curFilter='todos', curFuTab='pend', curWkTab='semana', selObj='', chatCall=null;

// ── UTILS ──
function save(){localStorage.setItem('closeros_v4',JSON.stringify(DB));updBadge();}
function toast(m,d=2500){const t=document.getElementById('toast');t.textContent=m;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),d);}
function updBadge(){const u=DB.followups.filter(f=>!f.done&&daysUntil(f.fecha)<=0).length;const b=document.getElementById('badge-fu');b.textContent=u;b.style.display=u?'inline-flex':'none';}
function today(){return new Date().toISOString().split('T')[0];}
function daysUntil(d){const n=new Date();n.setHours(0,0,0,0);const t=new Date(d);t.setHours(0,0,0,0);return Math.round((t-n)/86400000);}
function fmtD(d){if(!d)return'';return new Date(d).toLocaleDateString('es-AR',{day:'2-digit',month:'short',year:'numeric'});}
function fmtDS(d){if(!d)return'';return new Date(d).toLocaleDateString('es-AR',{day:'2-digit',month:'short'});}
function pct(n,d){return d?Math.round(n/d*100)+'%':'—';}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2);}
function esc(s){return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}

// ── NAV ──
function showPage(p){
  document.querySelectorAll('.page').forEach(e=>e.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(e=>e.classList.remove('active'));
  document.getElementById('page-'+p).classList.add('active');
  const nm={dashboard:0,nueva:1,llamadas:2,pipeline:3,seguimientos:4,battlecard:5,weekly:6};
  document.querySelectorAll('.nav-item')[nm[p]]?.classList.add('active');
  if(p==='dashboard')renderDash();
  if(p==='llamadas')renderCalls();
  if(p==='pipeline')renderPipe();
  if(p==='seguimientos')renderFu();
  if(p==='weekly')renderWeekly();
}

// ── FORM HELPERS ──
function updCC(el){
  const len=el.value.length,words=el.value.trim()?el.value.trim().split(/\s+/).length:0;
  document.getElementById('char-cnt').textContent=`${len.toLocaleString()} chars · ~${Math.round(words/130)} min`;
}
function togObj(el,v){
  document.querySelectorAll('.obj-tag').forEach(t=>t.classList.remove('sel'));
  if(selObj===v){selObj='';}else{el.classList.add('sel');selObj=v;}
}

// ── API KEY ──
function getAPIKey(){
  let k=localStorage.getItem('closeros_apikey')||'';
  if(!k){
    k=prompt('Ingresá tu Anthropic API key:\n(empieza con sk-ant-...)\n\nObtenerla en: console.anthropic.com → API Keys');
    if(!k)return null;
    k=k.trim();
    if(!k.startsWith('sk-')){alert('API key inválida. Debe empezar con sk-ant-');return null;}
    localStorage.setItem('closeros_apikey',k);
    toast('✓ API key guardada');
  }
  return k;
}
function configurarAPIKey(){
  const cur=localStorage.getItem('closeros_apikey')||'';
  const k=prompt(`API key actual: ${cur?cur.slice(0,16)+'...':'no configurada'}\n\nIngresá la nueva (o dejá vacío para borrar):`);
  if(k===null)return;
  if(k.trim()===''){localStorage.removeItem('closeros_apikey');toast('API key eliminada');return;}
  if(k.trim().startsWith('sk-')){localStorage.setItem('closeros_apikey',k.trim());toast('✓ API key guardada');}
  else alert('Formato inválido. Debe empezar con sk-ant-');
}

// ── CLAUDE API ──
async function claudeAPI(prompt, maxT=1200){
  const key=getAPIKey();
  if(!key) throw new Error('API key no configurada');
  const r=await fetch('https://api.anthropic.com/v1/messages',{
    method:'POST',
    headers:{
      'Content-Type':'application/json',
      'x-api-key':key,
      'anthropic-version':'2023-06-01',
      'anthropic-dangerous-direct-browser-access':'true'
    },
    body:JSON.stringify({
      model:'claude-sonnet-4-20250514',
      max_tokens:maxT,
      messages:[{role:'user',content:prompt}]
    })
  });
  if(!r.ok){
    const e=await r.json().catch(()=>({}));
    throw new Error(e.error?.message||'HTTP '+r.status);
  }
  const d=await r.json();
  if(d.error) throw new Error(d.error.message);
  return d.content.map(i=>i.text||'').join('');
}

async function claudeChat(systemPrompt, messages, maxT=400){
  const key=getAPIKey();
  if(!key) throw new Error('API key no configurada');
  const r=await fetch('https://api.anthropic.com/v1/messages',{
    method:'POST',
    headers:{
      'Content-Type':'application/json',
      'x-api-key':key,
      'anthropic-version':'2023-06-01',
      'anthropic-dangerous-direct-browser-access':'true'
    },
    body:JSON.stringify({
      model:'claude-sonnet-4-20250514',
      max_tokens:maxT,
      system:systemPrompt,
      messages
    })
  });
  if(!r.ok){
    const e=await r.json().catch(()=>({}));
    throw new Error(e.error?.message||'HTTP '+r.status);
  }
  const d=await r.json();
  if(d.error) throw new Error(d.error.message);
  return d.content.map(i=>i.text||'').join('');
}

// ── DASHBOARD ──
function renderDash(){
  const d=new Date();
  document.getElementById('dash-date').textContent=d.toLocaleDateString('es-AR',{weekday:'long',day:'numeric',month:'long'});
  const C=DB.calls, tot=C.length;
  const asist=C.filter(c=>c.estado!=='no_show').length;
  const calif=C.filter(c=>['calificado','objecion','cerrado'].includes(c.estado)).length;
  const cerr=C.filter(c=>c.estado==='cerrado').length;

  document.getElementById('m-cierre').textContent=pct(cerr,tot);
  document.getElementById('m-cierre-s').textContent=`${cerr} cerrados de ${tot}`;
  document.getElementById('m-asist').textContent=pct(asist,tot);
  document.getElementById('m-asist-s').textContent=`${asist} asistieron de ${tot}`;
  document.getElementById('m-calif').textContent=pct(calif,asist);
  document.getElementById('m-calif-s').textContent=`${calif} calificados de ${asist}`;
  const urg=DB.followups.filter(f=>!f.done&&daysUntil(f.fecha)<=0).length;
  document.getElementById('m-fu-hoy').textContent=urg;

  // Pipeline bars
  const stages=['lead','agendado','llamada','seguimiento','cerrado'];
  const cnt={};stages.forEach(s=>cnt[s]=C.filter(c=>c.etapa===s).length);
  const mx=Math.max(...Object.values(cnt),1);
  document.getElementById('dash-pipe').innerHTML=stages.map(s=>`
    <div style="margin-bottom:9px">
      <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text2);margin-bottom:3px">
        <span>${ETAPAS[s]}</span><span style="font-family:'DM Mono',monospace;color:var(--text3)">${cnt[s]}</span>
      </div>
      <div class="prog"><div class="prog-fill pf-wine" style="width:${Math.round(cnt[s]/mx*100)}%"></div></div>
    </div>`).join('');

  // Recientes
  const rec=[...C].reverse().slice(0,5);
  document.getElementById('dash-rec').innerHTML=rec.length?rec.map(c=>`
    <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid var(--border)">
      <div>
        <div style="font-size:12px;font-weight:500;color:var(--text)">${esc(c.nombre)}</div>
        <div style="font-size:10px;color:var(--text3)">${fmtDS(c.fecha)}</div>
      </div>
      <span class="badge ${BADGE[c.estado]||'bg-muted'}">${ESTADOS[c.estado]||c.estado}</span>
    </div>`).join(''):'<div class="empty" style="padding:16px">Sin llamadas aún</div>';

  // Urgentes
  const urgL=DB.followups.filter(f=>!f.done&&daysUntil(f.fecha)<=1).sort((a,b)=>new Date(a.fecha)-new Date(b.fecha));
  document.getElementById('dash-urg').innerHTML=urgL.length?urgL.map(fu=>`
    <div class="fi ${daysUntil(fu.fecha)<0?'urgent':'today'}" style="margin-bottom:8px">
      <div class="fi-head">
        <div><div class="fi-name">${esc(fu.prospecto)}</div><div class="fi-when">${fu.canal} · ${fmtDS(fu.fecha)}</div></div>
        <span class="badge ${daysUntil(fu.fecha)<0?'bg-red':'bg-yellow'}">${daysUntil(fu.fecha)<0?'Vencido':'Hoy'}</span>
      </div>
      <div class="fi-msg">${esc(fu.mensaje)}</div>
      <div style="display:flex;gap:7px">
        <button class="btn btn-sm btn-green" onclick="markDone('${fu.id}');renderDash()">✓ Hecho</button>
        <button class="btn btn-sm btn-ghost" onclick="copyMsg('${fu.id}')">Copiar</button>
      </div>
    </div>`).join(''):'<div class="empty" style="padding:16px">✓ Todo al día</div>';

  // Objeciones
  const obc={};C.filter(c=>c.objecion).forEach(c=>obc[c.objecion]=(obc[c.objecion]||0)+1);
  const obt=Object.values(obc).reduce((a,b)=>a+b,0)||1;
  document.getElementById('dash-obj').innerHTML=Object.keys(obc).length
    ?Object.entries(obc).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`
      <div style="margin-bottom:9px">
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text2);margin-bottom:3px">
          <span>${OBJ_LBL[k]||k}</span>
          <span style="font-family:'DM Mono',monospace;color:var(--text3)">${v} (${Math.round(v/obt*100)}%)</span>
        </div>
        <div class="prog"><div class="prog-fill pf-red" style="width:${Math.round(v/obt*100)}%"></div></div>
      </div>`).join('')
    :'<div style="font-size:11px;color:var(--text3);padding:8px">Sin objeciones registradas</div>';
}

// ── GUARDAR LLAMADA ──
function guardar(){
  const nom=document.getElementById('f-nombre').value.trim();
  if(!nom){toast('⚠ Nombre requerido');return;}
  const call={
    id:uid(),
    nombre:nom,
    fecha:document.getElementById('f-fecha').value||new Date().toISOString(),
    estado:document.getElementById('f-estado').value,
    etapa:document.getElementById('f-etapa').value,
    monto:parseFloat(document.getElementById('f-monto').value)||0,
    link:document.getElementById('f-link').value.trim(),
    notas:document.getElementById('f-notas').value.trim(),
    objecion:selObj,
    score:document.getElementById('f-score').value,
    transcript:document.getElementById('f-trans').value.trim(),
    feedback:'',
    chatHistory:[]
  };
  DB.calls.push(call);
  if(call.estado&&call.estado!=='cerrado') autoFu(call);
  save();
  // reset form
  ['f-nombre','f-monto','f-link','f-notas','f-trans'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('f-estado').value='';
  document.getElementById('f-etapa').value='llamada';
  document.getElementById('f-score').value=5;
  document.getElementById('f-score-v').textContent='5';
  document.getElementById('ai-out').innerHTML='';
  document.getElementById('char-cnt').textContent='0 chars · ~0 min';
  document.querySelectorAll('.obj-tag').forEach(t=>t.classList.remove('sel'));
  selObj='';
  toast('✓ Llamada guardada');
  showPage('llamadas');
}

function autoFu(call){
  const msgs={
    no_show:`Hola ${call.nombre}! Te escribo porque teníamos una reunión agendada y no pudimos conectarnos. ¿Se te complicó algo? Me gustaría reagendar cuando tengas un momento.`,
    asistio_no_calif:`Hola ${call.nombre}! Fue un gusto hablar con vos. Quedamos en retomar si algo cambia en tu situación. ¿Cómo estás?`,
    calificado:`Hola ${call.nombre}! Qué buena charla tuvimos. Te mando el material que conversamos. ¿Tenés alguna pregunta antes de que sigamos?`,
    objecion:`Hola ${call.nombre}! Entiendo perfectamente lo que conversamos. Quería compartirte algo que creo que puede aclarar esas dudas. ¿Tenés 10 minutos?`
  };
  if(!msgs[call.estado]) return;
  DB.followups.push({
    id:uid(),
    prospecto:call.nombre,
    callId:call.id,
    fecha:new Date(Date.now()+86400000).toISOString().split('T')[0],
    canal:'WhatsApp',
    mensaje:msgs[call.estado],
    done:false
  });
}

// ── ANALIZAR IA ──
async function analizarIA(){
  const notas=document.getElementById('f-notas').value.trim();
  const trans=document.getElementById('f-trans').value.trim();
  const estado=document.getElementById('f-estado').value;
  const score=document.getElementById('f-score').value;
  const nombre=document.getElementById('f-nombre').value.trim()||'el prospecto';
  if(!notas&&!trans){toast('⚠ Agregá notas o transcripción');return;}

  const out=document.getElementById('ai-out');
  out.innerHTML=`<div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div><span>Analizando${trans.length>1000?' transcripción en bloques':''}...</span></div>`;

  try{
    let ctx='';
    if(trans&&trans.length>3000){
      const SZ=5500, chunks=[];
      for(let i=0;i<trans.length;i+=SZ) chunks.push(trans.slice(i,i+SZ));
      const sums=[];
      for(let i=0;i<chunks.length;i++){
        out.querySelector('span').textContent=`Procesando bloque ${i+1} de ${chunks.length}...`;
        const s=await claudeAPI(`Analiza el bloque ${i+1}/${chunks.length} de esta llamada de ventas high ticket. Resumí en puntos clave: objeciones expresadas, nivel de interés, momentos de fricción, señales de compra, emociones detectadas. Muy conciso.\n\n${chunks[i]}`,600);
        sums.push(s);
      }
      ctx=sums.join('\n---\n');
    } else {
      ctx=trans||notas;
    }

    const prompt=`Sos un coach de ventas elite especializado en high ticket (cursos, consultoría, servicios $1000+).

DATOS DE LA LLAMADA:
- Prospecto: ${nombre}
- Estado declarado: ${ESTADOS[estado]||estado||'No especificado'}
- Autoevaluación del closer: ${score}/10
- Notas: ${notas||'Sin notas'}
${ctx!==notas?`- Análisis de transcripción:\n${ctx}`:''}

Respondé con este formato EXACTO, sin texto adicional:

PUNTUACION: [1-10]
RESUMEN: [qué pasó en 1 oración directa]
FORTALEZA: [qué hizo bien el closer — específico]
ERROR_CRITICO: [el error más importante — sin suavizar]
OBJECION_RAIZ: [la objeción real aunque no la hayan dicho explícitamente]
PROB_CIERRE: [% si hace buen seguimiento]
PROX_PASO: [acción concreta y específica en las próximas 24hs]
MENSAJE_WA: [mensaje completo listo para WhatsApp — personalizado]
SCRIPT_OBJECION: [2-3 líneas exactas para manejar la objeción principal]`;

    const txt=await claudeAPI(prompt, 1200);
    renderAIResult(txt, out);

    // Guardar feedback en la llamada correspondiente
    const lc=[...DB.calls].reverse().find(c=>
      c.nombre.toLowerCase().includes(nombre.toLowerCase()) ||
      nombre.toLowerCase().includes(c.nombre.toLowerCase())
    );
    if(lc){ lc.feedback=txt; save(); }

  } catch(e){
    out.innerHTML=`<div class="ai-loading" style="background:var(--red-soft);color:var(--red)">⚠ ${esc(e.message)}</div>`;
  }
}

function getField(txt, key){
  const lines=txt.split('\n');
  const line=lines.find(l=>l.startsWith(key+':'));
  return line ? line.replace(key+':','').trim() : null;
}

function renderAIResult(txt, container){
  const sc=getField(txt,'PUNTUACION');
  const res=getField(txt,'RESUMEN');
  const fort=getField(txt,'FORTALEZA');
  const err=getField(txt,'ERROR_CRITICO');
  const obj=getField(txt,'OBJECION_RAIZ');
  const prob=getField(txt,'PROB_CIERRE');
  const prox=getField(txt,'PROX_PASO');
  const msg=getField(txt,'MENSAJE_WA');
  const scr=getField(txt,'SCRIPT_OBJECION');
  const n=parseInt(sc)||5;
  const col=n>=8?'var(--green)':n>=5?'var(--gold)':'var(--red)';
  const msgSafe=msg?esc(msg):'';

  container.innerHTML=`<div class="ai-result">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:16px">
      <div>
        <div class="ai-score-big" style="color:${col}">${esc(sc)||'—'}<span style="font-size:16px;color:var(--text3)">/10</span></div>
        <div style="font-size:10px;color:var(--text3);margin-top:2px">Puntaje IA de la llamada</div>
      </div>
      ${prob?`<div style="text-align:right">
        <div style="font-family:'DM Mono',monospace;font-size:24px;font-weight:500;color:var(--rose)">${esc(prob)}</div>
        <div style="font-size:10px;color:var(--text3)">prob. de cierre</div>
      </div>`:''}
    </div>
    ${res?`<div style="font-size:12px;color:var(--text2);background:var(--surface2);border-radius:8px;padding:10px 14px;margin-bottom:12px;line-height:1.6">${esc(res)}</div>`:''}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px">
      ${fort?`<div><div class="ai-sec" style="color:var(--mint)">✓ Fortaleza</div><div class="ai-body">${esc(fort)}</div></div>`:''}
      ${err?`<div><div class="ai-sec" style="color:var(--red)">⚠ Error crítico</div><div class="ai-body">${esc(err)}</div></div>`:''}
    </div>
    ${obj?`<div class="ai-sec">Objeción raíz</div><div class="ai-body" style="margin-bottom:10px">${esc(obj)}</div>`:''}
    ${prox?`<div class="ai-sec">Próximo paso (24hs)</div><div class="ai-body" style="font-weight:500;color:var(--text);margin-bottom:10px">${esc(prox)}</div>`:''}
    ${msg?`<div>
      <div class="ai-sec" style="color:var(--mint)">Mensaje WhatsApp listo</div>
      <div class="ai-msg-box" id="ai-msg-content">${msgSafe}</div>
      <button class="btn btn-sm btn-green" style="margin-top:7px"
        onclick="navigator.clipboard.writeText(document.getElementById('ai-msg-content').textContent).then(()=>toast('✓ Copiado'))">
        Copiar mensaje
      </button>
    </div>`:''}
    ${scr?`<div style="margin-top:12px">
      <div class="ai-sec">Script para la objeción</div>
      <div style="font-size:12px;color:var(--text2);background:var(--surface2);border-radius:8px;padding:12px;border-left:2px solid var(--gold);line-height:1.7">${esc(scr)}</div>
    </div>`:''}
  </div>`;
}

// ── CALLS LIST ──
function setF(f,el){
  curFilter=f;
  document.querySelectorAll('.fc').forEach(c=>c.classList.remove('active'));
  el.classList.add('active');
  renderCalls();
}

function renderCalls(){
  let C=curFilter==='todos'?DB.calls:DB.calls.filter(c=>c.estado===curFilter);
  C=[...C].reverse();
  document.getElementById('calls-cnt').textContent=`${DB.calls.length} registradas`;

  document.getElementById('calls-list').innerHTML=C.length ? C.map(c=>`
    <div class="ci">
      <div class="ci-top">
        <div>
          <div class="ci-name">${esc(c.nombre)}</div>
          <div class="ci-meta">
            ${fmtD(c.fecha)}
            ${c.link?` · <a href="${esc(c.link)}" target="_blank" style="color:var(--rose);text-decoration:none">Ver grabación ↗</a>`:''}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:7px">
          <span class="score-pip">★ ${c.score}/10</span>
          <span class="badge ${BADGE[c.estado]||'bg-muted'}">${ESTADOS[c.estado]||'—'}</span>
        </div>
      </div>
      ${c.objecion?`<div style="margin-bottom:7px"><span class="badge bg-red">Obj: ${OBJ_LBL[c.objecion]||c.objecion}</span></div>`:''}
      ${c.notas?`<div class="ci-notes">${esc(c.notas)}</div>`:''}
      ${c.feedback?`<div class="ci-feedback">${formatFeedbackShort(c.feedback)}</div>`:''}
      <div class="ci-actions">
        <button class="btn btn-sm btn-primary" onclick="abrirChat('${c.id}')">Chat IA ↗</button>
        <button class="btn btn-sm" onclick="agendarDesde('${c.id}','${esc(c.nombre)}','${c.estado}')">+ Seguimiento</button>
        <button class="btn btn-sm" onclick="abrirPredictor('${c.id}')">Predictor ↗</button>
        <button class="btn btn-sm btn-danger" onclick="delCall('${c.id}')">Eliminar</button>
      </div>
    </div>`).join('')
    : `<div class="empty"><div class="empty-icon">◎</div>${curFilter==='todos'?'Sin llamadas aún':'Sin llamadas con ese filtro'}</div>`;
}

function formatFeedbackShort(txt){
  const sc=getField(txt,'PUNTUACION');
  const err=getField(txt,'ERROR_CRITICO');
  const prox=getField(txt,'PROX_PASO');
  if(!sc&&!err) return esc(txt.substring(0,200))+'...';
  return `<strong style="color:var(--rose)">IA ${esc(sc)}/10</strong>`
    +(err?` · ${esc(err.substring(0,80))}...`:'')
    +(prox?`<br><strong style="color:var(--text)">Próximo:</strong> ${esc(prox.substring(0,100))}...`:'');
}

function delCall(id){
  if(!confirm('¿Eliminar esta llamada?')) return;
  DB.calls=DB.calls.filter(c=>c.id!==id);
  save(); renderCalls();
}

// ── PIPELINE ──
function renderPipe(){
  const C=DB.calls;
  const activos=C.filter(c=>c.etapa!=='cerrado').length;
  const valor=C.reduce((a,c)=>a+(c.monto||0),0);
  const mc=C.filter(c=>c.monto>0);
  const prom=mc.length?Math.round(valor/mc.length):0;
  document.getElementById('pipe-stats').innerHTML=[
    ['Activos',activos],
    ['Pipeline','$'+valor.toLocaleString()],
    ['Ticket prom.',prom?'$'+prom.toLocaleString():'—'],
    ['Cerrados',C.filter(c=>c.estado==='cerrado').length]
  ].map(([l,n])=>`<div class="sp"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('');

  const stages=['lead','agendado','llamada','seguimiento','cerrado'];
  document.getElementById('pipe-board').innerHTML=stages.map(s=>{
    const deals=C.filter(c=>c.etapa===s);
    return`<div class="pc">
      <div class="pc-head">
        <span class="pc-name">${ETAPAS[s]}</span>
        <span class="pc-count">${deals.length}</span>
      </div>
      ${deals.map(c=>`<div class="deal">
        <div class="deal-name">${esc(c.nombre)}</div>
        <div style="margin-top:3px">
          <span class="badge ${BADGE[c.estado]||'bg-muted'}" style="font-size:9px">${ESTADOS[c.estado]||'—'}</span>
        </div>
        ${c.monto?`<div class="deal-amt">$${c.monto.toLocaleString()}</div>`:''}
        <div class="deal-sub">${fmtDS(c.fecha)}</div>
      </div>`).join('') || '<div style="font-size:10px;color:var(--text3);text-align:center;padding:12px">Vacío</div>'}
    </div>`;
  }).join('');
}

// ── FOLLOW-UPS ──
function setFuTab(t,el){
  curFuTab=t;
  document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
  el.classList.add('active');
  renderFu();
}

function renderFu(){
  const pend=[...DB.followups].filter(f=>!f.done).sort((a,b)=>new Date(a.fecha)-new Date(b.fecha));
  const done=DB.followups.filter(f=>f.done).reverse();
  if(curFuTab==='pend'){
    document.getElementById('fu-list').innerHTML=pend.length ? pend.map(fu=>{
      const d=daysUntil(fu.fecha);
      const cls=d<0?'urgent':d===0?'today':'';
      const lbl=d<0?`Vencido ${Math.abs(d)}d`:d===0?'Hoy':d===1?'Mañana':`En ${d}d`;
      const bc=d<0?'bg-red':d===0?'bg-yellow':'bg-lav';
      return`<div class="fi ${cls}">
        <div class="fi-head">
          <div>
            <div class="fi-name">${esc(fu.prospecto)}</div>
            <div class="fi-when">${fu.canal} · ${fmtDS(fu.fecha)}</div>
          </div>
          <span class="badge ${bc}">${lbl}</span>
        </div>
        <div class="fi-msg-lbl">Mensaje sugerido</div>
        <div class="fi-msg">${esc(fu.mensaje)}</div>
        <div style="display:flex;gap:7px">
          <button class="btn btn-sm btn-green" onclick="markDone('${fu.id}')">✓ Hecho</button>
          <button class="btn btn-sm" onclick="copyMsg('${fu.id}')">Copiar</button>
          <button class="btn btn-sm btn-danger" onclick="delFu('${fu.id}')">Eliminar</button>
        </div>
      </div>`;
    }).join('') : `<div class="empty"><div class="empty-icon">✓</div>Sin pendientes — todo al día!</div>`;
  } else {
    document.getElementById('fu-list').innerHTML=done.length ? done.map(fu=>`
      <div style="padding:9px 14px;border-radius:var(--r);background:var(--surface2);margin-bottom:7px;display:flex;justify-content:space-between;align-items:center;opacity:0.55">
        <div>
          <div style="font-size:12px;font-weight:500;color:var(--text)">${esc(fu.prospecto)}</div>
          <div style="font-size:10px;color:var(--text3)">${fu.canal} · ${fmtDS(fu.fecha)}</div>
        </div>
        <span style="color:var(--green);font-size:13px">✓</span>
      </div>`).join('') : `<div class="empty"><div class="empty-icon">◷</div>Sin completados</div>`;
  }
}

function markDone(id){
  const f=DB.followups.find(f=>f.id===id);
  if(f){f.done=true;save();toast('✓ Marcado como hecho');renderFu();renderDash();}
}
function copyMsg(id){
  const f=DB.followups.find(f=>f.id===id);
  if(f) navigator.clipboard.writeText(f.mensaje).then(()=>toast('✓ Mensaje copiado'));
}
function delFu(id){
  DB.followups=DB.followups.filter(f=>f.id!==id);
  save(); renderFu();
}

function agendarDesde(callId, nom, est){
  const dias={cerrado:7,objecion:2,calificado:3}[est]||3;
  const msgs={
    no_show:`Hola ${nom}! ¿Podemos reagendar nuestra charla? Creo que puede ser muy valioso para vos.`,
    asistio_no_calif:`Hola ${nom}! ¿Hubo algún cambio en tu situación desde que hablamos?`,
    calificado:`Hola ${nom}! ¿Tuviste chance de revisar la propuesta? ¿Alguna duda que pueda resolver?`,
    objecion:`Hola ${nom}! Tengo algo que creo que puede aclarar lo que conversamos. ¿Tenés 10 minutos?`,
    cerrado:`Hola ${nom}! ¿Cómo va todo? ¿Hay algo en lo que te pueda apoyar?`
  };
  DB.followups.push({
    id:uid(), prospecto:nom, callId,
    fecha:new Date(Date.now()+dias*86400000).toISOString().split('T')[0],
    canal:'WhatsApp',
    mensaje:msgs[est]||`Hola ${nom}! Te escribo para dar seguimiento.`,
    done:false
  });
  save(); toast('✓ Seguimiento agendado'); showPage('seguimientos');
}

async function genPlanIA(){
  const pend=DB.calls.filter(c=>['objecion','calificado'].includes(c.estado));
  if(!pend.length){toast('No hay prospectos en objeción o calificados');return;}
  const el=document.getElementById('fu-list');
  el.innerHTML=`<div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div><span>Generando plan de seguimiento...</span></div>`;
  try{
    const lista=pend.map(c=>`- ${c.nombre}: ${ESTADOS[c.estado]}, objeción: ${c.objecion?OBJ_LBL[c.objecion]:'no registrada'}, notas: ${c.notas||'sin notas'}`).join('\n');
    const txt=await claudeAPI(`Experto en ventas high ticket. Plan de seguimiento para estos prospectos. Respondé SOLO con JSON array válido sin markdown:\n[{"prospecto":"nombre","dias":número,"canal":"WhatsApp o Email","mensaje":"mensaje completo personalizado"}]\n\nProspectos:\n${lista}`,1000);
    const clean=txt.replace(/```json|```/g,'').trim();
    const plan=JSON.parse(clean);
    let n=0;
    plan.forEach(p=>{
      if(!DB.followups.find(f=>f.prospecto===p.prospecto&&!f.done)){
        DB.followups.push({id:uid(),prospecto:p.prospecto,fecha:new Date(Date.now()+p.dias*86400000).toISOString().split('T')[0],canal:p.canal,mensaje:p.mensaje,done:false});
        n++;
      }
    });
    save(); toast(`✓ ${n} seguimientos generados`); renderFu();
  }catch(e){
    el.innerHTML=`<div class="ai-loading" style="background:var(--red-soft);color:var(--red)">⚠ ${esc(e.message)}</div>`;
  }
}

// ── CHAT POR LLAMADA ──
function abrirChat(cid){
  const call=DB.calls.find(c=>c.id===cid);
  if(!call) return;
  chatCall=call;
  document.getElementById('chat-title').textContent=`Copilot — ${call.nombre}`;
  document.getElementById('chat-sub').textContent=`${ESTADOS[call.estado]||call.estado||'Sin estado'} · Score ${call.score}/10`;
  const msgs=document.getElementById('chat-msgs');
  const hist=call.chatHistory||[];
  msgs.innerHTML=hist.length
    ? hist.map(m=>`<div class="msg ${m.role}"><div class="msg-bubble">${m.role==='user'?esc(m.content):m.content}</div><div class="msg-time">${m.time||''}</div></div>`).join('')
    : `<div class="msg ai"><div class="msg-bubble">
        Hola! Soy tu copilot para <strong>${esc(call.nombre)}</strong>.<br><br>
        Tengo el contexto completo de esta llamada. Podés preguntarme:<br>
        · ¿Cuál es el mejor seguimiento para este prospecto?<br>
        · ¿Cómo manejo la objeción de ${call.objecion?OBJ_LBL[call.objecion]:'precio/tiempo'}?<br>
        · Dame un script para la próxima llamada.<br>
        · ¿Cuándo y cómo intentar cerrar?
      </div></div>`;
  document.getElementById('chat-modal').style.display='flex';
  msgs.scrollTop=msgs.scrollHeight;
}
function cerrarChat(){
  document.getElementById('chat-modal').style.display='none';
}

async function sendChat(){
  const inp=document.getElementById('chat-inp');
  const txt=inp.value.trim();
  if(!txt||!chatCall) return;
  inp.value='';
  const call=chatCall;
  if(!call.chatHistory) call.chatHistory=[];
  const now=new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});
  call.chatHistory.push({role:'user',content:txt,time:now});
  const msgs=document.getElementById('chat-msgs');
  msgs.innerHTML+=`<div class="msg user"><div class="msg-bubble">${esc(txt)}</div><div class="msg-time">${now}</div></div>`;
  msgs.innerHTML+=`<div class="msg ai" id="typing-ind"><div class="msg-bubble"><div class="typing"><div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div></div></div></div>`;
  msgs.scrollTop=msgs.scrollHeight;
  try{
    const systemPrompt=`Sos el copilot personal de un closer de ventas high ticket. Respondé directo, específico, máx 150 palabras. Si das un script, que sea palabra por palabra.

PROSPECTO: ${call.nombre}
ESTADO: ${ESTADOS[call.estado]||call.estado||'—'}
SCORE: ${call.score}/10
OBJECIÓN: ${call.objecion?OBJ_LBL[call.objecion]:'no registrada'}
NOTAS: ${call.notas||'sin notas'}
${call.feedback?`ANÁLISIS PREVIO: ${call.feedback.substring(0,300)}`:''}
${call.transcript?`TRANSCRIPCIÓN (extracto): ${call.transcript.substring(0,600)}...`:''}`;

    const history=call.chatHistory.slice(-8).map(m=>({
      role:m.role==='user'?'user':'assistant',
      content:m.content
    }));
    const resp=await claudeChat(systemPrompt, history);
    call.chatHistory.push({role:'assistant',content:resp,time:now});
    save();
    document.getElementById('typing-ind')?.remove();
    msgs.innerHTML+=`<div class="msg ai"><div class="msg-bubble">${resp.replace(/\n/g,'<br>')}</div><div class="msg-time">${now}</div></div>`;
    msgs.scrollTop=msgs.scrollHeight;
  }catch(e){
    document.getElementById('typing-ind')?.remove();
    msgs.innerHTML+=`<div class="msg ai"><div class="msg-bubble" style="color:var(--red)">⚠ ${esc(e.message)}</div></div>`;
    msgs.scrollTop=msgs.scrollHeight;
  }
}

// ── PREDICTOR ──
function abrirPredictor(cid){
  const call=DB.calls.find(c=>c.id===cid);
  if(!call) return;
  document.getElementById('pred-sub').textContent=call.nombre;
  document.getElementById('pred-pct').textContent='...';
  document.getElementById('pred-pct').style.color='var(--rose)';
  document.getElementById('pred-lbl').textContent='Calculando probabilidad de cierre...';
  document.getElementById('pred-body').innerHTML=`<div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div><span>Analizando señales de compra...</span></div>`;
  document.getElementById('pred-modal').style.display='flex';
  runPredictor(call);
}
function cerrarPredictor(){
  document.getElementById('pred-modal').style.display='none';
}

async function runPredictor(call){
  try{
    const txt=await claudeAPI(`Experto en análisis de ciclos de venta high ticket. Probabilidad de cierre de este prospecto.

DATOS:
- Nombre: ${call.nombre}
- Estado: ${ESTADOS[call.estado]||call.estado}
- Score llamada: ${call.score}/10
- Monto: $${call.monto||0}
- Objeción: ${call.objecion?OBJ_LBL[call.objecion]:'ninguna'}
- Notas: ${call.notas||'sin notas'}
- Seguimientos hechos: ${DB.followups.filter(f=>f.callId===call.id&&f.done).length}
- Días desde llamada: ${Math.abs(daysUntil(call.fecha))}

Formato EXACTO:
PROB: [0-100]%
MOMENTO_OPTIMO: [día y hora específica para contactar]
SEÑAL_COMPRA: [señal más fuerte detectada]
SEÑAL_RIESGO: [señal de riesgo principal]
ACCION_AHORA: [acción concreta para aumentar probabilidad]
TIPO_CIERRE: [técnica de cierre recomendada para este perfil]`,800);

    const prob=getField(txt,'PROB');
    const mom=getField(txt,'MOMENTO_OPTIMO');
    const sc=getField(txt,'SEÑAL_COMPRA');
    const ri=getField(txt,'SEÑAL_RIESGO');
    const acc=getField(txt,'ACCION_AHORA');
    const tipo=getField(txt,'TIPO_CIERRE');
    const pn=parseInt(prob)||50;
    const col=pn>=70?'var(--green)':pn>=40?'var(--gold)':'var(--red)';

    document.getElementById('pred-pct').textContent=prob||'—';
    document.getElementById('pred-pct').style.color=col;
    document.getElementById('pred-lbl').textContent='Probabilidad de cierre';
    document.getElementById('pred-body').innerHTML=`
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px">
        ${sc?`<div><div class="ai-sec" style="color:var(--mint)">Señal de compra</div><div class="ai-body">${esc(sc)}</div></div>`:''}
        ${ri?`<div><div class="ai-sec" style="color:var(--red)">Señal de riesgo</div><div class="ai-body">${esc(ri)}</div></div>`:''}
      </div>
      ${mom?`<div style="margin-top:12px"><div class="ai-sec" style="color:var(--gold)">Momento óptimo para contactar</div><div class="ai-body" style="font-weight:500;color:var(--text)">${esc(mom)}</div></div>`:''}
      ${acc?`<div style="margin-top:10px"><div class="ai-sec">Acción para subir probabilidad</div><div class="ai-body">${esc(acc)}</div></div>`:''}
      ${tipo?`<div style="margin-top:10px"><div class="ai-sec">Técnica de cierre recomendada</div><div style="font-size:12px;color:var(--text2);background:var(--surface2);border-radius:8px;padding:10px;border-left:2px solid var(--wine3);line-height:1.6">${esc(tipo)}</div></div>`:''}`;
  }catch(e){
    document.getElementById('pred-body').innerHTML=`<div style="color:var(--red);font-size:12px;padding:8px">⚠ ${esc(e.message)}</div>`;
  }
}

// ── BATTLECARD ──
async function genBattlecard(){
  const C=DB.calls;
  const el=document.getElementById('bc-content');
  el.innerHTML=`<div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div><span>Generando scripts de objeciones...</span></div>`;
  const objs=Object.keys(OBJ_LBL);
  const notas=C.filter(c=>c.notas).map(c=>c.notas).join('\n').substring(0,600);
  try{
    const txt=await claudeAPI(`Coach de ventas elite en high ticket. Battlecard de objeciones.

Contexto del closer (de sus notas): ${notas||'ventas high ticket, cursos o consultoría'}
Objeciones a cubrir: ${objs.map(k=>OBJ_LBL[k]).join(', ')}

Para cada objeción: script de 3 pasos VALIDAR → REENCUADRAR → CERRAR.
Separá cada objeción con "---".
Formato:
OBJECION: [nombre]
SCRIPT: [script completo, 4-6 líneas concretas]
FRASE_CLAVE: [la frase más poderosa]`,1600);

    const parts=txt.split('---').filter(p=>p.trim());
    el.innerHTML=`<div class="bc-inner">
      <div class="bc-title">Tu Battlecard</div>
      <div style="font-size:12px;color:var(--text2);margin-bottom:4px">Scripts personalizados — usá esto antes de cada llamada</div>
      ${parts.map(p=>{
        const obj=getField(p,'OBJECION');
        const scr=getField(p,'SCRIPT');
        const fk=getField(p,'FRASE_CLAVE');
        if(!obj) return '';
        const scrId='scr_'+Math.random().toString(36).slice(2);
        return`<div class="bc-card">
          <div class="bc-obj">⚔ ${esc(obj)}</div>
          ${scr?`<div class="bc-script" id="${scrId}">${esc(scr).replace(/\n/g,'<br>')}</div>`:''}
          ${fk?`<div style="margin-top:10px;background:var(--rose-soft);border-radius:8px;padding:10px 12px;font-size:12px;color:var(--rose);border-left:2px solid var(--rose)">
            <strong>Frase clave:</strong> "${esc(fk)}"
          </div>`:''}
          ${scr?`<button class="btn btn-xs" style="margin-top:8px" onclick="navigator.clipboard.writeText(document.getElementById('${scrId}').innerText).then(()=>toast('✓ Script copiado'))">Copiar script</button>`:''}
        </div>`;
      }).join('')}
    </div>`;
  }catch(e){
    el.innerHTML=`<div class="ai-loading" style="background:var(--red-soft);color:var(--red)">⚠ ${esc(e.message)}</div>`;
  }
}

function genBattlecardManual(){
  const obj=prompt('¿Cuál es la objeción?');
  if(!obj) return;
  const el=document.getElementById('bc-content');
  el.innerHTML=`<div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div><span>Generando script...</span></div>`;
  claudeAPI(`Script de 3 pasos para manejar "${obj}" en ventas high ticket. VALIDAR → REENCUADRAR → CERRAR. Directo y específico, 6-8 líneas.`,600)
    .then(txt=>{
      const id='scr_'+Math.random().toString(36).slice(2);
      el.innerHTML=`<div class="bc-inner"><div class="bc-card"><div class="bc-obj">⚔ ${esc(obj)}</div><div class="bc-script" id="${id}">${esc(txt).replace(/\n/g,'<br>')}</div><button class="btn btn-xs" style="margin-top:8px" onclick="navigator.clipboard.writeText(document.getElementById('${id}').innerText).then(()=>toast('✓ Copiado'))">Copiar</button></div></div>`;
    })
    .catch(e=>{el.innerHTML=`<div style="color:var(--red);padding:16px;font-size:12px">⚠ ${esc(e.message)}</div>`;});
}

// ── WEEKLY REVIEW ──
function setWkTab(t,el){
  curWkTab=t;
  document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
  el.classList.add('active');
  renderWeekly();
}

function renderWeekly(){
  const now=new Date(), C=DB.calls;
  let calls;
  if(curWkTab==='semana'){const d=new Date(now);d.setDate(d.getDate()-7);calls=C.filter(c=>new Date(c.fecha)>=d);}
  else if(curWkTab==='mes'){const d=new Date(now);d.setDate(d.getDate()-30);calls=C.filter(c=>new Date(c.fecha)>=d);}
  else calls=C;
  const tot=calls.length;
  const asist=calls.filter(c=>c.estado!=='no_show').length;
  const calif=calls.filter(c=>['calificado','objecion','cerrado'].includes(c.estado)).length;
  const cerr=calls.filter(c=>c.estado==='cerrado').length;
  const ingresos=calls.filter(c=>c.estado==='cerrado').reduce((a,c)=>a+(c.monto||0),0);
  const avgScore=tot?Math.round(calls.reduce((a,c)=>a+parseFloat(c.score||5),0)/tot*10)/10:0;
  document.getElementById('weekly-stats').innerHTML=`<div class="g3" style="margin-bottom:16px">
    ${[['Llamadas',tot],['Asistencia',pct(asist,tot)],['Calificadas',pct(calif,asist)],['% Cierre',pct(cerr,tot)],['Ingresos','$'+ingresos.toLocaleString()],['Score prom.',avgScore+'/10']]
      .map(([l,n])=>`<div class="wr-metric"><div class="wr-n">${n}</div><div class="wr-l">${l}</div></div>`).join('')}
  </div>`;
}

async function genWeeklyIA(){
  const now=new Date(), C=DB.calls;
  const d7=new Date(now); d7.setDate(d7.getDate()-7);
  const week=C.filter(c=>new Date(c.fecha)>=d7);
  const tot=week.length;
  const cerr=week.filter(c=>c.estado==='cerrado').length;
  const asist=week.filter(c=>c.estado!=='no_show').length;
  const objs={};
  week.filter(c=>c.objecion).forEach(c=>objs[c.objecion]=(objs[c.objecion]||0)+1);
  const el=document.getElementById('weekly-ai');
  el.innerHTML=`<div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div><span>Generando análisis semanal...</span></div>`;
  try{
    const txt=await claudeAPI(`Coach de ventas de alto nivel. Weekly review de este closer.

MÉTRICAS SEMANA:
- Total llamadas: ${tot}
- Asistieron: ${asist} (${pct(asist,tot)})
- Cerrados: ${cerr} (${pct(cerr,tot)})
- Objeciones: ${Object.entries(objs).map(([k,v])=>`${OBJ_LBL[k]||k}(${v})`).join(', ')||'ninguna'}
- Score promedio: ${tot?Math.round(week.reduce((a,c)=>a+parseFloat(c.score||5),0)/tot*10)/10:0}/10

Análisis directo y honesto. Formato exacto:
RESUMEN: [1-2 oraciones de cómo fue la semana]
LO_MEJOR: [qué funcionó]
LO_CRITICO: [el problema más importante]
PATRON: [patrón detectado en objeciones o proceso]
META_SEMANA: [1 objetivo específico y medible para la próxima semana]
ACCION_LUNES: [primera acción del lunes]`,800);

    const res=getField(txt,'RESUMEN');
    const bien=getField(txt,'LO_MEJOR');
    const crit=getField(txt,'LO_CRITICO');
    const pat=getField(txt,'PATRON');
    const meta=getField(txt,'META_SEMANA');
    const acc=getField(txt,'ACCION_LUNES');
    el.innerHTML=`<div class="ai-result">
      ${res?`<div style="font-size:13px;color:var(--text);background:var(--surface2);border-radius:8px;padding:12px 14px;margin-bottom:14px;line-height:1.6;font-weight:500">${esc(res)}</div>`:''}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px">
        ${bien?`<div><div class="ai-sec" style="color:var(--mint)">✓ Lo mejor</div><div class="ai-body">${esc(bien)}</div></div>`:''}
        ${crit?`<div><div class="ai-sec" style="color:var(--red)">⚠ Lo crítico</div><div class="ai-body">${esc(crit)}</div></div>`:''}
      </div>
      ${pat?`<div class="ai-sec">Patrón detectado</div><div class="ai-body" style="margin-bottom:10px">${esc(pat)}</div>`:''}
      ${meta?`<div style="background:var(--rose-soft);border:1px solid rgba(212,104,138,0.2);border-radius:var(--r);padding:12px 14px;margin-bottom:10px">
        <div class="ai-sec" style="color:var(--rose)">Meta próxima semana</div>
        <div style="font-size:13px;font-weight:500;color:var(--text);line-height:1.5">${esc(meta)}</div>
      </div>`:''}
      ${acc?`<div><div class="ai-sec" style="color:var(--gold)">Acción del lunes</div><div style="font-size:13px;font-weight:500;color:var(--text)">${esc(acc)}</div></div>`:''}
    </div>`;
  }catch(e){
    el.innerHTML=`<div style="color:var(--red);font-size:12px;padding:14px">⚠ ${esc(e.message)}</div>`;
  }
}

// ── EXPORT CSV ──
function exportCSV(){
  const h=['Nombre','Fecha','Estado','Etapa','Monto','Objecion','Score','Notas'];
  const rows=DB.calls.map(c=>[
    c.nombre, fmtD(c.fecha), ESTADOS[c.estado]||c.estado,
    ETAPAS[c.etapa]||c.etapa, c.monto||0,
    OBJ_LBL[c.objecion]||c.objecion||'',
    c.score,
    `"${(c.notas||'').replace(/"/g,"'").replace(/\n/g,' ')}"`
  ]);
  const csv=[h,...rows].map(r=>r.join(',')).join('\n');
  const a=document.createElement('a');
  a.href='data:text/csv;charset=utf-8,'+encodeURIComponent(csv);
  a.download=`closeros_${today()}.csv`;
  a.click(); toast('✓ CSV exportado');
}

// ── INIT ──
document.getElementById('f-fecha').value=new Date().toISOString().slice(0,16);
updBadge();
renderDash();
