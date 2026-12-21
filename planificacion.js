// =====================================================================
//  PLANIFICACIÓN SEMANAL + AVANCE · solo admin.html
//  - Avance de lo macro a lo micro: total → especie → productor → cuarteles y variedades
//  - Carta Gantt semanal por contador (como la hoja "Controles"): tocas un día vacío y
//    se pregunta ¿qué labor? → ¿quién? → ¿dónde? → ¿cuándo y cuántos días?
//  Colecciones: planificacionFrutos, configFrutos/planificacion
// =====================================================================

const COL_PLAN = 'planificacionFrutos';
const LABORES_PLAN_DEF = ['Conteo de frutos', 'Conteo de racimos', 'Pesaje y calibre', 'Madurez', 'Multiresiduo', 'Visita técnica'];
const DIAS_SEM = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
const COLOR_ESP = {uva:'#7B4BA8', pera:'#B8862F', kiwi:'#4C7A47', ciruela:'#C2185B'};

let CFG_PLAN = {personas: [], labores: [...LABORES_PLAN_DEF]};
let cachePlan = null;
let planLunes = null;            // lunes de la semana que se ve
let avanceSel = {esp:'', prod:''};

/* ---------------- fechas ---------------- */
const fISO = d => d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const fDate = f => new Date(f+'T12:00:00');
function lunesDe(f){ const d = fDate(f); const w = (d.getDay()+6)%7; d.setDate(d.getDate()-w); return fISO(d); }
function masDias(f, n){ const d = fDate(f); d.setDate(d.getDate()+n); return fISO(d); }
const esHabil = f => { const w = fDate(f).getDay(); return w>=1 && w<=5; };
// días hábiles (lun–vie) desde 'inicio', n días
function fechasPlan(inicio, n){ const out = []; let f = inicio; while(!esHabil(f)) f = masDias(f,1); while(out.length < Math.max(1,n)){ if(esHabil(f)) out.push(f); f = masDias(f,1); } return out; }
const fDM = f => f.slice(8,10)+'/'+f.slice(5,7);

/* ---------------- datos ---------------- */
async function cargarConfigPlan(){
  try{ const d = await db.collection(COL_CONFIG).doc('planificacion').get(); if(d.exists) CFG_PLAN = {...CFG_PLAN, ...d.data()}; }catch(e){}
  if(!CFG_PLAN.labores || !CFG_PLAN.labores.length) CFG_PLAN.labores = [...LABORES_PLAN_DEF];
  if(!CFG_PLAN.personas || !CFG_PLAN.personas.length){
    // primera vez: se parte con los responsables que ya enviaron labores desde la app
    const ls = await listLabores();
    CFG_PLAN.personas = [...new Set(ls.map(l=>(l.responsable||'').trim()).filter(Boolean))].sort();
  }
}
async function guardarConfigPlan(){
  return escrituraOffline(()=>db.collection(COL_CONFIG).doc('planificacion').set({personas: CFG_PLAN.personas, labores: CFG_PLAN.labores, actualizadoEn: new Date().toISOString()}));
}
async function listPlan(force){
  if(cachePlan && !force) return cachePlan;
  try{ const s = await db.collection(COL_PLAN).get(); cachePlan = s.docs.map(d=>d.data()); }
  catch(e){ console.error(e); alert('No se pudo leer la planificación. ¿Están publicadas las reglas nuevas de Firestore?'); cachePlan = []; }
  return cachePlan;
}
const prodDe = c => c.productor || c.razonSocial || 's/n';

/* =====================================================================
   AVANCE: total → especie → productor → cuarteles y variedades
   Cada cuartel avanza según las plantas contadas en la temporada frente a las
   plantas sugeridas por sus hectáreas (tope 100%). Los niveles de arriba son el
   promedio de sus cuarteles (todos los cuarteles pesan lo mismo).
   ===================================================================== */
