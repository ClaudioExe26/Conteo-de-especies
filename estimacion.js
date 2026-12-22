// =====================================================================
//  ESTIMACIÓN PERA · solo admin.html
//  Mediciones de peso y presión (fecha libre), evolución, inicio de cosecha,
//  peso proyectado, curva de calibres, kg/ha, bins y Excel.
//  Colecciones: medicionesPera, estimacionesPera, configFrutos/pera
// =====================================================================

const COL_CONFIG   = 'configFrutos';

// Especies que usan este módulo (mediciones fruto a fruto + conteo de la app → kilos)
const ESP_EST = {
  pera:    {titulo:'🍐 Estimación peras',    nombre:'pera',    plural:'peras',    colMed:'medicionesPera',    colEst:'estimacionesPera',    vars:['peso','diam'], kgBin:450},
  kiwi:    {titulo:'🥝 Estimación kiwis',    nombre:'kiwi',    plural:'kiwis',    colMed:'medicionesKiwi',    colEst:'estimacionesKiwi',    vars:['peso'],        kgBin:400},
  ciruela: {titulo:'🍑 Estimación ciruelas', nombre:'ciruela', plural:'ciruelas', colMed:'medicionesCiruela', colEst:'estimacionesCiruela', vars:['peso','diam'], kgBin:400}
};
let ESP = 'pera';
const SP = () => ESP_EST[ESP];
const conDiam = () => SP().vars.includes('diam');

// Valores de partida (todo editable en "Configuración")
const CFG_PERA_DEF = {
  cajaRefKg: 18,          // solo referencia: peso teórico de cada calibre
  umbralInicio: 16.5,     // Lb: inicio de cosecha
  umbralFin: 14,          // Lb: fin de la ventana de cosecha
  kgBin: 450,
  ganDef: 2,              // g/día si hay una sola medición
  perdDef: 0.15,          // Lb/día si hay una sola medición
  presAlta: 17, presOptima: 15, presBaja: 13.5,
  frutosSugeridos: 30,
  brixDef: false, colorDef: false,
  calibres: [
    {cal:'56', min:313, max:360}, {cal:'60', min:282, max:313}, {cal:'70', min:243, max:282},
    {cal:'80', min:214, max:243}, {cal:'90', min:191, max:214}, {cal:'100', min:173, max:191},
    {cal:'110', min:158, max:173}, {cal:'120', min:143, max:158}, {cal:'135', min:127, max:143},
    {cal:'150', min:115, max:127}, {cal:'165', min:104, max:115}, {cal:'175', min:92, max:104},
    {cal:'198', min:88, max:92}
  ]
};
let CFG = JSON.parse(JSON.stringify(CFG_PERA_DEF));
// valores de partida de kiwi y ciruela: sin tabla de calibres (se puede agregar en Configuración)
function cfgDefDe(esp){
  if(esp==='pera') return JSON.parse(JSON.stringify(CFG_PERA_DEF));
  return {cajaRefKg: esp==='kiwi'?3.3:9, kgBin: ESP_EST[esp].kgBin, ganDef: esp==='kiwi'?1:1.5, frutosSugeridos: 30, calibres: []};
}

