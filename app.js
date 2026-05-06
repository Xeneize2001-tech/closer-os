// ── CONSTANTS ──
const ESTADOS={no_show:'No show',asistio_no_calif:'No calificado',calificado:'Calificado',objecion:'Objeción',cerrado:'Cerrado'};
const ETAPAS={lead:'Lead frío',agendado:'Agendado',llamada:'Llamada hecha',seguimiento:'Seguimiento',cerrado:'Cerrado'};
const BADGE={no_show:'bg-red',asistio_no_calif:'bg-muted',calificado:'bg-lav',objecion:'bg-yellow',cerrado:'bg-green'};
const OBJ_LBL={precio:'Precio',tiempo:'Tiempo',pareja:'Consultarlo',confianza:'Confianza',urgencia:'Sin urgencia',noencaja:'No encaja'};

// ── STATE ──
let DB=JSON.parse(localStorage.getItem('closeros_v5')||'{"calls":[],"followups":[]}');
let curFilter='todos', curFuTab='pend', curWkTab='semana', selObj='', chatCall=null;

// ── UTILS ──
function save(){localStorage.setItem('closeros_v5',JSON.stringify(DB));updBadge();}
function toast(m,d=2800){const t=document.getElementById('toast');t.textContent=m;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),d);}
function updBadge(){const u=DB.followups.filter(f=>!f.done&&daysUntil(f.fecha)<=0).length;const b=document.getElementById('badge-fu');b.textContent=u;b.style.display=u?'inline-flex':'none';}
function today(){return new Date().toISOString().split('T')[0];}
function daysUntil(d){const n=new Date();n.setHours(0,0,0,0);const t=new Date(d);t.setHours(0,0,0,0);return Math.round((t-n)/86400000);}
function fmtD(d){if(!d)return'';return new Date(d).toLocaleDateString('es-AR',{day:'2-digit',month:'short',year:'numeric'});}
function fmtDS(d){if(!d)return'';return new Date(d).toLocaleDateString('es-AR',{day:'2-digit',month:'short'});}
function pct(n,d){return d?Math.round(n/d*100)+'%':'—';}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2);}
function esc(s){return(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function getField(txt,key){const l=(txt||'').split('\n').find(l=>l.startsWith(key+':'));return l?l.replace(key+':','').trim():null;}

// Arma el expediente completo de una llamada para pasarle a la IA
function buildCtx(call){
  const p=[];
  p.push(`PROSPECTO: ${call.nombre}`);
  p.push(`FECHA: ${fmtD(call.fecha)}`);
  p.push(`RESULTADO: ${ESTADOS[call.estado]||call.estado||'Sin registrar'}`);
  p.push(`OBJECIÓN: ${call.objecion?OBJ_LBL[call.objecion]:'No registrada'}`);
  p.push(`SCORE: ${call.score}/10`);
  if(call.notas) p.push(`NOTAS DEL CLOSER:\n${call.notas}`);
  if(call.dondeQuedaron) p.push(`CÓMO QUEDARON: ${call.dondeQuedaron}`);
  if(call.analysisText) p.push(`ANÁLISIS IA DE LA LLAMADA:\n${call.analysisText}`);
  if(call.transcript) p.push(`TRANSCRIPCIÓN (extracto):\n${call.transcript.substring(0,1000)}${call.transcript.length>1000?'...':''}`);
  const fuHechos=DB.followups.filter(f=>f.callId===call.id&&f.done);
  if(fuHechos.length) p.push(`SEGUIMIENTOS YA REALIZADOS: ${fuHechos.length} (último: ${fmtDS(fuHechos[fuHechos.length-1].fecha)})`);
  return p.join('\n');
}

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
function updCC(el){
  const len=el.value.length,w=el.value.trim()?el.value.trim().split(/\s+/).length:0;
  document.getElementById('char-cnt').textContent=`${len.toLocaleString()} chars · ~${Math.round(w/130)} min`;
}
function togObj(el,v){
  document.querySelectorAll('.obj-tag').forEach(t=>t.classList.remove('sel'));
  if(selObj===v){selObj='';}else{el.classList.add('sel');selObj=v;}
}

// ── API ──
function getAPIKey(){
  let k=localStorage.getItem('closeros_apikey')||'';
  if(!k){
    k=prompt('Ingresá tu Anthropic API key:\n(sk-ant-...)\n\nconsole.anthropic.com → API Keys');
    if(!k)return null;
    k=k.trim();
    if(!k.startsWith('sk-')){alert('Key inválida. Debe empezar con sk-ant-');return null;}
    localStorage.setItem('closeros_apikey',k);
    toast('✓ API key guardada');
  }
  return k;
}
function configurarAPIKey(){
  const cur=localStorage.getItem('closeros_apikey')||'';
  const k=prompt(`Actual: ${cur?cur.slice(0,16)+'...':'no configurada'}\n\nNueva key (vacío para borrar):`);
  if(k===null)return;
  if(!k.trim()){localStorage.removeItem('closeros_apikey');toast('Eliminada');return;}
  if(k.trim().startsWith('sk-')){localStorage.setItem('closeros_apikey',k.trim());toast('✓ Guardada');}
  else alert('Formato inválido.');
}

async function callAPI(prompt,maxT=1200){
  const key=getAPIKey();
  if(!key)throw new Error('API key no configurada');
  const r=await fetch('https://api.anthropic.com/v1/messages',{
    method:'POST',
    headers:{'Content-Type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},
    body:JSON.stringify({model:'claude-sonnet-4-20250514',max_tokens:maxT,messages:[{role:'user',content:prompt}]})
  });
  if(!r.ok){const e=await r.json().catch(()=>({}));throw new Error(e.error?.message||'HTTP '+r.status);}
  const d=await r.json();
  if(d.error)throw new Error(d.error.message);
  return d.content.map(i=>i.text||'').join('');
}

async function callChat(system,messages,maxT=500){
  const key=getAPIKey();
  if(!key)throw new Error('API key no configurada');
  const r=await fetch('https://api.anthropic.com/v1/messages',{
    method:'POST',
    headers:{'Content-Type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},
    body:JSON.stringify({model:'claude-sonnet-4-20250514',max_tokens:maxT,system,messages})
  });
  if(!r.ok){const e=await r.json().catch(()=>({}));throw new Error(e.error?.message||'HTTP '+r.status);}
  const d=await r.json();
  if(d.error)throw new Error(d.error.message);
  return d.content.map(i=>i.text||'').join('');
}

async function procesarTranscripcion(transcript,onProgress){
  if(!transcript||transcript.length<3000)return transcript;
  const SZ=5500,chunks=[];
  for(let i=0;i<transcript.length;i+=SZ)chunks.push(transcript.slice(i,i+SZ));
  const sums=[];
  for(let i=0;i<chunks.length;i++){
    if(onProgress)onProgress(i+1,chunks.length);
    const s=await callAPI(`Bloque ${i+1}/${chunks.length} de una llamada de ventas high ticket. Extraé:\n- Objeciones literales del prospecto\n- Señales de compra e interés\n- Situación y dolor del prospecto\n- EXACTAMENTE cómo terminó la conversación y qué acordaron\n- Frases textuales clave\n\n${chunks[i]}`,700);
    sums.push(s);
  }
  return await callAPI(`Unificá estos ${chunks.length} análisis en un resumen cohesivo de la llamada. Incluí: situación, objeciones reales, interés, cómo quedaron exactamente.\n\n${sums.join('\n---\n')}`,800);
}

// ── DASHBOARD ──
function renderDash(){
  const d=new Date();
  document.getElementById('dash-date').textContent=d.toLocaleDateString('es-AR',{weekday:'long',day:'numeric',month:'long'});
  const C=DB.calls,tot=C.length;
  const asist=C.filter(c=>c.estado!=='no_show').length;
  const calif=C.filter(c=>['calificado','objecion','cerrado'].includes(c.estado)).length;
  const cerr=C.filter(c=>c.estado==='cerrado').length;
  document.getElementById('m-cierre').textContent=pct(cerr,tot);
  document.getElementById('m-cierre-s').textContent=`${cerr} cerrados de ${tot}`;
  document.getElementById('m-asist').textContent=pct(asist,tot);
  document.getElementById('m-asist-s').textContent=`${asist} asistieron de ${tot}`;
  document.getElementById('m-calif').textContent=pct(calif,asist);
  document.getElementById('m-calif-s').textContent=`${calif} calificados de ${asist}`;
  document.getElementById('m-fu-hoy').textContent=DB.followups.filter(f=>!f.done&&daysUntil(f.fecha)<=0).length;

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

  const rec=[...C].reverse().slice(0,5);
  document.getElementById('dash-rec').innerHTML=rec.length?rec.map(c=>`
    <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid var(--border)">
      <div>
        <div style="font-size:12px;font-weight:500;color:var(--text)">${esc(c.nombre)}</div>
        <div style="font-size:10px;color:var(--text3)">${fmtDS(c.fecha)}${c.analysisText?' · <span style="color:var(--mint)">IA ✓</span>':''}</div>
      </div>
      <span class="badge ${BADGE[c.estado]||'bg-muted'}">${ESTADOS[c.estado]||c.estado}</span>
    </div>`).join(''):'<div class="empty" style="padding:16px">Sin llamadas aún</div>';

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

// ── GUARDAR ──
function guardar(){
  const nom=document.getElementById('f-nombre').value.trim();
  if(!nom){toast('⚠ Nombre requerido');return;}
  const call={
    id:uid(),nombre:nom,
    fecha:document.getElementById('f-fecha').value||new Date().toISOString(),
    estado:document.getElementById('f-estado').value,
    etapa:document.getElementById('f-etapa').value,
    monto:parseFloat(document.getElementById('f-monto').value)||0,
    link:document.getElementById('f-link').value.trim(),
    notas:document.getElementById('f-notas').value.trim(),
    objecion:selObj,
    score:document.getElementById('f-score').value,
    transcript:document.getElementById('f-trans').value.trim(),
    analysisText:'',analysisResult:'',suggestedMsg:'',nextStep:'',closingProb:'',dondeQuedaron:'',
    chatHistory:[]
  };
  DB.calls.push(call);save();
  ['f-nombre','f-monto','f-link','f-notas','f-trans'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('f-estado').value='';document.getElementById('f-etapa').value='llamada';
  document.getElementById('f-score').value=5;document.getElementById('f-score-v').textContent='5';
  document.getElementById('ai-out').innerHTML='';document.getElementById('char-cnt').textContent='0 chars · ~0 min';
  document.querySelectorAll('.obj-tag').forEach(t=>t.classList.remove('sel'));selObj='';
  toast('✓ Guardada — usá "Analizar con IA" para generar el seguimiento personalizado');
  showPage('llamadas');
}

// ── ANALIZAR IA — guarda TODO permanentemente en la llamada ──
async function analizarIA(){
  const notas=document.getElementById('f-notas').value.trim();
  const trans=document.getElementById('f-trans').value.trim();
  const estado=document.getElementById('f-estado').value;
  const score=document.getElementById('f-score').value;
  const nombre=document.getElementById('f-nombre').value.trim()||'el prospecto';
  if(!notas&&!trans){toast('⚠ Agregá notas o transcripción');return;}
  const out=document.getElementById('ai-out');
  out.innerHTML=`<div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div><span>Iniciando análisis...</span></div>`;
  try{
    let analysisText='';
    if(trans&&trans.length>3000){
      analysisText=await procesarTranscripcion(trans,(i,tot)=>{out.querySelector('span').textContent=`Procesando bloque ${i} de ${tot}...`;});
    }else{
      analysisText=trans||notas;
    }
    out.querySelector('span').textContent='Generando análisis completo...';
    const prompt=`Sos un coach de ventas elite en high ticket (cursos, consultoría, servicios $1000+).

LLAMADA:
- Prospecto: ${nombre}
- Estado: ${ESTADOS[estado]||estado||'No especificado'}
- Autoevaluación: ${score}/10
- Notas: ${notas||'Sin notas'}
- Contexto/transcripción: ${analysisText}

Formato EXACTO sin texto extra:

PUNTUACION: [1-10]
RESUMEN: [qué pasó en 1 oración]
FORTALEZA: [qué hizo bien — específico]
ERROR_CRITICO: [error más importante — sin suavizar]
OBJECION_RAIZ: [objeción real con sus palabras si es posible]
DONDE_QUEDARON: [EXACTAMENTE cómo terminó y qué se acordó]
PROB_CIERRE: [% con buen seguimiento]
PROX_PASO: [acción concreta en 24hs]
MENSAJE_WA: [WhatsApp completo — referenciá algo específico de la conv., no genérico]
SCRIPT_OBJECION: [2-3 líneas exactas para el próximo contacto]`;

    const result=await callAPI(prompt,1400);

    // Guardar TODO en la llamada
    const lc=[...DB.calls].reverse().find(c=>
      c.nombre.toLowerCase().includes(nombre.toLowerCase())||nombre.toLowerCase().includes(c.nombre.toLowerCase())
    );
    if(lc){
      lc.analysisText=analysisText;
      lc.analysisResult=result;
      lc.suggestedMsg=getField(result,'MENSAJE_WA')||'';
      lc.nextStep=getField(result,'PROX_PASO')||'';
      lc.closingProb=getField(result,'PROB_CIERRE')||'';
      lc.dondeQuedaron=getField(result,'DONDE_QUEDARON')||'';
      if(trans)lc.transcript=trans;
      // Generar seguimiento personalizado
      if(lc.estado&&lc.estado!=='cerrado')await genFuPersonalizado(lc);
      save();
    }
    renderAIResult(result,out);
    toast('✓ Análisis guardado · Seguimiento personalizado en Seguimientos');
  }catch(e){
    out.innerHTML=`<div class="ai-loading" style="background:var(--red-soft);color:var(--red)">⚠ ${esc(e.message)}</div>`;
  }
}

async function genFuPersonalizado(call){
  try{
    const txt=await callAPI(`Generá el seguimiento ideal para este prospecto. Solo JSON sin markdown:\n{"dias":número,"canal":"WhatsApp","mensaje":"mensaje completo personalizado que haga referencia específica a la conversación","razon":"por qué este timing"}\n\n${buildCtx(call)}`,500);
    const plan=JSON.parse(txt.replace(/```json|```/g,'').trim());
    DB.followups=DB.followups.filter(f=>!(f.callId===call.id&&f.tipo==='auto'));
    DB.followups.push({id:uid(),prospecto:call.nombre,callId:call.id,fecha:new Date(Date.now()+plan.dias*86400000).toISOString().split('T')[0],canal:plan.canal||'WhatsApp',mensaje:plan.mensaje,razon:plan.razon||'',tipo:'personalizado',done:false});
  }catch(e){
    // Fallback básico
    const msgs={no_show:`Hola ${call.nombre}! Te escribo porque teníamos una reunión. ¿Se te complicó algo? ¿Podemos reagendar?`,asistio_no_calif:`Hola ${call.nombre}! Siguiendo nuestra charla, si algo cambia en tu situación estaré disponible.`,calificado:`Hola ${call.nombre}! ¿Pudiste pensar en lo que hablamos? ¿Alguna pregunta?`,objecion:`Hola ${call.nombre}! Quería retomar lo que conversamos. ¿Tenés 10 minutos?`};
    DB.followups.push({id:uid(),prospecto:call.nombre,callId:call.id,fecha:new Date(Date.now()+2*86400000).toISOString().split('T')[0],canal:'WhatsApp',mensaje:msgs[call.estado]||`Hola ${call.nombre}! Te escribo para dar seguimiento.`,tipo:'auto',done:false});
  }
}

function renderAIResult(txt,container){
  const sc=getField(txt,'PUNTUACION'),res=getField(txt,'RESUMEN'),fort=getField(txt,'FORTALEZA'),
    err=getField(txt,'ERROR_CRITICO'),obj=getField(txt,'OBJECION_RAIZ'),donde=getField(txt,'DONDE_QUEDARON'),
    prob=getField(txt,'PROB_CIERRE'),prox=getField(txt,'PROX_PASO'),msg=getField(txt,'MENSAJE_WA'),scr=getField(txt,'SCRIPT_OBJECION');
  const n=parseInt(sc)||5,col=n>=8?'var(--green)':n>=5?'var(--gold)':'var(--red)';
  container.innerHTML=`<div class="ai-result">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:16px">
      <div><div class="ai-score-big" style="color:${col}">${esc(sc)||'—'}<span style="font-size:16px;color:var(--text3)">/10</span></div><div style="font-size:10px;color:var(--text3);margin-top:2px">Guardado permanentemente ✓</div></div>
      ${prob?`<div style="text-align:right"><div style="font-family:'DM Mono',monospace;font-size:24px;font-weight:500;color:var(--rose)">${esc(prob)}</div><div style="font-size:10px;color:var(--text3)">prob. cierre</div></div>`:''}
    </div>
    ${res?`<div style="font-size:12px;color:var(--text2);background:var(--surface2);border-radius:8px;padding:10px 14px;margin-bottom:10px;line-height:1.6">${esc(res)}</div>`:''}
    ${donde?`<div style="font-size:12px;background:rgba(160,142,201,0.08);border:1px solid rgba(160,142,201,0.2);border-radius:8px;padding:10px 14px;margin-bottom:10px;color:var(--lavender);line-height:1.6"><strong>Dónde quedaron:</strong> ${esc(donde)}</div>`:''}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px">
      ${fort?`<div><div class="ai-sec" style="color:var(--mint)">✓ Fortaleza</div><div class="ai-body">${esc(fort)}</div></div>`:''}
      ${err?`<div><div class="ai-sec" style="color:var(--red)">⚠ Error crítico</div><div class="ai-body">${esc(err)}</div></div>`:''}
    </div>
    ${obj?`<div class="ai-sec">Objeción raíz</div><div class="ai-body" style="margin-bottom:10px">${esc(obj)}</div>`:''}
    ${prox?`<div class="ai-sec">Próximo paso (24hs)</div><div class="ai-body" style="font-weight:500;color:var(--text);margin-bottom:10px">${esc(prox)}</div>`:''}
    ${msg?`<div><div class="ai-sec" style="color:var(--mint)">Mensaje WhatsApp — guardado en Seguimientos</div><div class="ai-msg-box" id="ai-msg-box">${esc(msg)}</div><button class="btn btn-sm btn-green" style="margin-top:7px" onclick="navigator.clipboard.writeText(document.getElementById('ai-msg-box').textContent).then(()=>toast('✓ Copiado'))">Copiar</button></div>`:''}
    ${scr?`<div style="margin-top:12px"><div class="ai-sec">Script para la objeción</div><div style="font-size:12px;color:var(--text2);background:var(--surface2);border-radius:8px;padding:12px;border-left:2px solid var(--gold);line-height:1.7">${esc(scr)}</div></div>`:''}
  </div>`;
}

// ── CALLS ──
function setF(f,el){curFilter=f;document.querySelectorAll('.fc').forEach(c=>c.classList.remove('active'));el.classList.add('active');renderCalls();}

function renderCalls(){
  let C=curFilter==='todos'?DB.calls:DB.calls.filter(c=>c.estado===curFilter);
  C=[...C].reverse();
  document.getElementById('calls-cnt').textContent=`${DB.calls.length} registradas`;
  document.getElementById('calls-list').innerHTML=C.length?C.map(c=>{
    const fuPend=DB.followups.filter(f=>f.callId===c.id&&!f.done).length;
    return`<div class="ci">
      <div class="ci-top">
        <div>
          <div class="ci-name">${esc(c.nombre)}</div>
          <div class="ci-meta">${fmtD(c.fecha)}${c.link?` · <a href="${esc(c.link)}" target="_blank" style="color:var(--rose);text-decoration:none">Grabación ↗</a>`:''} ${c.analysisText?'· <span style="color:var(--mint);font-size:10px">IA ✓</span>':''}</div>
        </div>
        <div style="display:flex;align-items:center;gap:7px">
          <span class="score-pip">★ ${c.score}/10</span>
          <span class="badge ${BADGE[c.estado]||'bg-muted'}">${ESTADOS[c.estado]||'—'}</span>
        </div>
      </div>
      ${c.objecion?`<div style="margin-bottom:7px"><span class="badge bg-red">Obj: ${OBJ_LBL[c.objecion]||c.objecion}</span></div>`:''}
      ${c.dondeQuedaron?`<div style="font-size:11px;background:rgba(160,142,201,0.07);border-left:2px solid var(--lavender);padding:8px 12px;border-radius:0 8px 8px 0;margin-bottom:8px;color:var(--text2)"><strong style="color:var(--lavender)">Dónde quedaron:</strong> ${esc(c.dondeQuedaron)}</div>`:(c.notas?`<div class="ci-notes">${esc(c.notas.substring(0,180))}${c.notas.length>180?'...':''}</div>`:'')}
      ${c.nextStep?`<div style="font-size:11px;color:var(--gold);margin-bottom:8px">→ <strong>Próximo:</strong> ${esc(c.nextStep)}</div>`:''}
      ${fuPend?`<div style="font-size:10px;color:var(--mint);margin-bottom:8px">◷ ${fuPend} seguimiento${fuPend>1?'s':''} pendiente${fuPend>1?'s':''}</div>`:''}
      <div class="ci-actions">
        <button class="btn btn-sm btn-primary" onclick="abrirChat('${c.id}')">Copilot ↗</button>
        <button class="btn btn-sm" onclick="agendarDesde('${c.id}')">+ Seguimiento</button>
        <button class="btn btn-sm" onclick="abrirPredictor('${c.id}')">Predictor ↗</button>
        ${!c.analysisText?`<button class="btn btn-sm" onclick="analizarCallGuardada('${c.id}')">Analizar IA ↗</button>`:''}
        <button class="btn btn-sm btn-danger" onclick="delCall('${c.id}')">Eliminar</button>
      </div>
    </div>`;}).join('')
    :`<div class="empty"><div class="empty-icon">◎</div>${curFilter==='todos'?'Sin llamadas aún':'Sin llamadas con ese filtro'}</div>`;
}

// Analizar una llamada ya guardada desde el historial
async function analizarCallGuardada(id){
  const call=DB.calls.find(c=>c.id===id);
  if(!call)return;
  if(!call.notas&&!call.transcript){toast('⚠ Esta llamada no tiene notas ni transcripción para analizar');return;}
  abrirChat(id);
  await runAnalisisEnChat(call);
}

async function runAnalisisEnChat(call){
  const msgs=document.getElementById('chat-msgs');
  msgs.innerHTML+=`<div class="msg user"><div class="msg-bubble">Analizá esta llamada y generame el seguimiento personalizado</div></div>`;
  const tipId='tip_'+uid();
  msgs.innerHTML+=`<div class="msg ai" id="${tipId}"><div class="msg-bubble"><div class="typing"><div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div></div></div></div>`;
  msgs.scrollTop=msgs.scrollHeight;
  try{
    let at=call.transcript||call.notas||'';
    if(call.transcript&&call.transcript.length>3000){
      document.getElementById(tipId).querySelector('.msg-bubble').textContent='Procesando transcripción...';
      at=await procesarTranscripcion(call.transcript,(i,tot)=>{const el=document.getElementById(tipId);if(el)el.querySelector('.msg-bubble').textContent=`Bloque ${i}/${tot}...`;});
    }
    const result=await callAPI(`Coach elite de ventas high ticket. Analizá esta llamada.

${buildCtx({...call,analysisText:at})}

PUNTUACION: [1-10]
RESUMEN: [qué pasó]
FORTALEZA: [qué hizo bien]
ERROR_CRITICO: [error principal]
OBJECION_RAIZ: [objeción real]
DONDE_QUEDARON: [exactamente cómo terminó]
PROB_CIERRE: [%]
PROX_PASO: [acción 24hs]
MENSAJE_WA: [mensaje personalizado específico a esta conv.]
SCRIPT_OBJECION: [script para la objeción]`,1400);

    call.analysisText=at;call.analysisResult=result;
    call.suggestedMsg=getField(result,'MENSAJE_WA')||'';
    call.nextStep=getField(result,'PROX_PASO')||'';
    call.closingProb=getField(result,'PROB_CIERRE')||'';
    call.dondeQuedaron=getField(result,'DONDE_QUEDARON')||'';
    await genFuPersonalizado(call);save();

    document.getElementById(tipId)?.remove();
    const sc=getField(result,'PUNTUACION'),res=getField(result,'RESUMEN'),donde=getField(result,'DONDE_QUEDARON'),
      prob=getField(result,'PROB_CIERRE'),prox=getField(result,'PROX_PASO'),msg=getField(result,'MENSAJE_WA');
    const msgId='m_'+uid();
    msgs.innerHTML+=`<div class="msg ai"><div class="msg-bubble">
      <strong>✓ Análisis guardado permanentemente</strong><br><br>
      ${donde?`<strong>Dónde quedaron:</strong> ${esc(donde)}<br><br>`:''}
      ${res?`${esc(res)}<br><br>`:''}
      ${sc?`<strong>Puntaje:</strong> ${esc(sc)}/10 · `:''}${prob?`<strong>Prob. cierre:</strong> ${esc(prob)}<br><br>`:''}
      ${prox?`<strong>Próximo paso:</strong> ${esc(prox)}<br><br>`:''}
      ${msg?`<strong>Mensaje sugerido:</strong><br><em style="color:var(--mint)">${esc(msg)}</em><br>`:''}
      <br>El seguimiento personalizado ya está en Seguimientos.
    </div></div>`;
    msgs.scrollTop=msgs.scrollHeight;
    renderCalls();
  }catch(e){
    document.getElementById(tipId)?.remove();
    msgs.innerHTML+=`<div class="msg ai"><div class="msg-bubble" style="color:var(--red)">⚠ ${esc(e.message)}</div></div>`;
  }
}

function delCall(id){
  if(!confirm('¿Eliminar esta llamada?'))return;
  DB.calls=DB.calls.filter(c=>c.id!==id);
  DB.followups=DB.followups.filter(f=>f.callId!==id);
  save();renderCalls();
}

// ── PIPELINE ──
function renderPipe(){
  const C=DB.calls;
  const valor=C.reduce((a,c)=>a+(c.monto||0),0);
  const mc=C.filter(c=>c.monto>0);
  document.getElementById('pipe-stats').innerHTML=[
    ['Activos',C.filter(c=>c.etapa!=='cerrado').length],['Pipeline','$'+valor.toLocaleString()],
    ['Ticket prom.',mc.length?'$'+Math.round(valor/mc.length).toLocaleString():'—'],
    ['Cerrados',C.filter(c=>c.estado==='cerrado').length]
  ].map(([l,n])=>`<div class="sp"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('');
  document.getElementById('pipe-board').innerHTML=['lead','agendado','llamada','seguimiento','cerrado'].map(s=>{
    const deals=C.filter(c=>c.etapa===s);
    return`<div class="pc"><div class="pc-head"><span class="pc-name">${ETAPAS[s]}</span><span class="pc-count">${deals.length}</span></div>
    ${deals.map(c=>`<div class="deal"><div class="deal-name">${esc(c.nombre)}</div>
      <div style="margin-top:3px"><span class="badge ${BADGE[c.estado]||'bg-muted'}" style="font-size:9px">${ESTADOS[c.estado]||'—'}</span></div>
      ${c.monto?`<div class="deal-amt">$${c.monto.toLocaleString()}</div>`:''}
      ${c.closingProb?`<div style="font-size:10px;color:var(--rose);margin-top:2px">${esc(c.closingProb)} prob.</div>`:''}
      <div class="deal-sub">${fmtDS(c.fecha)}</div>
    </div>`).join('')||'<div style="font-size:10px;color:var(--text3);text-align:center;padding:12px">Vacío</div>'}
    </div>`;}).join('');
}

// ── FOLLOW-UPS ──
function setFuTab(t,el){curFuTab=t;document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));el.classList.add('active');renderFu();}

function renderFu(){
  const pend=[...DB.followups].filter(f=>!f.done).sort((a,b)=>new Date(a.fecha)-new Date(b.fecha));
  const done=DB.followups.filter(f=>f.done).reverse();
  if(curFuTab==='pend'){
    document.getElementById('fu-list').innerHTML=pend.length?pend.map(fu=>{
      const d=daysUntil(fu.fecha),cls=d<0?'urgent':d===0?'today':'',bc=d<0?'bg-red':d===0?'bg-yellow':'bg-lav';
      const lbl=d<0?`Vencido ${Math.abs(d)}d`:d===0?'Hoy':d===1?'Mañana':`En ${d}d`;
      const esPersonalizado=fu.tipo==='personalizado';
      return`<div class="fi ${cls}">
        <div class="fi-head">
          <div>
            <div class="fi-name">${esc(fu.prospecto)}${esPersonalizado?` <span style="font-size:9px;color:var(--mint);background:var(--green-soft);padding:1px 7px;border-radius:20px;margin-left:4px">personalizado ✓</span>`:''}
            </div>
            <div class="fi-when">${fu.canal} · ${fmtDS(fu.fecha)}${fu.razon?` · ${esc(fu.razon)}`:''}</div>
          </div>
          <span class="badge ${bc}">${lbl}</span>
        </div>
        <div class="fi-msg-lbl">Mensaje${esPersonalizado?' personalizado según tu llamada':''}</div>
        <div class="fi-msg">${esc(fu.mensaje)}</div>
        <div style="display:flex;gap:7px">
          <button class="btn btn-sm btn-green" onclick="markDone('${fu.id}')">✓ Hecho</button>
          <button class="btn btn-sm" onclick="copyMsg('${fu.id}')">Copiar</button>
          <button class="btn btn-sm btn-ghost" onclick="regenMsg('${fu.id}')">Regenerar IA</button>
          <button class="btn btn-sm btn-danger" onclick="delFu('${fu.id}')">Eliminar</button>
        </div>
      </div>`;}).join('')
      :`<div class="empty"><div class="empty-icon">✓</div>Sin pendientes — todo al día!</div>`;
  }else{
    document.getElementById('fu-list').innerHTML=done.length?done.map(fu=>`
      <div style="padding:9px 14px;border-radius:var(--r);background:var(--surface2);margin-bottom:7px;display:flex;justify-content:space-between;align-items:center;opacity:0.55">
        <div><div style="font-size:12px;font-weight:500;color:var(--text)">${esc(fu.prospecto)}</div><div style="font-size:10px;color:var(--text3)">${fu.canal} · ${fmtDS(fu.fecha)}</div></div>
        <span style="color:var(--green)">✓</span>
      </div>`).join('')
      :`<div class="empty"><div class="empty-icon">◷</div>Sin completados</div>`;
  }
}

function markDone(id){const f=DB.followups.find(f=>f.id===id);if(f){f.done=true;save();toast('✓ Hecho');renderFu();renderDash();}}
function copyMsg(id){const f=DB.followups.find(f=>f.id===id);if(f)navigator.clipboard.writeText(f.mensaje).then(()=>toast('✓ Copiado'));}
function delFu(id){DB.followups=DB.followups.filter(f=>f.id!==id);save();renderFu();}

async function regenMsg(id){
  const fu=DB.followups.find(f=>f.id===id);if(!fu)return;
  const call=DB.calls.find(c=>c.id===fu.callId);if(!call){toast('No se encontró la llamada');return;}
  toast('Regenerando...');
  try{
    const txt=await callAPI(`Generá un nuevo mensaje de seguimiento para este prospecto. Específico a su situación, listo para WhatsApp, sin explicaciones.\n\n${buildCtx(call)}`,400);
    fu.mensaje=txt.trim();fu.tipo='personalizado';save();renderFu();toast('✓ Mensaje regenerado');
  }catch(e){toast('⚠ '+e.message);}
}

async function agendarDesde(callId){
  const call=DB.calls.find(c=>c.id===callId);if(!call)return;
  const dias=parseInt(prompt('¿En cuántos días?','2'))||2;
  toast('Generando mensaje personalizado...');
  try{
    const txt=await callAPI(`Generá el seguimiento ideal en ${dias} días para este prospecto. Solo el mensaje listo para WhatsApp, sin explicaciones.\n\n${buildCtx(call)}`,400);
    DB.followups.push({id:uid(),prospecto:call.nombre,callId:call.id,fecha:new Date(Date.now()+dias*86400000).toISOString().split('T')[0],canal:'WhatsApp',mensaje:txt.trim(),tipo:'personalizado',done:false});
    save();toast('✓ Seguimiento personalizado agregado');showPage('seguimientos');
  }catch(e){toast('⚠ '+e.message);}
}

async function genPlanIA(){
  const pend=DB.calls.filter(c=>['objecion','calificado'].includes(c.estado));
  if(!pend.length){toast('No hay prospectos en objeción o calificados');return;}
  const el=document.getElementById('fu-list');
  el.innerHTML=`<div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div><span>Generando plan personalizado para cada prospecto...</span></div>`;
  try{
    let n=0;
    for(const call of pend){
      if(DB.followups.find(f=>f.callId===call.id&&!f.done))continue;
      el.querySelector('span').textContent=`Generando para ${call.nombre}...`;
      const txt=await callAPI(`Solo JSON sin markdown:\n{"dias":número,"canal":"WhatsApp","mensaje":"mensaje personalizado específico a esta conversación"}\n\n${buildCtx(call)}`,400);
      try{
        const plan=JSON.parse(txt.replace(/```json|```/g,'').trim());
        DB.followups.push({id:uid(),prospecto:call.nombre,callId:call.id,fecha:new Date(Date.now()+plan.dias*86400000).toISOString().split('T')[0],canal:plan.canal||'WhatsApp',mensaje:plan.mensaje,tipo:'personalizado',done:false});
      }catch{
        DB.followups.push({id:uid(),prospecto:call.nombre,callId:call.id,fecha:new Date(Date.now()+2*86400000).toISOString().split('T')[0],canal:'WhatsApp',mensaje:txt.trim(),tipo:'personalizado',done:false});
      }
      n++;
    }
    save();toast(`✓ ${n} seguimientos personalizados generados`);renderFu();
  }catch(e){el.innerHTML=`<div class="ai-loading" style="background:var(--red-soft);color:var(--red)">⚠ ${esc(e.message)}</div>`;}
}

// ── CHAT COPILOT ──
function abrirChat(cid){
  const call=DB.calls.find(c=>c.id===cid);if(!call)return;
  chatCall=call;
  document.getElementById('chat-title').textContent=`Copilot — ${call.nombre}`;
  document.getElementById('chat-sub').textContent=`${ESTADOS[call.estado]||call.estado||'Sin estado'} · Score ${call.score}/10${call.analysisText?' · Análisis completo cargado ✓':''}`;
  const msgs=document.getElementById('chat-msgs');
  const hist=call.chatHistory||[];
  msgs.innerHTML=hist.length
    ?hist.map(m=>`<div class="msg ${m.role}"><div class="msg-bubble">${m.role==='user'?esc(m.content):m.content.replace(/\n/g,'<br>')}</div><div class="msg-time">${m.time||''}</div></div>`).join('')
    :`<div class="msg ai"><div class="msg-bubble">Hola! Soy el copilot de <strong>${esc(call.nombre)}</strong>.<br><br>
      ${call.analysisText
        ?`Tengo el análisis completo de esta llamada. Preguntame lo que necesites:<br>· ¿Cómo manejo la objeción de ${call.objecion?OBJ_LBL[call.objecion]:'precio/tiempo'}?<br>· Dame el script para el próximo contacto<br>· ¿Cuándo y cómo intentar cerrar?<br>· ¿Qué tan probable es que cierre?`
        :`No hay análisis IA todavía. Usá el botón "Analizar IA ↗" en el historial de llamadas o pedime que la analice ahora.`}
    </div></div>`;
  document.getElementById('chat-modal').style.display='flex';
  msgs.scrollTop=msgs.scrollHeight;
}
function cerrarChat(){document.getElementById('chat-modal').style.display='none';}

async function sendChat(){
  const inp=document.getElementById('chat-inp');
  const txt=inp.value.trim();if(!txt||!chatCall)return;
  inp.value='';
  const call=chatCall;
  if(!call.chatHistory)call.chatHistory=[];
  const now=new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});
  call.chatHistory.push({role:'user',content:txt,time:now});
  const msgs=document.getElementById('chat-msgs');
  msgs.innerHTML+=`<div class="msg user"><div class="msg-bubble">${esc(txt)}</div><div class="msg-time">${now}</div></div>`;
  const tipId='t_'+uid();
  msgs.innerHTML+=`<div class="msg ai" id="${tipId}"><div class="msg-bubble"><div class="typing"><div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div></div></div></div>`;
  msgs.scrollTop=msgs.scrollHeight;

  // Detectar si pide análisis
  const pidioAnalisis=/analiz|transcripci|estudiá|revisá/i.test(txt);
  if(pidioAnalisis&&!call.analysisText&&(call.transcript||call.notas)){
    document.getElementById(tipId)?.remove();
    await runAnalisisEnChat(call);
    return;
  }

  try{
    const system=`Sos el copilot personal de un closer de ventas high ticket. Directo, específico, máx 180 palabras. Scripts exactos cuando los pidan.

EXPEDIENTE COMPLETO:
${buildCtx(call)}`;
    const history=call.chatHistory.slice(-10).map(m=>({role:m.role==='user'?'user':'assistant',content:m.content}));
    const resp=await callChat(system,history,500);
    call.chatHistory.push({role:'assistant',content:resp,time:now});
    save();
    document.getElementById(tipId)?.remove();
    msgs.innerHTML+=`<div class="msg ai"><div class="msg-bubble">${resp.replace(/\n/g,'<br>')}</div><div class="msg-time">${now}</div></div>`;
    msgs.scrollTop=msgs.scrollHeight;
  }catch(e){
    document.getElementById(tipId)?.remove();
    msgs.innerHTML+=`<div class="msg ai"><div class="msg-bubble" style="color:var(--red)">⚠ ${esc(e.message)}</div></div>`;
    msgs.scrollTop=msgs.scrollHeight;
  }
}

// ── PREDICTOR ──
function abrirPredictor(cid){
  const call=DB.calls.find(c=>c.id===cid);if(!call)return;
  document.getElementById('pred-sub').textContent=call.nombre;
  document.getElementById('pred-pct').textContent='...';document.getElementById('pred-pct').style.color='var(--rose)';
  document.getElementById('pred-lbl').textContent='Calculando...';
  document.getElementById('pred-body').innerHTML=`<div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div><span>Analizando señales...</span></div>`;
  document.getElementById('pred-modal').style.display='flex';
  runPredictor(call);
}
function cerrarPredictor(){document.getElementById('pred-modal').style.display='none';}

async function runPredictor(call){
  try{
    const txt=await callAPI(`Experto en ventas high ticket. Calculá probabilidad de cierre basándote en el expediente completo.

${buildCtx(call)}

PROB: [0-100]%
MOMENTO_OPTIMO: [día y hora específica]
SEÑAL_COMPRA: [señal más fuerte]
SEÑAL_RIESGO: [riesgo principal]
ACCION_AHORA: [acción concreta para subir probabilidad]
TIPO_CIERRE: [técnica recomendada para este perfil]`,800);
    const prob=getField(txt,'PROB'),mom=getField(txt,'MOMENTO_OPTIMO'),sc=getField(txt,'SEÑAL_COMPRA'),
      ri=getField(txt,'SEÑAL_RIESGO'),acc=getField(txt,'ACCION_AHORA'),tipo=getField(txt,'TIPO_CIERRE');
    const pn=parseInt(prob)||50,col=pn>=70?'var(--green)':pn>=40?'var(--gold)':'var(--red)';
    document.getElementById('pred-pct').textContent=prob||'—';document.getElementById('pred-pct').style.color=col;
    document.getElementById('pred-lbl').textContent='Probabilidad de cierre';
    document.getElementById('pred-body').innerHTML=`
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px">
        ${sc?`<div><div class="ai-sec" style="color:var(--mint)">Señal de compra</div><div class="ai-body">${esc(sc)}</div></div>`:''}
        ${ri?`<div><div class="ai-sec" style="color:var(--red)">Señal de riesgo</div><div class="ai-body">${esc(ri)}</div></div>`:''}
      </div>
      ${mom?`<div style="margin-top:12px"><div class="ai-sec" style="color:var(--gold)">Momento óptimo</div><div class="ai-body" style="font-weight:500;color:var(--text)">${esc(mom)}</div></div>`:''}
      ${acc?`<div style="margin-top:10px"><div class="ai-sec">Acción para subir probabilidad</div><div class="ai-body">${esc(acc)}</div></div>`:''}
      ${tipo?`<div style="margin-top:10px"><div class="ai-sec">Técnica de cierre</div><div style="font-size:12px;color:var(--text2);background:var(--surface2);border-radius:8px;padding:10px;border-left:2px solid var(--wine3);line-height:1.6">${esc(tipo)}</div></div>`:''}`;
  }catch(e){document.getElementById('pred-body').innerHTML=`<div style="color:var(--red);font-size:12px;padding:8px">⚠ ${esc(e.message)}</div>`;}
}

// ── BATTLECARD ──
async function genBattlecard(){
  const el=document.getElementById('bc-content');
  el.innerHTML=`<div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div><span>Generando con tu historial real...</span></div>`;
  const objReales=DB.calls.filter(c=>c.objecion).map(c=>`${OBJ_LBL[c.objecion]}: "${c.dondeQuedaron||c.notas||''}"`).join('\n');
  try{
    const txt=await callAPI(`Coach de ventas elite. Battlecard basado en el historial real de este closer.

OBJECIONES REALES DE SUS LLAMADAS:\n${objReales||'Sin historial — generá scripts de alta calidad'}

Cubrí: ${Object.values(OBJ_LBL).join(', ')}
Para cada una: VALIDAR → REENCUADRAR → CERRAR
Separalas con "---"
OBJECION: [nombre]
SCRIPT: [4-6 líneas concretas]
FRASE_CLAVE: [frase más poderosa]`,1800);
    const parts=txt.split('---').filter(p=>p.trim());
    el.innerHTML=`<div class="bc-inner">
      <div class="bc-title">Tu Battlecard</div>
      <div style="font-size:12px;color:var(--text2);margin-bottom:16px">${objReales?'Generado con tu historial real de objeciones.':'Scripts premium — se personalizan a medida que registrás llamadas.'}</div>
      ${parts.map(p=>{
        const obj=getField(p,'OBJECION'),scr=getField(p,'SCRIPT'),fk=getField(p,'FRASE_CLAVE');
        if(!obj)return'';const id='s_'+uid();
        return`<div class="bc-card"><div class="bc-obj">⚔ ${esc(obj)}</div>
          ${scr?`<div class="bc-script" id="${id}">${esc(scr).replace(/\n/g,'<br>')}</div>`:''}
          ${fk?`<div style="margin-top:10px;background:var(--rose-soft);border-radius:8px;padding:10px 12px;font-size:12px;color:var(--rose);border-left:2px solid var(--rose)"><strong>Frase clave:</strong> "${esc(fk)}"</div>`:''}
          ${scr?`<button class="btn btn-xs" style="margin-top:8px" onclick="navigator.clipboard.writeText(document.getElementById('${id}').innerText).then(()=>toast('✓ Copiado'))">Copiar script</button>`:''}
        </div>`;}).join('')}
    </div>`;
  }catch(e){el.innerHTML=`<div class="ai-loading" style="background:var(--red-soft);color:var(--red)">⚠ ${esc(e.message)}</div>`;}
}

function genBattlecardManual(){
  const obj=prompt('¿Cuál es la objeción?');if(!obj)return;
  const el=document.getElementById('bc-content');
  el.innerHTML=`<div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div><span>Generando...</span></div>`;
  callAPI(`Script 3 pasos para "${obj}" en ventas high ticket. VALIDAR → REENCUADRAR → CERRAR. 6-8 líneas.`,600)
    .then(txt=>{const id='s_'+uid();el.innerHTML=`<div class="bc-inner"><div class="bc-card"><div class="bc-obj">⚔ ${esc(obj)}</div><div class="bc-script" id="${id}">${esc(txt).replace(/\n/g,'<br>')}</div><button class="btn btn-xs" style="margin-top:8px" onclick="navigator.clipboard.writeText(document.getElementById('${id}').innerText).then(()=>toast('✓'))">Copiar</button></div></div>`;})
    .catch(e=>{el.innerHTML=`<div style="color:var(--red);padding:16px;font-size:12px">⚠ ${esc(e.message)}</div>`;});
}

// ── WEEKLY ──
function setWkTab(t,el){curWkTab=t;document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));el.classList.add('active');renderWeekly();}
function renderWeekly(){
  const now=new Date(),C=DB.calls;
  let calls=curWkTab==='semana'?(()=>{const d=new Date(now);d.setDate(d.getDate()-7);return C.filter(c=>new Date(c.fecha)>=d);})()
    :curWkTab==='mes'?(()=>{const d=new Date(now);d.setDate(d.getDate()-30);return C.filter(c=>new Date(c.fecha)>=d);})()
    :C;
  const tot=calls.length,asist=calls.filter(c=>c.estado!=='no_show').length,
    calif=calls.filter(c=>['calificado','objecion','cerrado'].includes(c.estado)).length,
    cerr=calls.filter(c=>c.estado==='cerrado').length,
    ingresos=calls.filter(c=>c.estado==='cerrado').reduce((a,c)=>a+(c.monto||0),0),
    avgScore=tot?Math.round(calls.reduce((a,c)=>a+parseFloat(c.score||5),0)/tot*10)/10:0;
  document.getElementById('weekly-stats').innerHTML=`<div class="g3" style="margin-bottom:16px">
    ${[['Llamadas',tot],['Asistencia',pct(asist,tot)],['Calificadas',pct(calif,asist)],['% Cierre',pct(cerr,tot)],['Ingresos','$'+ingresos.toLocaleString()],['Score prom.',avgScore+'/10']]
      .map(([l,n])=>`<div class="wr-metric"><div class="wr-n">${n}</div><div class="wr-l">${l}</div></div>`).join('')}
  </div>`;
}

async function genWeeklyIA(){
  const now=new Date(),C=DB.calls;
  const d7=new Date(now);d7.setDate(d7.getDate()-7);
  const week=C.filter(c=>new Date(c.fecha)>=d7);
  const tot=week.length,cerr=week.filter(c=>c.estado==='cerrado').length,asist=week.filter(c=>c.estado!=='no_show').length;
  const objs={};week.filter(c=>c.objecion).forEach(c=>objs[c.objecion]=(objs[c.objecion]||0)+1);
  const resumen=week.slice(0,5).map(c=>`- ${c.nombre}: ${ESTADOS[c.estado]||c.estado}${c.dondeQuedaron?', quedaron: '+c.dondeQuedaron.substring(0,60):c.notas?', '+c.notas.substring(0,50):''}`).join('\n');
  const el=document.getElementById('weekly-ai');
  el.innerHTML=`<div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div><span>Analizando tu semana...</span></div>`;
  try{
    const txt=await callAPI(`Coach de ventas. Weekly review honesto y específico.

MÉTRICAS:
- Llamadas: ${tot} · Asistieron: ${asist} (${pct(asist,tot)}) · Cerrados: ${cerr} (${pct(cerr,tot)})
- Objeciones: ${Object.entries(objs).map(([k,v])=>`${OBJ_LBL[k]||k}(${v})`).join(', ')||'ninguna'}
- Score promedio: ${tot?Math.round(week.reduce((a,c)=>a+parseFloat(c.score||5),0)/tot*10)/10:0}/10

LLAMADAS:
${resumen||'Sin llamadas esta semana'}

RESUMEN: [cómo fue la semana]
LO_MEJOR: [qué funcionó]
LO_CRITICO: [problema principal]
PATRON: [patrón detectado]
META_SEMANA: [objetivo específico y medible]
ACCION_LUNES: [primera acción del lunes]`,900);
    const res=getField(txt,'RESUMEN'),bien=getField(txt,'LO_MEJOR'),crit=getField(txt,'LO_CRITICO'),
      pat=getField(txt,'PATRON'),meta=getField(txt,'META_SEMANA'),acc=getField(txt,'ACCION_LUNES');
    el.innerHTML=`<div class="ai-result">
      ${res?`<div style="font-size:13px;color:var(--text);background:var(--surface2);border-radius:8px;padding:12px 14px;margin-bottom:14px;line-height:1.6;font-weight:500">${esc(res)}</div>`:''}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px">
        ${bien?`<div><div class="ai-sec" style="color:var(--mint)">✓ Lo mejor</div><div class="ai-body">${esc(bien)}</div></div>`:''}
        ${crit?`<div><div class="ai-sec" style="color:var(--red)">⚠ Lo crítico</div><div class="ai-body">${esc(crit)}</div></div>`:''}
      </div>
      ${pat?`<div class="ai-sec">Patrón detectado</div><div class="ai-body" style="margin-bottom:10px">${esc(pat)}</div>`:''}
      ${meta?`<div style="background:var(--rose-soft);border:1px solid rgba(212,104,138,0.2);border-radius:var(--r);padding:12px 14px;margin-bottom:10px"><div class="ai-sec" style="color:var(--rose)">Meta próxima semana</div><div style="font-size:13px;font-weight:500;color:var(--text);line-height:1.5">${esc(meta)}</div></div>`:''}
      ${acc?`<div><div class="ai-sec" style="color:var(--gold)">Acción del lunes</div><div style="font-size:13px;font-weight:500;color:var(--text)">${esc(acc)}</div></div>`:''}
    </div>`;
  }catch(e){el.innerHTML=`<div style="color:var(--red);font-size:12px;padding:14px">⚠ ${esc(e.message)}</div>`;}
}

// ── EXPORT ──
function exportCSV(){
  const h=['Nombre','Fecha','Estado','Etapa','Monto','Objecion','Score','DondeQuedaron','Notas'];
  const rows=DB.calls.map(c=>[c.nombre,fmtD(c.fecha),ESTADOS[c.estado]||c.estado,ETAPAS[c.etapa]||c.etapa,c.monto||0,OBJ_LBL[c.objecion]||c.objecion||'',c.score,`"${(c.dondeQuedaron||'').replace(/"/g,"'")}"`,`"${(c.notas||'').replace(/"/g,"'").replace(/\n/g,' ')}"`]);
  const csv=[h,...rows].map(r=>r.join(',')).join('\n');
  const a=document.createElement('a');a.href='data:text/csv;charset=utf-8,'+encodeURIComponent(csv);a.download=`closeros_${today()}.csv`;a.click();toast('✓ CSV exportado');
}

// ── INIT ──
document.getElementById('f-fecha').value=new Date().toISOString().slice(0,16);
updBadge();renderDash();