function avanceCuartel(c, labores, temporada){
  const ls = labores.filter(l=>l.cuartelId===c.id && (l.temporada||temporadaDesdeFecha(l.fecha))===temporada);
  const plantas = ls.reduce((s,l)=>s+(l.muestras||[]).length, 0);
  const sug = sugerirPlantas(c.hectareas);
  const pct = sug ? Math.min(1, plantas/sug) : (ls.length ? 1 : 0);
  const ult = ls.map(l=>l.fecha||'').sort().pop() || null;
  const resp = [...new Set(ls.map(l=>l.responsable).filter(Boolean))];
  return {c, ls, plantas, sug, pct, ult, resp, nLab: ls.length};
}
function agregar(items){
  const n = items.length;
  return {n, pct: n ? items.reduce((s,x)=>s+x.pct,0)/n : 0, completos: items.filter(x=>x.pct>=1).length,
          plantas: items.reduce((s,x)=>s+x.plantas,0), sug: items.reduce((s,x)=>s+(x.sug||0),0)};
}
const colorPct = p => p>=1 ? '#2E7D32' : p>=0.5 ? '#B8862F' : p>0 ? '#E07A1F' : '#C0392B';
const barraPct = (p, alto) => `<div class="av-barra" style="height:${alto||8}px"><div style="width:${Math.round(p*100)}%;background:${colorPct(p)}"></div></div>`;