/* ---------------- utilidades ---------------- */
const num = v => (v===''||v===null||v===undefined||isNaN(Number(v))) ? null : Number(v);
const prom = a => a.length ? a.reduce((s,v)=>s+v,0)/a.length : null;
const mediana = a => { if(!a.length) return null; const s=[...a].sort((x,y)=>x-y), m=Math.floor(s.length/2); return s.length%2 ? s[m] : (s[m-1]+s[m])/2; };
const desv = a => { if(a.length<2) return null; const p=prom(a); return Math.sqrt(a.reduce((s,v)=>s+(v-p)**2,0)/(a.length-1)); };
const diasEntre = (f1,f2) => (new Date(f2+'T12:00:00') - new Date(f1+'T12:00:00'))/86400000;
const sumarDias = (f,d) => { const x = new Date(f+'T12:00:00'); x.setTime(x.getTime()+d*86400000); return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'); };
const fCorta = f => f ? f.slice(8,10)+'-'+f.slice(5,7)+'-'+f.slice(0,4) : '—';
const fMini  = f => f ? f.slice(8,10)+'/'+f.slice(5,7) : '—';
const pctTxt = v => v===null||v===undefined ? '—' : fmt(v*100,0)+'%';
function semanaISO(f){
  const d = new Date(f+'T12:00:00'); const dia = (d.getDay()+6)%7;
  d.setDate(d.getDate()-dia+3); const jueves = new Date(d);
  const ini = new Date(d.getFullYear(),0,4); const n = 1+Math.round(((jueves-ini)/86400000-3+((ini.getDay()+6)%7))/7);
  return {anio: jueves.getFullYear(), n};
}
function claveSemana(f){ const s = semanaISO(f); return s.anio+'-S'+String(s.n).padStart(2,'0'); }
function etiquetaSemana(clave){
  const [a,s] = clave.split('-S'); const n = parseInt(s,10);
  const ene4 = new Date(Number(a),0,4,12); const lunes = new Date(ene4); lunes.setDate(ene4.getDate()-((ene4.getDay()+6)%7)+(n-1)*7);
  const dom = new Date(lunes); dom.setDate(lunes.getDate()+6);
  const f = d => String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0');
  return `Semana ${n} (${f(lunes)} al ${f(dom)})`;
}

/* ---------------- variables que se miden ---------------- */
// Estimación de pera = peso + diámetro. La firmeza va en el módulo de madurez (si una medición
// antigua tiene firmeza, el dato queda guardado en el documento, pero no se muestra ni se usa aquí).
const VARIABLES_TODAS = [
  {k:'peso', lbl:'Peso',     cols:[{k:'peso', lbl:'Peso (g)'}]},
  {k:'diam', lbl:'Diámetro', cols:[{k:'diam', lbl:'Diámetro (mm)'}]}
];
const VARIABLES_DE = () => VARIABLES_TODAS.filter(v=>SP().vars.includes(v.k));
const medirDef = () => Object.fromEntries(SP().vars.map(k=>[k,true]));
function medirDe(){ return medirDef(); }

/* ---------------- cálculos ---------------- */
function presionFruto(fr){ const c=[num(fr.c1),num(fr.c2)].filter(v=>v!==null); return c.length ? prom(c) : null; }
function etiquetasCalibre(){ return (CFG.calibres||[]).length ? ['Sobre', ...CFG.calibres.map(c=>c.cal), 'Pre'] : []; }
const hayCalibres = () => (CFG.calibres||[]).length>0;
// Igual que la planilla: el calibre mayor incluye su máximo; el resto es [mín, máx)
function calibreDe(w){
  const cs = [...CFG.calibres].sort((a,b)=>b.min-a.min);
  if(!cs.length) return '—';
  if(w > cs[0].max) return 'Sobre';
  for(let i=0;i<cs.length;i++){ const c=cs[i]; if(w>=c.min && (w<c.max || (i===0 && w<=c.max))) return c.cal; }
  if(w < cs[cs.length-1].min) return 'Pre';
  return '—';
}
function curvaCalibres(pesos){
  const cnt = {}; etiquetasCalibre().forEach(k=>cnt[k]=0);
  pesos.forEach(w=>{ const k = calibreDe(w); cnt[k] = (cnt[k]||0)+1; });
  const pct = {}; Object.keys(cnt).forEach(k=> pct[k] = pesos.length ? cnt[k]/pesos.length : 0);
  return {cnt, pct};
}
function statsMedicion(m){
  const frutos = m.frutos||[];
  const pesos = frutos.map(f=>num(f.peso)).filter(v=>v!==null);
  const diams = frutos.map(f=>num(f.diam)).filter(v=>v!==null);
  const pres = frutos.map(presionFruto).filter(v=>v!==null);
  const brix = frutos.map(f=>num(f.brix)).filter(v=>v!==null);
  const colores = {}; frutos.forEach(f=>{ const c = (f.color||'').trim(); if(c) colores[c]=(colores[c]||0)+1; });
  const nP = pres.length;
  return {
    nPeso: pesos.length, pesoProm: prom(pesos), pesoMed: mediana(pesos), pesoMin: pesos.length?Math.min(...pesos):null, pesoMax: pesos.length?Math.max(...pesos):null, pesoDE: desv(pesos),
    nDiam: diams.length, diamProm: prom(diams), diamMed: mediana(diams), diamMin: diams.length?Math.min(...diams):null, diamMax: diams.length?Math.max(...diams):null, diamDE: desv(diams),
    nPres: nP, presProm: prom(pres), presMed: mediana(pres), presMin: nP?Math.min(...pres):null,
    pAlta:   nP ? pres.filter(p=>p>CFG.presAlta).length/nP : null,
    pOptA:   nP ? pres.filter(p=>p>=CFG.presOptima && p<=CFG.presAlta).length/nP : null,
    pOptB:   nP ? pres.filter(p=>p>CFG.presBaja && p<CFG.presOptima).length/nP : null,
    pBaja:   nP ? pres.filter(p=>p<=CFG.presBaja).length/nP : null,
    brixProm: prom(brix), nBrix: brix.length, colores,
    curva: curvaCalibres(pesos), pesos
  };
}
// Lleva una lista de pesos (ordenada de mayor a menor) a N posiciones, para promediar fechas "posición por posición"
function remuestrear(sortedDesc, N){
  if(!sortedDesc.length) return [];
  if(sortedDesc.length===1 || N===1) return Array(N).fill(sortedDesc[0]);
  return Array.from({length:N},(_,i)=>{ const x = i*(sortedDesc.length-1)/(N-1); const a=Math.floor(x), b=Math.ceil(x); return sortedDesc[a]+(sortedDesc[b]-sortedDesc[a])*(x-a); });
}
// Análisis de una serie (un cuartel o un sector) con sus mediciones ordenadas por fecha
function analizarSerie(meds, fechaCosecha){
  const ms = [...meds].sort((a,b)=>a.fecha.localeCompare(b.fecha)).map(m=>({m, s: statsMedicion(m)}));
  ms.forEach((x,i)=>{
    x.gan = null; x.ganD = null;
    if(i>0){
      const prev = ms[i-1], d = diasEntre(prev.m.fecha, x.m.fecha);
      if(d>0){
        if(x.s.pesoProm!==null && prev.s.pesoProm!==null) x.gan = (x.s.pesoProm - prev.s.pesoProm)/d;
        if(x.s.diamProm!==null && prev.s.diamProm!==null) x.ganD = (x.s.diamProm - prev.s.diamProm)/d;
      }
    }
  });
  // tasas: tendencia (regresión lineal) de TODAS las mediciones de la serie; cada fecha es una muestra
  // distinta de frutos, así que un solo intervalo puede saltar mucho. Con una sola medición: valor por defecto.
  const pendiente = pts => { if(pts.length<2) return null; const mx=prom(pts.map(p=>p[0])), my=prom(pts.map(p=>p[1]));
    const sxx = pts.reduce((s,p)=>s+(p[0]-mx)**2,0); return sxx ? pts.reduce((s,p)=>s+(p[0]-mx)*(p[1]-my),0)/sxx : null; };
  const f0 = ms.length ? ms[0].m.fecha : null;
  const pg = pendiente(ms.filter(x=>x.s.pesoProm!==null).map(x=>[diasEntre(f0,x.m.fecha), x.s.pesoProm]));
  const pd = pendiente(ms.filter(x=>x.s.diamProm!==null).map(x=>[diasEntre(f0,x.m.fecha), x.s.diamProm]));
  const gan = pg!==null ? pg : CFG.ganDef;
  const ganFuente = pg!==null ? 'tendencia' : 'por defecto';
  const ganD = pd;
  const ultPeso = [...ms].reverse().find(x=>x.s.nPeso>0);
  const ultDiam = [...ms].reverse().find(x=>x.s.nDiam>0);
  // peso proyectado a la fecha de cosecha: últimas 3 mediciones con peso, promedio posición por posición
  // (frutos ordenados de mayor a menor) + ganancia diaria × días que faltan. Sin fecha de cosecha: peso actual.
  let proyectados = [], diasProy = 0;
  if(ultPeso){
    const ultimas = ms.filter(x=>x.s.nPeso>0).slice(-3);
    const N = ultPeso.s.nPeso;
    const matrices = ultimas.map(x=>remuestrear([...x.s.pesos].sort((a,b)=>b-a), N));
    const base = Array.from({length:N},(_,i)=>prom(matrices.map(mm=>mm[i])));
    diasProy = fechaCosecha ? Math.max(0, diasEntre(ultPeso.m.fecha, fechaCosecha)) : 0;
    proyectados = base.map(w=> w + gan*diasProy);
  }
  const diasProyD = (fechaCosecha && ultDiam) ? Math.max(0, diasEntre(ultDiam.m.fecha, fechaCosecha)) : 0;
  const diamProy = ultDiam ? ultDiam.s.diamProm + (ganD||0)*diasProyD : null;
  return {ms, gan, ganD, ganFuente, fechaCosecha: fechaCosecha||null, diasProy, proyectados,
          pesoActual: ultPeso ? ultPeso.s.pesoProm : null, diamActual: ultDiam ? ultDiam.s.diamProm : null,
          pesoProy: prom(proyectados), diamProy, curvaProy: curvaCalibres(proyectados)};
}

/* ---------------- datos ---------------- */
let cacheMed = null;
let estSilencioso = false;   // el Resumen lee sin mostrar alertas
async function listMediciones(force){
  if(cacheMed && !force) return cacheMed;
  try{ const s = await db.collection(SP().colMed).get(); cacheMed = s.docs.map(d=>d.data()); }
  catch(e){ console.error(e); if(!estSilencioso) alert('No se pudieron leer las mediciones. ¿Están publicadas las reglas nuevas de Firestore?'); cacheMed = []; }
  return cacheMed;
}
async function cargarConfig(){
  CFG = cfgDefDe(ESP);
  try{ const d = await db.collection(COL_CONFIG).doc(ESP).get(); if(d.exists) CFG = {...cfgDefDe(ESP), ...d.data()}; }catch(e){}
}
let cacheEst = null;
async function listEstimaciones(force){
  if(cacheEst && !force) return cacheEst;
  try{ const s = await db.collection(SP().colEst).get(); cacheEst = {}; s.docs.forEach(d=>cacheEst[d.id]=d.data()); }
  catch(e){ console.error(e); cacheEst = cacheEst || {}; }
  return cacheEst;
}
async function getEstimacion(cuartelId){ return (await listEstimaciones())[cuartelId] || null; }
async function fechaCosechaDe(cuartelId){ return (await getEstimacion(cuartelId))?.fechaCosecha || null; }
async function guardarEstimacion(cuartelId, datos){
  const ok = await escrituraOffline(()=>db.collection(SP().colEst).doc(cuartelId).set({cuartelId, ...datos, actualizadoEn:new Date().toISOString()},{merge:true}));
  cacheEst = null; return ok;
}
// kilos estimados de cada cuartel de una especie (pera, kiwi, ciruela), para el Resumen.
// Usa el mismo cálculo que Estimaciones y deja el módulo como estaba.
async function kilosEspecie(esp){
  const prev = {ESP, CFG, cacheMed, cacheEst};
  ESP = esp; CFG = cfgDefDe(esp); cacheMed = null; cacheEst = null; estSilencioso = true;
  const out = {};
  try{
    await cargarConfig();
    const meds = await listMediciones(true);
    const cs = (await listCuarteles()).filter(c=>c.especie===esp && c.activo!==false);
    for(const c of cs){ const series = await seriesDeCuartel(c, meds); out[c.id] = {c, e: await estimarKg(c, series), kgBin: CFG.kgBin}; }
  }catch(e){ console.error(e); }
  finally{ ESP = prev.ESP; CFG = prev.CFG; cacheMed = prev.cacheMed; cacheEst = prev.cacheEst; estSilencioso = false; }
  return out;
}
async function cuartelesPera(){ return (await listCuarteles(true)).filter(c=>c.especie===ESP).sort((a,b)=>((a.productor||'')+a.nombre).localeCompare((b.productor||'')+b.nombre)); }
const nombreCuartel = c => c ? `${c.productor||'s/n'} · ${c.nombre}` : '—';
const nombreSerie = (c, sector) => nombreCuartel(c) + (sector ? ` · ${sector}` : '');
function sectoresDe(c){ return (c?.sectores||[]).filter(Boolean); }
// conteo de frutos más reciente del cuartel (app de trabajadores)
async function ultimoConteo(cuartelId){
  const ls = (await listLabores()).filter(l=>l.cuartelId===cuartelId).sort((a,b)=>(b.fecha||'').localeCompare(a.fecha||''));
  if(!ls.length) return null;
  const l = ls[0], r = resumenLabor(l.especie, l.muestras||[]);
  return {labor:l, fpp: r.prom, n: r.n, cv: r.cv};
}
// kg del cuartel: frutos/planta (conteo) × pl/ha × peso proyectado; o bins manuales
async function estimarKg(c, series){
  const est = (await getEstimacion(c.id)) || {};
  const proy = series.flatMap(s=>s.an.proyectados);
  const pesoProy = prom(proy);
  const curva = curvaCalibres(proy);
  const conteo = await ultimoConteo(c.id);
  const fuente = est.fuente || (conteo ? 'conteo' : 'bins');
  const ha = num(c.hectareas), dens = densidadDe(c);
  let kgHaV = null, kgTot = null, nota = '';
  if(fuente==='conteo'){
    if(!conteo) nota = 'El cuartel no tiene conteos de frutos en la app.';
    else if(!dens) nota = 'Falta la densidad (pl/ha) del cuartel.';
    else if(!pesoProy) nota = 'Faltan mediciones de peso.';
    else { kgHaV = conteo.fpp * dens * pesoProy / 1000; kgTot = ha ? kgHaV*ha : null; if(!ha) nota = 'Falta la superficie (ha) del cuartel para los kg totales.'; }
  } else {
    const bins = num(est.binsManual);
    if(bins===null) nota = 'Ingresa los bins estimados.';
    else { kgTot = bins * CFG.kgBin; kgHaV = ha ? kgTot/ha : null; }
  }
  const bins = kgTot!==null ? kgTot/CFG.kgBin : null;
  const kgCal = {}; etiquetasCalibre().forEach(k=> kgCal[k] = kgTot!==null ? kgTot*curva.pct[k] : null);
  return {est, fuente, conteo, pesoProy, curva, ha, dens, kgHa:kgHaV, kgTot, bins, kgCal, nota};
}

/* =====================================================================
   INTERFAZ
   ===================================================================== */
let estVista = 'mediciones';
let medActual = null;        // medición abierta en el editor
let guardarTimer = null;

function initEstimacion(){
  document.querySelectorAll('#v-estimacion .subnav button').forEach(b=> b.addEventListener('click', ()=> mostrarSubvista(b.dataset.sub)));
}
async function abrirEstimacion(esp){
  if(esp && esp!==ESP){ ESP = esp; cacheMed = null; cacheEst = null; cerrarEditor(); estVista = 'mediciones'; }
  $('estTitulo').textContent = SP().titulo;
  $('estSub').textContent = `Tus mediciones de ${conDiam()?'peso y diámetro':'peso'}. Con ellas y el conteo de frutos de la app se calcula la evolución, la curva de calibres (si tiene tabla) y los kilos, bins por hectárea y totales.`;
  $('medSeMide').textContent = conDiam() ? 'Peso (g) y diámetro (mm) de cada fruto.' : 'Peso (g) de cada fruto.';
  await cargarConfig();
  await mostrarSubvista(estVista);
}
async function mostrarSubvista(sub){
  estVista = sub;
  document.querySelectorAll('#v-estimacion .subnav button').forEach(b=>b.classList.toggle('active', b.dataset.sub===sub));
  document.querySelectorAll('#v-estimacion .subvista').forEach(v=>v.style.display = v.id==='sub-'+sub ? '' : 'none');
  if(sub==='mediciones') await renderMediciones();
  if(sub==='analisis') await renderAnalisis();
  if(sub==='comparativo') await renderComparativo();
  if(sub==='exportar') await renderExportar();
  if(sub==='config') renderConfig();
}

/* ---------- selector de cuartel compartido ---------- */
async function pintarSelectorCuartel(selId, conTodos){
  const cs = await cuartelesPera();
  const sel = $(selId), prev = sel.value;
  sel.innerHTML = (conTodos?'<option value="">— Elige productor / cuartel —</option>':'') + cs.map(c=>`<option value="${c.id}">${esc(nombreCuartel(c))}</option>`).join('');
  if(prev && cs.some(c=>c.id===prev)) sel.value = prev;
  return cs;
}

/* ---------- MEDICIONES ---------- */
async function renderMediciones(){
  const cs = await pintarSelectorCuartel('medCuartel', true);
  if(!cs.length){ $('medLista').innerHTML = `<div class="empty">No hay cuarteles de ${SP().plural}. Créalos en la pestaña Cuarteles.</div>`; return; }
  $('medCuartel').onchange = ()=>{ cerrarEditor(); dibujarListaMed(); };
  await dibujarListaMed();
}
async function dibujarListaMed(){
  const cid = $('medCuartel').value;
  if(!cid){ $('medLista').innerHTML = '<div class="empty">Elige un productor o cuartel para ver y cargar sus mediciones.</div>'; $('btnNuevaMed').style.display='none'; return; }
  $('btnNuevaMed').style.display='';
  const ms = (await listMediciones(true)).filter(m=>m.cuartelId===cid).sort((a,b)=>b.fecha.localeCompare(a.fecha) || (a.sector||'').localeCompare(b.sector||''));
  if(!ms.length){ $('medLista').innerHTML = '<div class="empty">Este cuartel aún no tiene mediciones.</div>'; return; }
  const D = conDiam();
  $('medLista').innerHTML = `<table><thead><tr><th>Fecha</th><th>Sector</th><th>Con peso</th>${D?'<th>Con diámetro</th>':''}<th>Peso prom.</th>${D?'<th>Diámetro prom.</th>':''}<th></th></tr></thead><tbody>` +
    ms.map(m=>{ const s = statsMedicion(m); return `<tr><td class="txt">${fCorta(m.fecha)}</td><td class="txt">${esc(m.sector||'—')}</td><td>${s.nPeso}</td>${D?`<td>${s.nDiam}</td>`:''}
      <td>${s.nPeso?fmt(s.pesoProm)+' g':'—'}</td>${D?`<td>${s.nDiam?fmt(s.diamProm)+' mm':'—'}</td>`:''}
      <td style="white-space:nowrap;"><button class="icon-edit" onclick="abrirMedicion('${m.id}')">abrir</button><button class="icon-del" onclick="borrarMedicion('${m.id}')">borrar</button></td></tr>`; }).join('') + '</tbody></table>';
}
async function medirInicial(cuartelId){
  const previas = (await listMediciones()).filter(m=>m.cuartelId===cuartelId).sort((a,b)=>b.fecha.localeCompare(a.fecha));
  return medirDef();
}
async function nuevaMedicion(){
  const c = await getCuartel($('medCuartel').value); if(!c) return;
  medActual = {
    id: nuevoId('m'+ESP.slice(0,2)), especie:ESP, cuartelId:c.id, productor:c.productor||'', cuartelNombre:c.nombre, variedad:c.variedad,
    sector: sectoresDe(c)[0] || '', fecha: fechaLocalHoy(), temporada: temporadaDesdeFecha(fechaLocalHoy()),
    medir: medirDef(),
    frutos: Array.from({length: CFG.frutosSugeridos||30}, ()=>({})),
    creadoPor: correoActual, creadoEn: new Date().toISOString()
  };
  await pintarEditor(c, true);
}
window.abrirMedicion = async id=>{
  const m = (await listMediciones()).find(x=>x.id===id); if(!m) return;
  medActual = JSON.parse(JSON.stringify(m));
  medActual.medir = medirDef();
  const sug = CFG.frutosSugeridos||30;
  while(medActual.frutos.length < sug) medActual.frutos.push({});
  await pintarEditor(await getCuartel(m.cuartelId), false);
};
window.borrarMedicion = async id=>{
  const m = (await listMediciones()).find(x=>x.id===id); if(!m) return;
  if(!confirm(`¿Borrar la medición del ${fCorta(m.fecha)}${m.sector?' ('+m.sector+')':''}? No se puede deshacer.`)) return;
  await escrituraOffline(()=>db.collection(SP().colMed).doc(id).delete());
  cacheMed = null; if(medActual && medActual.id===id) cerrarEditor();
  dibujarListaMed();
};
function cerrarEditor(){ medActual = null; $('medEditor').style.display='none'; }

async function pintarEditor(c, nueva){
  $('medEditor').style.display='';
  $('medEdTitulo').textContent = (nueva?'Nueva medición · ':'Medición · ') + nombreCuartel(c);
  $('medFecha').value = medActual.fecha;
  const secs = sectoresDe(c);
  $('medSectorBox').style.display = secs.length ? '' : 'none';
  $('medSector').innerHTML = secs.map(s=>`<option>${esc(s)}</option>`).join('') + '<option value="">Todo el cuartel</option>';
  $('medSector').value = medActual.sector||'';
  pintarCasillasMedir();
  pintarTablaMed();
  $('medEditor').scrollIntoView({behavior:'smooth', block:'start'});
  if(nueva) setTimeout(()=>{ const i = document.querySelector('#medTabla input'); if(i) i.focus(); }, 300);
}
function columnasMed(){ return VARIABLES_DE().filter(v=>medActual.medir[v.k]).flatMap(v=>v.cols); }
function pintarCasillasMedir(){ /* pera: siempre peso + diámetro */ }
function cambiarVariable(cb){
  const v = VARIABLES_DE().find(x=>x.k===cb.dataset.var);
  if(!cb.checked){
    if(Object.values(medActual.medir).filter(Boolean).length===1){ cb.checked = true; alert('Debe quedar al menos una variable para medir.'); return; }
    const conDatos = medActual.frutos.filter(f=>v.cols.some(c=>f[c.k]!==undefined && f[c.k]!==null && f[c.k]!=='')).length;
    if(conDatos && !confirm(`Hay ${conDatos} fruto(s) con datos de ${v.lbl.toLowerCase()}. Si quitas esta variable, esos datos se borran. ¿Seguir?`)){ cb.checked = true; return; }
    medActual.frutos.forEach(f=> v.cols.forEach(c=> delete f[c.k]));
  }
  medActual.medir[v.k] = cb.checked;
  pintarTablaMed(); programarGuardado();
}
function pintarTablaMed(){
  const cols = columnasMed(), firm = !!medActual.medir.firmeza;
  $('medTabla').innerHTML = '<table class="tabla-med"><thead><tr><th>N°</th>' + cols.map(c=>`<th>${c.lbl}</th>`).join('') + (firm?'<th>Firmeza prom.</th>':'') + '</tr></thead><tbody>' +
    medActual.frutos.map((f,i)=>`<tr><td>${i+1}</td>` + cols.map(c=>`<td><input data-row="${i}" data-col="${c.k}" ${c.texto?'type="text"':'type="number" step="any" inputmode="decimal"'} value="${esc(f[c.k]??'')}"></td>`).join('') +
      (firm?`<td class="pres-calc" id="pc-${i}">${presionFruto(f)===null?'':fmt(presionFruto(f),2)}</td>`:'') + '</tr>').join('') + '</tbody></table>';
  document.querySelectorAll('#medTabla input').forEach(inp=>{
    inp.addEventListener('input', onCeldaMed);
    inp.addEventListener('keydown', onTeclaMed);
    inp.addEventListener('focus', ()=>inp.select());
  });
  pintarResumenMed();
}
function onCeldaMed(e){
  const i = +e.target.dataset.row, k = e.target.dataset.col;
  const col = columnasMed().find(c=>c.k===k);
  medActual.frutos[i][k] = col.texto ? e.target.value : (e.target.value===''? null : Number(e.target.value));
  if((k==='c1'||k==='c2') && $('pc-'+i)){ const p = presionFruto(medActual.frutos[i]); $('pc-'+i).textContent = p===null?'':fmt(p,2); }
  pintarResumenMed();
  programarGuardado();
}
// Enter / flechas: baja o sube por la MISMA columna (pesar los 30 primero y después las presiones)
function onTeclaMed(e){
  if(!['Enter','ArrowDown','ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  const i = +e.target.dataset.row, k = e.target.dataset.col;
  const j = e.key==='ArrowUp' ? i-1 : i+1;
  if(j<0) return;
  if(j>=medActual.frutos.length){ if(e.key==='ArrowUp') return; agregarFilas(1); }
  const sig = document.querySelector(`#medTabla input[data-row="${j}"][data-col="${k}"]`);
  if(sig) sig.focus();
}
function agregarFilas(n){ for(let i=0;i<n;i++) medActual.frutos.push({}); pintarTablaMed(); }
function pintarResumenMed(){
  const s = statsMedicion(medActual), sug = CFG.frutosSugeridos||30, md = medActual.medir;
  const partes = [];
  if(md.peso) partes.push(`<b>${s.nPeso}</b> con peso`);
  if(md.diam) partes.push(`<b>${s.nDiam}</b> con diámetro`);
  if(md.firmeza) partes.push(`<b>${s.nPres}</b> con firmeza`);
  const nPrincipal = md.peso ? s.nPeso : (md.diam ? s.nDiam : s.nPres);
  $('medContador').innerHTML = partes.join(' · ') + ` <span style="color:var(--muted)">(sugerido: mínimo ${sug} frutos)</span>` +
    (nPrincipal && nPrincipal < sug ? ` <span class="pend">faltan ${sug-nPrincipal} para el mínimo</span>` : '');
  const box = (v,l)=>`<div class="box"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  $('medResumen').innerHTML =
    (md.peso ? box(fmt(s.pesoProm),'peso prom. (g)') + box(fmt(s.pesoMed),'mediana peso (g)') + box(s.pesoMin===null?'—':fmt(s.pesoMin,0)+'–'+fmt(s.pesoMax,0),'mín – máx (g)') : '') +
    (md.diam ? box(fmt(s.diamProm),'diámetro prom. (mm)') + box(fmt(s.diamMed),'mediana diám. (mm)') + box(s.diamMin===null?'—':fmt(s.diamMin,0)+'–'+fmt(s.diamMax,0),'mín – máx (mm)') : '') +
    (md.firmeza ? box(fmt(s.presProm,2),'firmeza prom. (Lb)') + box(pctTxt(s.pAlta),`alta &gt;${CFG.presAlta}`) + box(pctTxt(s.pOptA===null?null:s.pOptA+s.pOptB),`óptima ${CFG.presBaja}–${CFG.presAlta}`) : '') +
    (md.brix ? box(fmt(s.brixProm),'°Brix prom.') : '');
  $('medCurva').innerHTML = (md.peso && s.nPeso && hayCalibres()) ? barrasCurva(s.curva) : '';
}
function barrasCurva(curva){
  const ks = etiquetasCalibre().filter(k=>curva.cnt[k]>0 || CFG.calibres.some(c=>c.cal===k));
  const max = Math.max(...ks.map(k=>curva.pct[k]), 0.0001);
  return '<div class="curva">' + ks.map(k=>`<div class="cv-col"><div class="cv-pct">${curva.pct[k]?fmt(curva.pct[k]*100,0)+'%':''}</div><div class="cv-bar" style="height:${Math.round(curva.pct[k]/max*70)}px"></div><div class="cv-lbl">${k}</div></div>`).join('') + '</div>';
}
function programarGuardado(){
  $('medEstado').textContent = 'Guardando…';
  clearTimeout(guardarTimer);
  guardarTimer = setTimeout(guardarMedicion, 700);
}
async function guardarMedicion(){
  if(!medActual) return;
  const doc = JSON.parse(JSON.stringify(medActual));
  // no se guardan las filas vacías del final
  while(doc.frutos.length && !Object.values(doc.frutos[doc.frutos.length-1]).some(v=>v!==null && v!=='')) doc.frutos.pop();
  doc.temporada = temporadaDesdeFecha(doc.fecha);
  doc.actualizadoEn = new Date().toISOString();
  const ok = await escrituraOffline(()=>db.collection(SP().colMed).doc(doc.id).set(doc));
  $('medEstado').textContent = ok ? 'Guardado ✔ ' + horaAhora() : '⚠️ No se pudo guardar';
  cacheMed = null;
  dibujarListaMed();
}
function initEditorMed(){
  $('btnNuevaMed').addEventListener('click', nuevaMedicion);
  $('btnMas10').addEventListener('click', ()=>agregarFilas(10));
  $('btnCerrarMed').addEventListener('click', async ()=>{ clearTimeout(guardarTimer); await guardarMedicion(); cerrarEditor(); });
  $('medFecha').addEventListener('change', ()=>{ if(!$('medFecha').value) return; medActual.fecha = $('medFecha').value; programarGuardado(); });
  $('medSector').addEventListener('change', ()=>{ medActual.sector = $('medSector').value; programarGuardado(); });
}

/* ---------- ANÁLISIS POR CUARTEL ---------- */
async function seriesDeCuartel(c, meds){
  const ms = meds.filter(m=>m.cuartelId===c.id);
  const sectores = [...new Set(ms.map(m=>m.sector||''))].sort();
  const fc = await fechaCosechaDe(c.id);
  return sectores.map(sec=>({sector: sec, an: analizarSerie(ms.filter(m=>(m.sector||'')===sec), fc)}));
}
async function renderAnalisis(){
  const cs = await pintarSelectorCuartel('anCuartel', true);
  $('anCuartel').onchange = dibujarAnalisis;
  if(!$('anCuartel').value && cs.length){
    const meds = await listMediciones(true);
    const conMed = cs.find(c=>meds.some(m=>m.cuartelId===c.id));
    if(conMed) $('anCuartel').value = conMed.id;
  }
  await dibujarAnalisis();
}
function tablaEvolucion(an){
  const fs = an.ms;
  const fila = (lbl, fn) => `<tr><td class="txt">${lbl}</td>` + fs.map(x=>`<td>${fn(x)}</td>`).join('') + '</tr>';
  return '<div class="scroll-x"><table><thead><tr><th></th>' + fs.map(x=>`<th>${fMini(x.m.fecha)}</th>`).join('') + '</tr></thead><tbody>' +
    fila('Frutos con peso', x=>x.s.nPeso) +
    fila('Peso promedio (g)', x=>`<b>${fmt(x.s.pesoProm)}</b>`) +
    fila('Mediana peso (g)', x=>fmt(x.s.pesoMed)) +
    fila('Mín – máx (g)', x=>x.s.nPeso?fmt(x.s.pesoMin,0)+'–'+fmt(x.s.pesoMax,0):'—') +
    fila('Ganancia peso (g/día)', x=>x.gan===null?'—':fmt(x.gan,2)) +
    (conDiam() ? fila('Frutos con diámetro', x=>x.s.nDiam) +
    fila('Diámetro promedio (mm)', x=>x.s.nDiam?`<b>${fmt(x.s.diamProm)}</b>`:'—') +
    fila('Mediana diámetro (mm)', x=>fmt(x.s.diamMed)) +
    fila('Mín – máx (mm)', x=>x.s.nDiam?fmt(x.s.diamMin,0)+'–'+fmt(x.s.diamMax,0):'—') +
    fila('Ganancia diámetro (mm/día)', x=>x.ganD===null?'—':fmt(x.ganD,2)) : '') +
    '</tbody></table></div>';
}
function tablaCurvas(an){
  const ks = etiquetasCalibre();
  return '<div class="scroll-x"><table><thead><tr><th>Calibre</th>' + an.ms.map(x=>`<th>${fMini(x.m.fecha)}</th>`).join('') + `<th style="background:#FDEEF5;color:var(--cherry)">${an.fechaCosecha?'A cosecha':'Actual'}</th></tr></thead><tbody>` +
    ks.map(k=>`<tr><td class="txt"><b>${k}</b></td>` + an.ms.map(x=>`<td>${x.s.nPeso?pctTxt(x.s.curva.pct[k]):'—'}</td>`).join('') + `<td style="background:#FDEEF5"><b>${an.proyectados.length?pctTxt(an.curvaProy.pct[k]):'—'}</b></td></tr>`).join('') +
    '</tbody></table></div>';
}
function cajaProyeccion(an){
  const box = (v,l,big)=>`<div class="box${big?' big':''}"><div class="v"${big?' style="font-size:24px;"':''}>${v}</div><div class="l">${l}</div></div>`;
  return `<div class="summary-strip">
    ${box(fmt(an.pesoActual), 'peso actual (g)')}
    ${box(fmt(an.gan,2), `ganancia g/día (${an.ganFuente})`)}
    ${conDiam() ? box(fmt(an.diamActual), 'diámetro actual (mm)') + box(an.ganD===null?'—':fmt(an.ganD,2), 'ganancia mm/día') : ''}
    ${an.fechaCosecha ? box(fmt(an.pesoProy), `peso a cosecha (g) · ${fmt(an.diasProy,0)} días`, true) + (conDiam() ? box(fmt(an.diamProy), 'diámetro a cosecha (mm)') : '') : ''}
  </div>`;
}
async function dibujarAnalisis(){
  const c = await getCuartel($('anCuartel').value);
  if(!c){ $('anContenido').innerHTML = '<div class="empty">Elige un productor o cuartel.</div>'; return; }
  const meds = await listMediciones();
  const series = await seriesDeCuartel(c, meds);
  const fc = await fechaCosechaDe(c.id);
  let h = `<div class="card" style="padding:14px 16px;background:#FFF8EC;border-color:var(--gold);">
    <div class="filter-row" style="margin:0;align-items:center;">
      <div class="field" style="margin:0;"><label>Fecha de cosecha del cuartel</label><input type="date" id="anFechaCosecha" value="${fc||''}"></div>
      <p class="sub" style="margin:0;flex:1;min-width:220px;">${fc ? `El peso y la curva de calibres se proyectan al <b>${fCorta(fc)}</b>. Cámbiala cuando tengas una fecha más precisa (por ejemplo, desde madurez).` : 'Ingresa la fecha estimada de cosecha para proyectar el peso y la curva de calibres. Mientras no la pongas, se usa el peso actual.'}</p>
    </div></div>`;
  if(!series.length){ $('anContenido').innerHTML = h + '<div class="empty">Este cuartel aún no tiene mediciones.</div>'; conectarFechaCosecha(c); return; }
  series.forEach(s=>{
    h += `<div class="card" style="padding:16px;"><h2 style="font-size:17px;">${esc(nombreSerie(c, s.sector))}</h2>
      <p class="sub">${s.an.ms.length} medición(es) · última: ${fCorta(s.an.ms[s.an.ms.length-1].m.fecha)} · la ganancia es la tendencia de todas las mediciones (la tabla muestra cada intervalo)</p>
      ${cajaProyeccion(s.an)}
      <h3 class="h3sec">Evolución</h3>${tablaEvolucion(s.an)}
      ${hayCalibres() ? `<h3 class="h3sec">Curva de calibres (% de frutos)</h3>${barrasCurva(s.an.curvaProy)}<p class="sub" style="text-align:center;margin-top:2px;">${s.an.fechaCosecha?'Curva proyectada al '+fCorta(s.an.fechaCosecha):'Curva con el peso actual (sin fecha de cosecha)'}</p>${tablaCurvas(s.an)}` : ''}</div>`;
  });
  const e = await estimarKg(c, series);
  h += `<div class="card" style="padding:16px;border:2px solid var(--cherry);"><h2 style="font-size:17px;">Estimación de kilos · ${esc(nombreCuartel(c))}</h2>
    <p class="sub">${series.length>1?'Junta los sectores del cuartel. ':''}Peso ${fc?'a cosecha':'actual'} ${fmt(e.pesoProy)} g · ${e.ha||'?'} ha · ${e.dens||'?'} pl/ha</p>
    <div class="filter-row">
      <label style="text-transform:none;font-size:13px;"><input type="radio" name="fuenteKg" value="conteo" ${e.fuente==='conteo'?'checked':''} style="width:auto;"> Desde el conteo de frutos de la app ${e.conteo?`(${fmt(e.conteo.fpp)} frutos/planta, ${e.conteo.n} plantas, ${fCorta(e.conteo.labor.fecha)})`:'(sin conteos)'}</label>
      <label style="text-transform:none;font-size:13px;"><input type="radio" name="fuenteKg" value="bins" ${e.fuente==='bins'?'checked':''} style="width:auto;"> Bins estimados a mano</label>
      <input type="number" id="binsManual" placeholder="bins" value="${e.est.binsManual??''}" style="max-width:120px;${e.fuente==='bins'?'':'display:none;'}">
    </div>
    ${e.nota?`<div class="note-box">${e.nota}</div>`:''}
    <div class="summary-strip">
      <div class="box big"><div class="v">${e.kgHa===null?'—':fmt(e.kgHa,0)}</div><div class="l">kg/ha</div></div>
      <div class="box"><div class="v">${e.kgTot===null?'—':fmt(e.kgTot,0)}</div><div class="l">kg totales</div></div>
      <div class="box"><div class="v">${e.bins===null?'—':fmt(e.bins,0)}</div><div class="l">bins de ${CFG.kgBin} kg</div></div>
    </div>
    ${(e.kgTot===null || !hayCalibres())?'':'<div="scroll-x"><table><thead><tr><th>Calibre</th><th>% frutos</th><th>kg</th></tr></thead><tbody>' +
      etiquetasCalibre().map(k=>`<tr><td class="txt"><b>${k}</b></td><td>${pctTxt(e.curva.pct[k])}</td><td>${fmt(e.kgCal[k],0)}</td></tr>`).join('') + '</tbody></table></div>'}
  </div>`;
  $('anContenido').innerHTML = h;
  conectarFechaCosecha(c);
  document.querySelectorAll('input[name=fuenteKg]').forEach(r=>r.addEventListener('change', async ()=>{ await guardarEstimacion(c.id, {fuente:r.value}); dibujarAnalisis(); }));
  const bm = $('binsManual');
  if(bm) bm.addEventListener('change', async ()=>{ await guardarEstimacion(c.id, {binsManual: num(bm.value)}); dibujarAnalisis(); });
}
function conectarFechaCosecha(c){
  $('anFechaCosecha').addEventListener('change', async e=>{ await guardarEstimacion(c.id, {fechaCosecha: e.target.value || null}); dibujarAnalisis(); });
}

/* ---------- COMPARATIVO ---------- */
async function renderComparativo(){
  const meds = await listMediciones(true);
  const fechas = [...new Set(meds.map(m=>m.fecha))].sort().reverse();
  const semanas = [...new Set(meds.map(m=>claveSemana(m.fecha)))].sort().reverse();
  const modo = $('cmpModo').value;
  $('cmpValor').innerHTML = (modo==='fecha' ? fechas.map(f=>`<option value="${f}">${fCorta(f)}</option>`) : semanas.map(s=>`<option value="${s}">${etiquetaSemana(s)}</option>`)).join('') || '<option value="">Sin mediciones</option>';
  $('cmpModo').onchange = renderComparativo;
  $('cmpValor').onchange = dibujarComparativo;
  await dibujarComparativo();
}
// Para cada serie: la medición de esa fecha, o la última de esa semana. Análisis con la historia hasta ese momento.
async function seriesComparables(meds, modo, valor){
  const cs = await cuartelesPera(); const out = [];
  for(const c of cs){
    const ms = meds.filter(m=>m.cuartelId===c.id);
    for(const sec of [...new Set(ms.map(m=>m.sector||''))].sort()){
      const deSerie = ms.filter(m=>(m.sector||'')===sec);
      const candidatas = deSerie.filter(m=> modo==='fecha' ? m.fecha===valor : claveSemana(m.fecha)===valor).sort((a,b)=>a.fecha.localeCompare(b.fecha));
      if(!candidatas.length) continue;
      const elegida = candidatas[candidatas.length-1];
      const an = analizarSerie(deSerie.filter(m=>m.fecha<=elegida.fecha), await fechaCosechaDe(c.id));
      out.push({c, sector:sec, x: an.ms[an.ms.length-1], an});
    }
  }
  return out;
}
async function dibujarComparativo(){
  const valor = $('cmpValor').value, modo = $('cmpModo').value;
  if(!valor){ $('cmpTabla').innerHTML = '<div class="empty">Aún no hay mediciones.</div>'; return; }
  const filas = await seriesComparables(await listMediciones(), modo, valor);
  if(!filas.length){ $('cmpTabla').innerHTML = '<div class="empty">No hay mediciones en esa fecha.</div>'; return; }
  const fila = (lbl, fn) => `<tr><td class="txt">${lbl}</td>` + filas.map(f=>`<td>${fn(f)}</td>`).join('') + '</tr>';
  $('cmpTabla').innerHTML = '<table><thead><tr><th></th>' + filas.map(f=>`<th>${esc(nombreSerie(f.c, f.sector))}</th>`).join('') + '</tr></thead><tbody>' +
    fila('Fecha medición', f=>fCorta(f.x.m.fecha)) +
    fila('Frutos con peso', f=>f.x.s.nPeso) +
    fila('Peso promedio (g)', f=>`<b>${fmt(f.x.s.pesoProm)}</b>`) +
    fila('Mediana peso (g)', f=>fmt(f.x.s.pesoMed)) +
    fila('Ganancia peso (g/día)', f=>f.x.gan===null?'—':fmt(f.x.gan,2)) +
    (conDiam() ? fila('Frutos con diámetro', f=>f.x.s.nDiam) +
    fila('Diámetro promedio (mm)', f=>f.x.s.nDiam?`<b>${fmt(f.x.s.diamProm)}</b>`:'—') +
    fila('Mediana diámetro (mm)', f=>fmt(f.x.s.diamMed)) +
    fila('Ganancia diámetro (mm/día)', f=>f.x.ganD===null?'—':fmt(f.x.ganD,2)) : '') +
    fila('Fecha de cosecha', f=>f.an.fechaCosecha?fCorta(f.an.fechaCosecha):'—') +
    fila('Peso a cosecha (g)', f=>f.an.fechaCosecha?`<b>${fmt(f.an.pesoProy)}</b>`:'—') +
    etiquetasCalibre().map(k=>fila(`Calibre ${k}`, f=>f.x.s.nPeso?pctTxt(f.x.s.curva.pct[k]):'—')).join('') +
    '</tbody></table>';
}

/* ---------- EXPORTAR ---------- */
async function renderExportar(){
  const cs = await cuartelesPera();
  const meds = await listMediciones(true);
  $('expProductores').innerHTML = cs.length ? cs.map(c=>`<label class="chk"><input type="checkbox" value="${c.id}" checked> ${esc(nombreCuartel(c))} <span style="color:var(--muted)">(${meds.filter(m=>m.cuartelId===c.id).length})</span></label>`).join('') : `<div class="empty">Sin cuarteles de ${SP().plural}.</div>`;
  const semanas = [...new Set(meds.map(m=>claveSemana(m.fecha)))].sort().reverse();
  const fechas = [...new Set(meds.map(m=>m.fecha))].sort().reverse();
  $('expSemana').innerHTML = '<option value="">Todas</option>' + semanas.map(s=>`<option value="${s}">${etiquetaSemana(s)}</option>`).join('');
  $('expDia').innerHTML = '<option value="">Todos</option>' + fechas.map(f=>`<option value="${f}">${fCorta(f)}</option>`).join('');
}
function filtroExport(meds){
  const ids = [...document.querySelectorAll('#expProductores input:checked')].map(i=>i.value);
  const sem = $('expSemana').value, dia = $('expDia').value, desde = $('expDesde').value, hasta = $('expHasta').value;
  return meds.filter(m=> ids.includes(m.cuartelId) && (!sem || claveSemana(m.fecha)===sem) && (!dia || m.fecha===dia) && (!desde || m.fecha>=desde) && (!hasta || m.fecha<=hasta));
}
async function exportarMedicionesPera(){
  if(typeof ExcelJS==='undefined'){ alert('No se pudo cargar el generador de Excel. Revisa tu conexión.'); return; }
  const todas = await listMediciones(true);
  const sel = filtroExport(todas);
  if(!sel.length){ alert('No hay mediciones con esos filtros.'); return; }
  const cs = await cuartelesPera();
  const ests = await listEstimaciones(true);
  const ks = etiquetasCalibre();
  // series con la historia COMPLETA hasta la última fecha filtrada (así la ganancia y la proyección son correctas)
  const claves = [...new Set(sel.map(m=>m.cuartelId+'|'+(m.sector||'')))];
  const series = claves.map(k=>{
    const [cid, sec] = k.split('|'); const c = cs.find(x=>x.id===cid);
    const hasta = sel.filter(m=>m.cuartelId===cid && (m.sector||'')===sec).map(m=>m.fecha).sort().pop();
    const an = analizarSerie(todas.filter(m=>m.cuartelId===cid && (m.sector||'')===sec && m.fecha<=hasta), ests[cid]?.fechaCosecha || null);
    const fechasSel = new Set(sel.filter(m=>m.cuartelId===cid && (m.sector||'')===sec).map(m=>m.id));
    return {c, cid, sec, an, xs: an.ms.filter(x=>fechasSel.has(x.m.id))};
  }).sort((a,b)=>nombreSerie(a.c,a.sec).localeCompare(nombreSerie(b.c,b.sec)));

  const wb = new ExcelJS.Workbook(); wb.creator='Frutea Group'; wb.created=new Date();
  let logoId = null;
  try{ const buf = await (await fetch('logo-frutea.png')).arrayBuffer(); logoId = wb.addImage({buffer:buf, extension:'png'}); }catch(e){}
  const MAG = 'FFC2185B', ROSA = 'FFFDEEF5';
  const estiloEnc = c=>{ c.fill={type:'pattern',pattern:'solid',fgColor:{argb:MAG}}; c.font={color:{argb:'FFFFFFFF'},bold:true}; c.alignment={vertical:'middle',horizontal:'center',wrapText:true}; };
  function hoja(nombre, titulo){
    const ws = wb.addWorksheet(nombre);
    ws.mergeCells('A1:H2'); ws.getRow(1).height=24; ws.getRow(2).height=24;
    if(logoId!==null) ws.addImage(logoId,{tl:{col:0.1,row:0.1},ext:{width:140,height:46}});
    ws.getCell('C1').value = titulo; ws.getCell('C1').font = {bold:true, size:14, color:{argb:MAG}}; ws.getCell('C1').alignment={vertical:'middle'};
    ws.unMergeCells('A1:H2'); ws.mergeCells('C1:H2');
    return ws;
  }
  // columnas de diámetro: se quitan si la especie no lo mide (kiwi)
  const sinD = (enc, filas, fmts) => {
    if(conDiam()) return [enc, filas, fmts];
    const quitar = new Set(enc.map((h,i)=>/diám|Diám/.test(h)?i:-1).filter(i=>i>=0));
    const mapa = {}; let j = 0; enc.forEach((h,i)=>{ if(!quitar.has(i)) mapa[i+1] = ++j; });
    const f2 = {}; Object.entries(fmts||{}).forEach(([c,fm])=>{ if(mapa[c]) f2[mapa[c]] = fm; });
    return [enc.filter((h,i)=>!quitar.has(i)), filas.map(f=>f.filter((x,i)=>!quitar.has(i))), f2];
  };
  function tabla(ws, filaIni, enc0, filas0, fmt0){
    const [encabezados, filas, formatos] = sinD(enc0, filas0, fmt0);
    const hr = ws.getRow(filaIni); hr.values = encabezados; hr.height = 30; hr.eachCell(estiloEnc);
    filas.forEach((f,i)=>{ const r = ws.getRow(filaIni+1+i); r.values = f; if(formatos) Object.entries(formatos).forEach(([col,fm])=>{ r.getCell(+col).numFmt = fm; }); });
    encabezados.forEach((h,i)=>{ const col = ws.getColumn(i+1); let mx = String(h).length; filas.forEach(f=>mx=Math.max(mx, String(f[i]??'').length)); col.width = Math.max(col.width||0, Math.min(Math.max(mx+2,9),34)); });
    return filaIni + filas.length + 1;
  }
  const v = x => (x===null||x===undefined||isNaN(x)) ? null : Number(x);
  const r1 = x => v(x)===null ? null : Math.round(x*10)/10;
  const r2 = x => v(x)===null ? null : Math.round(x*100)/100;
  const fechaX = f => new Date(f+'T12:00:00');
  const filtrosTxt = `Filtros: ${$('expSemana').value?etiquetaSemana($('expSemana').value):'todas las semanas'} · ${$('expDia').value?fCorta($('expDia').value):'todos los días'}${$('expDesde').value?' · desde '+fCorta($('expDesde').value):''}${$('expHasta').value?' · hasta '+fCorta($('expHasta').value):''}`;

  // 1. Resumen
  let ws = hoja('Resumen', `Mediciones de ${SP().nombre} · resumen`);
  ws.getCell('A3').value = filtrosTxt; ws.getCell('A3').font = {italic:true, color:{argb:'FF7A6B76'}};
  const filasRes = [];
  series.forEach(s=> s.xs.forEach(x=> filasRes.push([fechaX(x.m.fecha), etiquetaSemana(claveSemana(x.m.fecha)), s.c?.productor||'', s.c?.nombre||'', s.sec||'',
    x.s.nPeso, r1(x.s.pesoProm), r1(x.s.pesoMed), x.s.pesoMin, x.s.pesoMax, r1(x.s.pesoDE), r2(x.gan),
    x.s.nDiam, r1(x.s.diamProm), r1(x.s.diamMed), x.s.diamMin, x.s.diamMax, r1(x.s.diamDE), r2(x.ganD)])));
  filasRes.sort((a,b)=>a[0]-b[0] || String(a[2]).localeCompare(String(b[2])));
  tabla(ws, 5, ['Fecha','Semana','Productor','Cuartel','Sector','Frutos con peso','Peso prom. (g)','Mediana (g)','Mín (g)','Máx (g)','Desv. est. (g)','Ganancia (g/día)','Frutos con diámetro','Diámetro prom. (mm)','Mediana diám. (mm)','Mín diám. (mm)','Máx diám. (mm)','Desv. est. diám. (mm)','Ganancia diám. (mm/día)'],
    filasRes, {1:'dd-mm-yyyy'});
  ws.views=[{state:'frozen', ySplit:5, xSplit:3}];

  // 2. Evolución por productor (fechas en columnas, como la planilla)
  ws = hoja('Evolución', 'Evolución por productor');
  let fila = 4;
  const metricas = [
    ['Frutos con peso', x=>x.s.nPeso], ['Peso promedio (g)', x=>r1(x.s.pesoProm)], ['Mediana (g)', x=>r1(x.s.pesoMed)], ['Mínimo (g)', x=>x.s.pesoMin],
    ['Ganancia (g/día)', x=>r2(x.gan)],
    ...(conDiam() ? [['Frutos con diámetro', x=>x.s.nDiam], ['Diámetro promedio (mm)', x=>r1(x.s.diamProm)], ['Mediana diámetro (mm)', x=>r1(x.s.diamMed)], ['Ganancia diámetro (mm/día)', x=>r2(x.ganD)]] : []),
    ...ks.map(k=>[`Calibre ${k}`, x=>x.s.nPeso?x.s.curva.pct[k]:null, '0%'])
  ];
  series.forEach(s=>{
    ws.getCell(fila,1).value = nombreSerie(s.c, s.sec); ws.getCell(fila,1).font = {bold:true, size:12, color:{argb:MAG}};
    ws.getCell(fila,4).value = s.an.fechaCosecha ? `Fecha de cosecha: ${fCorta(s.an.fechaCosecha)} · peso a cosecha ${fmt(s.an.pesoProy)} g${conDiam()?` · diámetro a cosecha ${fmt(s.an.diamProy)} mm`:''}` : 'Sin fecha de cosecha: se usa el peso actual';
    fila++;
    const enc = ['', ...s.xs.map(x=>fCorta(x.m.fecha))];
    const hr = ws.getRow(fila); hr.values = enc; hr.eachCell((c,i)=>{ if(i>1) estiloEnc(c); }); fila++;
    metricas.forEach(([lbl, fn, fm])=>{ const r = ws.getRow(fila); r.values = [lbl, ...s.xs.map(fn)]; if(fm) for(let i=2;i<=s.xs.length+1;i++) r.getCell(i).numFmt = fm; fila++; });
    fila++;
  });
  ws.getColumn(1).width = 26; for(let i=2;i<=30;i++) ws.getColumn(i).width = 12;

  // 3. Comparativo por fecha y por semana (productores lado a lado)
  ws = hoja('Comparativo', 'Comparativo entre productores');
  fila = 4;
  const bloques = [
    ...[...new Set(sel.map(m=>m.fecha))].sort().map(f=>({titulo:'Fecha '+fCorta(f), modo:'fecha', valor:f})),
    ...[...new Set(sel.map(m=>claveSemana(m.fecha)))].sort().map(s=>({titulo:etiquetaSemana(s)+' (última medición de cada productor en la semana)', modo:'semana', valor:s}))
  ];
  for(const b of bloques){
    const fs = (await seriesComparables(todas, b.modo, b.valor)).filter(f=>claves.includes(f.c.id+'|'+f.sector));
    if(!fs.length) continue;
    ws.getCell(fila,1).value = b.titulo; ws.getCell(fila,1).font = {bold:true, size:12, color:{argb:MAG}}; fila++;
    const hr = ws.getRow(fila); hr.values = ['', ...fs.map(f=>nombreSerie(f.c, f.sector))]; hr.height = 30; hr.eachCell((c,i)=>{ if(i>1) estiloEnc(c); }); fila++;
    const mets = [['Fecha medición', f=>fCorta(f.x.m.fecha)], ...metricas.map(([l,fn,fm])=>[l, f=>fn(f.x), fm]),
      ['Fecha de cosecha', f=>f.an.fechaCosecha?fCorta(f.an.fechaCosecha):'—'], ['Peso a cosecha (g)', f=>f.an.fechaCosecha?r1(f.an.pesoProy):null]];
    mets.forEach(([lbl, fn, fm])=>{ const r = ws.getRow(fila); r.values = [lbl, ...fs.map(fn)]; if(fm) for(let i=2;i<=fs.length+1;i++) r.getCell(i).numFmt = fm; fila++; });
    fila++;
  }
  ws.getColumn(1).width = 30; for(let i=2;i<=20;i++) ws.getColumn(i).width = 22;

  // 4. Curvas de calibre
  if(hayCalibres()){
  ws = hoja('Curvas calibre', 'Curva de calibres por medición (% de frutos)');
  const filasCur = [];
  series.forEach(s=>{
    s.xs.forEach(x=> filasCur.push([fechaX(x.m.fecha), s.c?.productor||'', s.c?.nombre||'', s.sec||'', 'Medición', x.s.nPeso, ...ks.map(k=>x.s.nPeso?x.s.curva.pct[k]:null)]));
    if(s.an.proyectados.length && s.an.fechaCosecha) filasCur.push([fechaX(s.an.fechaCosecha), s.c?.productor||'', s.c?.nombre||'', s.sec||'', 'Proyectado a cosecha', s.an.proyectados.length, ...ks.map(k=>s.an.curvaProy.pct[k])]);
  });
  const fmtCur = {1:'dd-mm-yyyy'}; ks.forEach((k,i)=>fmtCur[7+i]='0%');
  tabla(ws, 4, ['Fecha','Productor','Cuartel','Sector','Tipo','N° frutos', ...ks.map(k=>'Cal. '+k)], filasCur, fmtCur);
  ws.views=[{state:'frozen', ySplit:4, xSplit:4}];
  }

  // 5. Proyección y kg
  ws = hoja('Proyección y kg', 'Proyección a cosecha y kilos por calibre');
  const filasPro = series.map(s=>[s.c?.productor||'', s.c?.nombre||'', s.sec||'', s.an.ms.length?fechaX(s.an.ms[s.an.ms.length-1].m.fecha):null,
    r1(s.an.pesoActual), r2(s.an.gan), s.an.ganFuente, r1(s.an.diamActual), r2(s.an.ganD),
    s.an.fechaCosecha?fechaX(s.an.fechaCosecha):null, s.an.fechaCosecha?Math.round(s.an.diasProy):null, s.an.fechaCosecha?r1(s.an.pesoProy):null, s.an.fechaCosecha?r1(s.an.diamProy):null]);
  fila = tabla(ws, 4, ['Productor','Cuartel','Sector','Última medición','Peso actual (g)','Ganancia (g/día)','Origen ganancia','Diámetro actual (mm)','Ganancia (mm/día)','Fecha de cosecha','Días hasta cosecha','Peso a cosecha (g)','Diámetro a cosecha (mm)'], filasPro, {4:'dd-mm-yyyy',10:'dd-mm-yyyy'});
  fila += 2;
  const filasKg = [];
  for(const cid of [...new Set(series.map(s=>s.cid))]){
    const c = cs.find(x=>x.id===cid); if(!c) continue;
    const e = await estimarKg(c, series.filter(s=>s.cid===cid));
    filasKg.push([c.productor||'', c.nombre, e.fuente==='conteo'?'Conteo de frutos (app)':'Bins a mano', e.conteo?r1(e.conteo.fpp):null, e.dens, num(e.ha), r1(e.pesoProy),
      e.kgHa===null?null:Math.round(e.kgHa), e.kgTot===null?null:Math.round(e.kgTot), e.bins===null?null:Math.round(e.bins*10)/10, ...ks.map(k=>e.kgCal[k]===null?null:Math.round(e.kgCal[k]))]);
  }
  ws.getCell(fila,1).value = `Kilos estimados (bins de ${CFG.kgBin} kg)`; ws.getCell(fila,1).font = {bold:true, size:12, color:{argb:MAG}}; fila++;
  tabla(ws, fila, ['Productor','Cuartel','Fuente kg','Frutos/planta','pl/ha','ha','Peso usado (g)','kg/ha','kg totales','Bins', ...ks.map(k=>'kg cal. '+k)], filasKg, {8:'#,##0',9:'#,##0'});

  // 6. Datos fruto a fruto
  ws = hoja('Fruto a fruto', 'Datos ingresados fruto a fruto');
  const filasFr = [];
  sel.slice().sort((a,b)=>a.fecha.localeCompare(b.fecha) || (a.productor||'').localeCompare(b.productor||'')).forEach(m=>{
    (m.frutos||[]).forEach((f,i)=>{ if(!Object.values(f).some(x=>x!==null && x!=='')) return;
      if(num(f.peso)===null && num(f.diam)===null) return;
      filasFr.push([fechaX(m.fecha), m.productor||'', m.cuartelNombre||'', m.sector||'', i+1, num(f.peso), ...(hayCalibres()?[num(f.peso)===null?'':calibreDe(num(f.peso))]:[]), num(f.diam)]); });
  });
  tabla(ws, 4, ['Fecha','Productor','Cuartel','Sector','N° fruto','Peso (g)', ...(hayCalibres()?['Calibre']:[]), 'Diámetro (mm)'], filasFr, {1:'dd-mm-yyyy'});
  ws.views=[{state:'frozen', ySplit:4}];

  // 7. Parámetros usados
  ws = hoja('Parámetros', 'Parámetros usados en el cálculo');
  fila = tabla(ws, 4, ['Parámetro','Valor'], [
    ['kg por bin', CFG.kgBin], ['Ganancia de peso por defecto (g/día)', CFG.ganDef],
    ['Caja de referencia (kg)', CFG.cajaRefKg], ['Frutos sugeridos por medición', CFG.frutosSugeridos]]);
  fila += 2;
  if(hayCalibres()) tabla(ws, fila, ['Calibre','Peso mín (g)','Peso máx (g)',`Peso teórico (caja ${CFG.cajaRefKg} kg)`,'Mín − teórico','Máx − teórico'],
    CFG.calibres.map(c=>{ const t = Number(c.cal) ? Math.round(CFG.cajaRefKg*1000/Number(c.cal)) : null; return [c.cal, c.min, c.max, t, t===null?null:c.min-t, t===null?null:c.max-t]; }));

  const nombre = `mediciones_${ESP}_` + ($('expDia').value || $('expSemana').value || fechaLocalHoy()) + '.xlsx';
  const blob = new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 2000);
}

/* ---------- CONFIGURACIÓN ---------- */
const CAMPOS_CFG = [
  ['kgBin','kg por bin'], ['ganDef','Ganancia de peso por defecto (g/día) · si hay una sola medición'],
  ['cajaRefKg','Caja de referencia (kg)'], ['frutosSugeridos','Frutos sugeridos por medición']
];
function renderConfig(){
  $('cfgCampos').innerHTML = CAMPOS_CFG.map(([k,l])=>`<div class="field"><label>${l}</label><input type="number" step="any" id="cfg-${k}" value="${CFG[k]}"></div>`).join('') +
'';
  $('cfgTituloCal').textContent = ESP==='pera' ? "Tabla de calibres Packham's (por peso)" : `Tabla de calibres ${SP().plural} (por peso) · opcional`;
  pintarTablaCalibres();
  ['cajaRefKg'].forEach(k=> $('cfg-'+k).addEventListener('input', pintarTablaCalibres));
}
function leerCalibresForm(){
  return [...document.querySelectorAll('#cfgCalibres tbody tr')].map(tr=>({cal: tr.querySelector('[data-k=cal]').value.trim(), min: num(tr.querySelector('[data-k=min]').value), max: num(tr.querySelector('[data-k=max]').value)}))
    .filter(c=>c.cal && c.min!==null && c.max!==null);
}
function pintarTablaCalibres(lista){
  const cals = lista || (document.querySelector('#cfgCalibres tbody') ? leerCalibresForm() : CFG.calibres);
  const caja = num($('cfg-cajaRefKg')?.value) || CFG.cajaRefKg;
  $('cfgCalibres').innerHTML = '<table><thead><tr><th>Calibre</th><th>Peso mín (g)</th><th>Peso máx (g)</th><th>Peso teórico</th><th>Mín − teórico</th><th>Máx − teórico</th><th></th></tr></thead><tbody>' +
    cals.map((c,i)=>{ const t = Number(c.cal) ? Math.round(caja*1000/Number(c.cal)) : null;
      return `<tr><td><input data-k="cal" value="${esc(c.cal)}" style="max-width:80px;"></td><td><input data-k="min" type="number" value="${c.min}" style="max-width:100px;"></td><td><input data-k="max" type="number" value="${c.max}" style="max-width:100px;"></td>
      <td>${t??'—'}</td><td>${t===null?'—':c.min-t}</td><td>${t===null?'—':c.max-t}</td><td><button class="icon-del" onclick="quitarCalibre(${i})">quitar</button></td></tr>`; }).join('') + '</tbody></table>' +
    `<p class="sub" style="margin-top:6px;">Sobre: más de ${cals.length?Math.max(...cals.map(c=>c.max)):'—'} g · Pre: menos de ${cals.length?Math.min(...cals.map(c=>c.min)):'—'} g. La fruta se clasifica solo por estos rangos de peso; la caja de referencia sirve para comparar.${ESP!=='pera'?' Si la dejas vacía, se estiman solo los kilos (sin curva de calibres).':''}</p>`;
  document.querySelectorAll('#cfgCalibres input').forEach(i=>i.addEventListener('change', ()=>pintarTablaCalibres()));
}
window.quitarCalibre = i=>{ const l = leerCalibresForm(); l.splice(i,1); pintarTablaCalibres(l); };
function initConfig(){
  $('btnAgregarCalibre').addEventListener('click', ()=>{ const l = leerCalibresForm(); l.push({cal:'', min:0, max:0}); pintarTablaCalibres(l.map(c=>({...c}))); });
  $('btnRestaurarCfg').addEventListener('click', ()=>{ if(!confirm(ESP==='pera'?'¿Volver a los valores originales (tabla de tu planilla, 450 kg/bin, caja 18 kg)?':'¿Volver a los valores originales?')) return; CFG = cfgDefDe(ESP); renderConfig(); });
  $('btnGuardarCfg').addEventListener('click', async ()=>{
    const nuevo = {...CFG};
    CAMPOS_CFG.forEach(([k])=>{ const v = num($('cfg-'+k).value); if(v!==null) nuevo[k] = v; });
    nuevo.calibres = leerCalibresForm().sort((a,b)=>b.min-a.min);
    if(ESP==='pera' && !nuevo.calibres.length){ alert('La tabla de calibres de pera no puede quedar vacía.'); return; }
    nuevo.actualizadoEn = new Date().toISOString(); nuevo.actualizadoPor = correoActual;
    if(await escrituraOffline(()=>db.collection(COL_CONFIG).doc(ESP).set(nuevo))){ CFG = nuevo; alert('Configuración guardada.'); renderConfig(); }
    else alert('No se pudo guardar.');
  });
}

/* ---------- arranque ---------- */
function initModuloEstimacion(){
  initEstimacion(); initEditorMed(); initConfig();
  $('btnExportarMed').addEventListener('click', exportarMedicionesPera);
  $('btnLimpiarFiltrosExp').addEventListener('click', ()=>{ $('expSemana').value=''; $('expDia').value=''; $('expDesde').value=''; $('expHasta').value=''; });
  $('btnTodosProd').addEventListener('click', ()=>document.querySelectorAll('#expProductores input').forEach(i=>i.checked=true));
  $('btnNingunProd').addEventListener('click', ()=>document.querySelectorAll('#expProductores input').forEach(i=>i.checked=false));
}