async function dibujarAvance(force){
  const labores = await listLabores(force);
  const cs = (await listCuarteles(true)).filter(c=>c.activo!==false);
  const temps = [...new Set([temporadaDesdeFecha(fechaLocalHoy()), ...labores.map(l=>l.temporada||temporadaDesdeFecha(l.fecha))].filter(Boolean))].sort().reverse();
  const selT = $('avTemporada'), prevT = selT.value;
  selT.innerHTML = temps.map(t=>`<option>${t}</option>`).join('');
  selT.value = temps.includes(prevT) ? prevT : temps[0];
  const temporada = selT.value;
  const items = cs.map(c=>avanceCuartel(c, labores, temporada));
  if(!items.length){ $('avContenido').innerHTML = '<div class="empty">No hay cuarteles activos. Créalos en la pestaña Cuarteles.</div>'; return; }
  const tot = agregar(items);
  const esps = Object.keys(ESPECIES).filter(e=>items.some(x=>x.c.especie===e));
  let h = `<div class="av-tarjetas">
    <button class="av-card av-total${!avanceSel.esp?' sel':''}" data-esp="">
      <div class="av-lbl">Avance total</div><div class="av-num">${fmt(tot.pct*100,0)}%</div>${barraPct(tot.pct)}
      <div class="av-det">${tot.completos} de ${tot.n} cuarteles completos</div></button>` +
    esps.map(e=>{ const a = agregar(items.filter(x=>x.c.especie===e));
      return `<button class="av-card${avanceSel.esp===e?' sel':''}" data-esp="${e}" style="border-top:4px solid ${COLOR_ESP[e]||'#999'}">
        <div class="av-lbl">${icoEsp(e)} ${nombreEsp(e)}</div><div class="av-num">${fmt(a.pct*100,0)}%</div>${barraPct(a.pct)}
        <div class="av-det">${a.completos} de ${a.n} cuarteles</div></button>`; }).join('') + '</div>';
  // nivel productor
  const deEsp = items.filter(x=>!avanceSel.esp || x.c.especie===avanceSel.esp);
  const prods = [...new Set(deEsp.map(x=>prodDe(x.c)))].map(p=>({p, a: agregar(deEsp.filter(x=>prodDe(x.c)===p))})).sort((a,b)=>a.a.pct-b.a.pct || a.p.localeCompare(b.p));
  h += `<div class="av-miga"><a data-nivel="total">Total</a>${avanceSel.esp?` › <a data-nivel="esp">${nombreEsp(avanceSel.esp)}</a>`:''}${avanceSel.prod?` › <b>${esc(avanceSel.prod)}</b>`:''}</div>`;
  if(!avanceSel.prod){
    h += `<h3 class="h3sec">Avance por productor${avanceSel.esp?' · '+nombreEsp(avanceSel.esp):''}</h3><div class="av-lista">` +
      prods.map(({p,a})=>`<button class="av-fila" data-prod="${esc(p)}"><span class="av-nom">${esc(p)}</span><span class="av-bar-wrap">${barraPct(a.pct,10)}</span><span class="av-pct" style="color:${colorPct(a.pct)}">${fmt(a.pct*100,0)}%</span><span class="av-det">${a.completos}/${a.n} cuarteles · ${a.plantas}/${a.sug||'—'} plantas</span></button>`).join('') + '</div>';
  } else {
    const deProd = deEsp.filter(x=>prodDe(x.c)===avanceSel.prod).sort((a,b)=>(a.c.variedad+a.c.nombre).localeCompare(b.c.variedad+b.c.nombre));
    const vars = [...new Set(deProd.map(x=>x.c.variedad))];
    h += `<h3 class="h3sec">${esc(avanceSel.prod)} · por variedad</h3><div class="av-vars">` +
      vars.map(v=>{ const a = agregar(deProd.filter(x=>x.c.variedad===v)); return `<div class="av-var"><b>${esc(v)}</b>${barraPct(a.pct)}<span style="color:${colorPct(a.pct)};font-weight:700;">${fmt(a.pct*100,0)}%</span> <span class="av-det">${a.completos}/${a.n} cuarteles</span></div>`; }).join('') + '</div>' +
      `<h3 class="h3sec">Cuarteles</h3><div class="scroll-x"><table><thead><tr><th>Especie</th><th>Variedad</th><th>Cuartel</th><th>ha</th><th>Plantas contadas</th><th>Sugeridas</th><th>Avance</th><th>Labores</th><th>Último conteo</th><th>Contó</th></tr></thead><tbody>` +
      deProd.map(x=>`<tr><td class="txt">${icoEsp(x.c.especie)} ${nombreEsp(x.c.especie)}</td><td class="txt">${esc(x.c.variedad)}</td><td class="txt">${esc(x.c.nombre)}</td><td>${x.c.hectareas||'—'}</td><td>${x.plantas}</td><td>${x.sug??'—'}</td>
        <td style="min-width:120px;">${barraPct(x.pct)}<b style="color:${colorPct(x.pct)}">${fmt(x.pct*100,0)}%</b>${x.pct>=1?' ✓':''}</td><td>${x.nLab}</td><td class="txt">${x.ult?fCortaPlan(x.ult):'—'}</td><td class="txt">${esc(x.resp.join(', ')||'—')}</td></tr>`).join('') + '</tbody></table></div>';
  }
  $('avContenido').innerHTML = h;
  document.querySelectorAll('#avContenido .av-card').forEach(b=>b.addEventListener('click', ()=>{ avanceSel = {esp:b.dataset.esp, prod:''}; dibujarAvance(); }));
  document.querySelectorAll('#avContenido .av-fila').forEach(b=>b.addEventListener('click', ()=>{ avanceSel.prod = b.dataset.prod; dibujarAvance(); }));
  document.querySelectorAll('#avContenido .av-miga a').forEach(a=>a.addEventListener('click', ()=>{ if(a.dataset.nivel==='total') avanceSel = {esp:'', prod:''}; else avanceSel.prod=''; dibujarAvance(); }));
}
const fCortaPlan = f => f ? f.slice(8,10)+'-'+f.slice(5,7)+'-'+f.slice(0,4) : '—';

/* =====================================================================
   CARTA GANTT SEMANAL
   ===================================================================== */
// avance de una tarea: cuarteles planificados con al menos una labor enviada desde su inicio
function avanceTarea(t, labores){
  const ids = t.cuartelIds||[];
  if(!ids.length) return {n:0, listos:0, pct: t.hecha?1:0};
  const listos = ids.filter(id=>labores.some(l=>l.cuartelId===id && (l.fecha||'')>=t.inicio)).length;
  return {n: ids.length, listos, pct: t.hecha ? 1 : listos/ids.length};
}
async function dibujarGantt(force){
  if(!planLunes) planLunes = lunesDe(fechaLocalHoy());
  const dias = [0,1,2,3,4].map(i=>masDias(planLunes,i));
  const tareas = await listPlan(force), labores = await listLabores(), cs = await listCuarteles();
  const hoy = fechaLocalHoy();
  const s = semanaISO(planLunes);
  $('ganttSemana').textContent = `Semana ${s.n} · ${fDM(dias[0])} al ${fDM(dias[4])}/${dias[4].slice(0,4)}`;
  // personas: las de configuración + cualquiera que aparezca en tareas
  const personas = [...new Set([...CFG_PLAN.personas, ...tareas.flatMap(t=>t.personas||[])])];
  let h = `<div class="gantt"><div class="g-cab"><div class="g-quien">Contador</div>` +
    dias.map((d,i)=>`<div class="g-dia${d===hoy?' hoy':''}">${DIAS_SEM[i]}<small>${fDM(d)}</small></div>`).join('') + '</div>';
  if(!personas.length) h += '<div class="empty">Agrega a tus contadores con “+ Contador”.</div>';
  personas.forEach(p=>{
    // tareas de esta persona que tocan la semana, con su tramo de columnas
    const tramos = tareas.filter(t=>(t.personas||[]).includes(p)).map(t=>{
      const fs = fechasPlan(t.inicio, t.dias||1);
      const idx = fs.map(f=>dias.indexOf(f)).filter(i=>i>=0);
      return idx.length ? {t, a: Math.min(...idx), b: Math.max(...idx), sigue: fs[fs.length-1] > dias[4], viene: fs[0] < dias[0]} : null;
    }).filter(Boolean).sort((x,y)=>x.a-y.a || (y.b-y.a)-(x.b-x.a));
    const carriles = [];   // fin ocupado por carril
    tramos.forEach(tr=>{ let k = carriles.findIndex(fin=>fin < tr.a); if(k<0){ k = carriles.length; carriles.push(-1); } carriles[k] = tr.b; tr.k = k; });
    const nL = carriles.length + 1;   // un carril libre extra para agregar más labores el mismo día
    h += `<div class="g-fila"><div class="g-quien">${esc(p)}</div><div class="g-cuerpo" style="grid-template-rows:repeat(${nL}, minmax(38px, auto));">` +
      dias.map((d,i)=>`<button class="g-celda${d===hoy?' hoy':''}" style="grid-column:${i+1};grid-row:1 / span ${nL};" data-persona="${esc(p)}" data-fecha="${d}" title="Agregar labor"><span>+</span></button>`).join('') +
      tramos.map(tr=>{ const t = tr.t, av = avanceTarea(t, labores);
        const cus = (t.cuartelIds||[]).map(id=>cs.find(c=>c.id===id)).filter(Boolean);
        const esp = cus[0]?.especie, col = COLOR_ESP[esp] || '#6B5B66';
        const vars = [...new Set(cus.map(c=>c.variedad))].join(' + ');
        const det = [t.productor, vars || t.lugar].filter(Boolean).join(' · ');
        return `<button class="g-barra${av.pct>=1?' lista':''}" data-tarea="${t.id}" style="grid-column:${tr.a+1} / ${tr.b+2};grid-row:${tr.k+1};--c:${col};">
          <span class="g-tit">${tr.viene?'‹ ':''}${esc(t.labor)}${tr.sigue?' ›':''}</span><span class="g-det">${esc(det)}</span>
          ${av.n ? `<span class="g-av">${av.listos}/${av.n}${av.pct>=1?' ✓':''}</span><span class="g-prog" style="width:${Math.round(av.pct*100)}%"></span>` : (t.hecha?'<span class="g-av">✓</span>':'')}</button>`; }).join('') +
      '</div></div>';
  });
  h += '</div>';
  $('ganttContenido').innerHTML = h;
  document.querySelectorAll('#ganttContenido .g-celda').forEach(b=>b.addEventListener('click', ()=>abrirAsistente({personas:[b.dataset.persona], inicio:b.dataset.fecha})));
  document.querySelectorAll('#ganttContenido .g-barra').forEach(b=>b.addEventListener('click', e=>{ e.stopPropagation(); const t = tareas.find(x=>x.id===b.dataset.tarea); if(t) abrirAsistente(JSON.parse(JSON.stringify(t)), true); }));
}

/* ---------------- asistente: ¿qué labor? → ¿quién? → ¿dónde? → ¿cuándo? ---------------- */
let asis = null;   // {t, paso, editar}
function abrirAsistente(t, editar){
  asis = {editar: !!editar, paso: editar ? 0 : 1,
    t: {id: t.id || nuevoId('pl'), labor: t.labor||'', personas: t.personas||[], productor: t.productor||'', cuartelIds: t.cuartelIds||[], lugar: t.lugar||'',
        inicio: t.inicio || fechaLocalHoy(), dias: t.dias||1, nota: t.nota||'', hecha: !!t.hecha, creadoPor: t.creadoPor||correoActual, creadoEn: t.creadoEn||new Date().toISOString()}};
  let m = $('planModal');
  if(!m){ m = document.createElement('div'); m.id = 'planModal'; m.className = 'modal-bg'; document.body.appendChild(m);
    m.addEventListener('click', e=>{ if(e.target===m) cerrarAsistente(); }); }
  m.style.display = 'flex';
  pintarAsistente();
}
function cerrarAsistente(){ const m = $('planModal'); if(m) m.style.display = 'none'; asis = null; }
async function pintarAsistente(){
  const t = asis.t, cs = (await listCuarteles()).filter(c=>c.activo!==false);
  const prods = [...new Set(cs.map(prodDe))].sort();
  const sec = {};
  sec[1] = `<div class="pa-preg">¿Qué labor quieres realizar?</div><div class="pa-opc">` +
    CFG_PLAN.labores.map(l=>`<button class="pa-btn${t.labor===l?' sel':''}" data-labor="${esc(l)}">${esc(l)}</button>`).join('') + '</div>' +
    `<div class="field" style="margin-top:10px;"><label>Otra labor</label><input type="text" id="paOtra" placeholder="Escribe otra labor" value="${CFG_PLAN.labores.includes(t.labor)?'':esc(t.labor)}"></div>`;
  sec[2] = `<div class="pa-preg">¿Quién hace la labor?</div><div class="pa-opc">` +
    CFG_PLAN.personas.map(p=>`<button class="pa-btn${t.personas.includes(p)?' sel':''}" data-persona="${esc(p)}">${esc(p)}</button>`).join('') + '</div>' +
    `<div class="filter-row" style="margin-top:10px;"><input type="text" id="paNuevaPersona" placeholder="Otra persona" style="max-width:220px;"><button class="btn btn-secondary btn-sm" id="paAgregarPersona">+ Agregar</button></div><p class="sub" style="margin:4px 0 0;">Puedes marcar más de una.</p>`;
  const deProd = cs.filter(c=>prodDe(c)===t.productor).sort((a,b)=>(a.especie+a.variedad+a.nombre).localeCompare(b.especie+b.variedad+b.nombre));
  sec[3] = `<div class="pa-preg">¿Dónde?</div>
    <div class="field"><label>Productor / campo</label><select id="paProd"><option value="">— Sin productor —</option>${prods.map(p=>`<option${p===t.productor?' selected':''}>${esc(p)}</option>`).join('')}</select></div>` +
    (t.productor ? `<label>Cuarteles (variedades)</label><div class="chk-list" id="paCuarteles">` +
      deProd.map(c=>`<label class="chk"><input type="checkbox" value="${c.id}" ${t.cuartelIds.includes(c.id)?'checked':''}> ${icoEsp(c.especie)} ${esc(c.variedad)} · ${esc(c.nombre)}</label>`).join('') +
      `</div><div class="actions" style="margin-top:4px;"><button class="btn btn-secondary btn-sm" id="paTodos">Todos</button></div>` : '') +
    `<div class="field" style="margin-top:10px;"><label>Otro lugar o detalle — opcional</label><input type="text" id="paLugar" value="${esc(t.lugar)}" placeholder="Ej: Visita Walter Masman, POT Cordova"></div>
    <p class="sub" style="margin:4px 0 0;">Si eliges cuarteles, el avance se marca solo cuando lleguen sus conteos desde la app.</p>`;
  const fs = fechasPlan(t.inicio, t.dias);
  sec[4] = `<div class="pa-preg">¿Cuándo y cuántos días?</div><div class="grid">
      <div class="field"><label>Desde</label><input type="date" id="paInicio" value="${t.inicio}"></div>
      <div class="field"><label>Días hábiles</label><input type="number" id="paDias" min="1" max="30" value="${t.dias}"></div></div>
    <p class="sub" id="paRango" style="margin:0 0 8px;">Del ${fDM(fs[0])} al ${fDM(fs[fs.length-1])} (lunes a viernes).</p>
    <div class="field"><label>Nota — opcional</label><input type="text" id="paNota" value="${esc(t.nota)}" placeholder="Ej: 2 cuarteles al día"></div>` +
    (!(t.cuartelIds||[]).length ? `<label class="chk"><input type="checkbox" id="paHecha" ${t.hecha?'checked':''}> Labor realizada</label>` : '');
  const titulos = {1:'Labor', 2:'Quién', 3:'Dónde', 4:'Cuándo'};
  const cuerpo = asis.editar ? [1,2,3,4].map(i=>`<div class="pa-sec">${sec[i]}</div>`).join('') : sec[asis.paso];
  const botones = asis.editar
    ? `<button class="btn btn-secondary" id="paBorrar" style="color:#C0392B;">Borrar</button><button class="btn btn-primary" id="paGuardar">Guardar cambios</button>`
    : (asis.paso>1?'<button class="btn btn-secondary" id="paAtras">← Atrás</button>':'') + (asis.paso<4?'<button class="btn btn-primary" id="paSig">Siguiente →</button>':'<button class="btn btn-primary" id="paGuardar">Guardar en el calendario</button>');
  $('planModal').innerHTML = `<div class="modal-card" style="max-width:560px;"><button class="modal-close" id="paCerrar">×</button>
    <h2>${asis.editar?'Editar labor':'Planificar labor'}</h2>
    ${asis.editar?'':`<div class="pa-pasos">${[1,2,3,4].map(i=>`<span class="${i===asis.paso?'act':i<asis.paso?'ok':''}">${i}. ${titulos[i]}</span>`).join('')}</div>`}
    <p class="sub" style="margin-bottom:10px;">${t.personas.length?esc(t.personas.join(', '))+' · ':''}${DIAS_SEM[(fDate(t.inicio).getDay()+6)%7]||''} ${fDM(t.inicio)}</p>
    ${cuerpo}<div id="paError" class="pa-error" aria-live="polite"></div><div class="actions">${botones}</div></div>`;
  conectarAsistente();
}
function leerAsistente(){
  const t = asis.t;
  if($('paOtra') && $('paOtra').value.trim()) t.labor = $('paOtra').value.trim();
  if($('paProd')) t.productor = $('paProd').value;
  if($('paCuarteles')) t.cuartelIds = [...document.querySelectorAll('#paCuarteles input:checked')].map(i=>i.value);
  if($('paLugar')) t.lugar = $('paLugar').value.trim();
  if($('paInicio') && $('paInicio').value) t.inicio = $('paInicio').value;
  if($('paDias')) t.dias = Math.max(1, Math.min(30, parseInt($('paDias').value,10)||1));
  if($('paNota')) t.nota = $('paNota').value.trim();
  if($('paHecha')) t.hecha = $('paHecha').checked;
}
function validarPaso(p){
  const t = asis.t;
  if(p===1 && !t.labor) return 'Elige o escribe la labor.';
  if(p===2 && !t.personas.length) return 'Elige quién hace la labor.';
  if(p===3 && !t.productor && !t.lugar) return 'Elige un productor o escribe el lugar.';
  return '';
}
function conectarAsistente(){
  const t = asis.t;
  $('paCerrar').onclick = cerrarAsistente;
  document.querySelectorAll('.pa-btn[data-labor]').forEach(b=>b.onclick = ()=>{ t.labor = b.dataset.labor; if($('paOtra')) $('paOtra').value=''; if(!asis.editar){ asis.paso = 2; } pintarAsistente(); });
  document.querySelectorAll('.pa-btn[data-persona]').forEach(b=>b.onclick = ()=>{ leerAsistente(); const p = b.dataset.persona; t.personas = t.personas.includes(p) ? t.personas.filter(x=>x!==p) : [...t.personas, p]; pintarAsistente(); });
  if($('paAgregarPersona')) $('paAgregarPersona').onclick = async ()=>{ const n = $('paNuevaPersona').value.trim(); if(!n) return; leerAsistente();
    if(!CFG_PLAN.personas.includes(n)){ CFG_PLAN.personas.push(n); await guardarConfigPlan(); } if(!t.personas.includes(n)) t.personas.push(n); pintarAsistente(); };
  if($('paProd')) $('paProd').onchange = ()=>{ leerAsistente(); t.cuartelIds = []; pintarAsistente(); };
  if($('paTodos')) $('paTodos').onclick = ()=>{ document.querySelectorAll('#paCuarteles input').forEach(i=>i.checked=true); };
  // al cambiar fecha o días solo se actualiza el rango (sin redibujar, para no perder el clic en Guardar)
  ['paInicio','paDias'].forEach(id=>{ if($(id)) $(id).addEventListener('input', ()=>{ leerAsistente(); const fs = fechasPlan(t.inicio, t.dias); $('paRango').textContent = `Del ${fDM(fs[0])} al ${fDM(fs[fs.length-1])} (lunes a viernes).`; }); });
  document.querySelectorAll('#planModal input').forEach(i=>i.addEventListener('input', ()=>{ $('paError').textContent=''; }));
  if($('paSig')) $('paSig').onclick = ()=>{ leerAsistente(); const err = validarPaso(asis.paso); if(err){ $('paError').textContent = err; return; } asis.paso++; pintarAsistente(); };
  if($('paAtras')) $('paAtras').onclick = ()=>{ leerAsistente(); asis.paso--; pintarAsistente(); };
  if($('paGuardar')) $('paGuardar').onclick = async ()=>{
    leerAsistente();
    for(const p of [1,2,3]){ const err = validarPaso(p); if(err){ $('paError').textContent = err; return; } }
    const doc = {...t, fin: fechasPlan(t.inicio, t.dias).pop(), actualizadoEn: new Date().toISOString(), actualizadoPor: correoActual};
    if(await escrituraOffline(()=>db.collection(COL_PLAN).doc(doc.id).set(doc))){
      if(t.labor && !CFG_PLAN.labores.includes(t.labor)){ CFG_PLAN.labores.push(t.labor); guardarConfigPlan(); }
      cachePlan = null; cerrarAsistente(); dibujarGantt(true);
    } else $('paError').textContent = 'No se pudo guardar. Revisa la conexión.';
  };
  if($('paBorrar')) $('paBorrar').onclick = async ()=>{
    if(!confirm(`¿Borrar "${t.labor}" de ${t.personas.join(', ')}?`)) return;
    await escrituraOffline(()=>db.collection(COL_PLAN).doc(t.id).delete());
    cachePlan = null; cerrarAsistente(); dibujarGantt(true);
  };
}

/* ---------------- arranque ---------------- */
async function abrirPlanificacion(){
  await cargarConfigPlan();
  await dibujarAvance(true);
  await dibujarGantt(true);
}
function initPlanificacion(){
  $('ganttAnt').addEventListener('click', ()=>{ planLunes = masDias(planLunes,-7); dibujarGantt(); });
  $('ganttSig').addEventListener('click', ()=>{ planLunes = masDias(planLunes,7); dibujarGantt(); });
  $('ganttHoy').addEventListener('click', ()=>{ planLunes = lunesDe(fechaLocalHoy()); dibujarGantt(); });
  $('avTemporada').addEventListener('change', ()=>dibujarAvance());
  $('btnNuevoContador').addEventListener('click', async ()=>{
    const n = (prompt('Nombre del contador:')||'').trim(); if(!n) return;
    if(!CFG_PLAN.personas.includes(n)){ CFG_PLAN.personas.push(n); await guardarConfigPlan(); }
    dibujarGantt();
  });
  $('btnQuitarContador').addEventListener('click', async ()=>{
    const n = (prompt('¿Qué contador quieres quitar de la lista? (sus labores ya planificadas se mantienen)\n' + CFG_PLAN.personas.join(', '))||'').trim(); if(!n) return;
    if(!CFG_PLAN.personas.includes(n)){ alert('No está en la lista.'); return; }
    CFG_PLAN.personas = CFG_PLAN.personas.filter(p=>p!==n); await guardarConfigPlan(); dibujarGantt();
  });
}
