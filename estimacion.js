// =====================================================================
//  ESTIMACIÓN PERA · solo admin.html
//  Mediciones de peso y presión (fecha libre), evolución, inicio de cosecha,
//  peso proyectado, curva de calibres, kg/ha, bins y Excel.
//  Colecciones: medicionesPera, estimacionesPera, configFrutos/pera
// =====================================================================

const COL_MED_PERA = 'medicionesPera';
const COL_EST_PERA = 'estimacionesPera';
const COL_CONFIG   = 'configFrutos';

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

/* ---------------- cálculos ---------------- */
function presionFruto(fr){ const c=[num(fr.c1),num(fr.c2)].filter(v=>v!==null); return c.length ? prom(c) : null; }
function etiquetasCalibre(){ return ['Sobre', ...CFG.calibres.map(c=>c.cal), 'Pre']; }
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
  const pres = frutos.map(presionFruto).filter(v=>v!==null);
  const brix = frutos.map(f=>num(f.brix)).filter(v=>v!==null);
  const colores = {}; frutos.forEach(f=>{ const c = (f.color||'').trim(); if(c) colores[c]=(colores[c]||0)+1; });
  const nP = pres.length;
  return {
    nPeso: pesos.length, pesoProm: prom(pesos), pesoMed: mediana(pesos), pesoMin: pesos.length?Math.min(...pesos):null, pesoMax: pesos.length?Math.max(...pesos):null, pesoDE: desv(pesos),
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
function analizarSerie(meds){
  const ms = [...meds].sort((a,b)=>a.fecha.localeCompare(b.fecha)).map(m=>({m, s: statsMedicion(m)}));
  ms.forEach((x,i)=>{
    x.gan = null; x.perd = null;
    if(i>0){
      const prev = ms[i-1], d = diasEntre(prev.m.fecha, x.m.fecha);
      if(d>0){
        if(x.s.pesoProm!==null && prev.s.pesoProm!==null) x.gan = (x.s.pesoProm - prev.s.pesoProm)/d;
        if(x.s.presProm!==null && prev.s.presProm!==null) x.perd = (prev.s.presProm - x.s.presProm)/d;
      }
    }
  });
  // tasas: tendencia (regresión lineal) de TODAS las mediciones de la serie; cada fecha es una muestra
  // distinta de frutos, así que un solo intervalo puede saltar mucho. Con una sola medición: valores por defecto.
  const pendiente = pts => { if(pts.length<2) return null; const mx=prom(pts.map(p=>p[0])), my=prom(pts.map(p=>p[1]));
    const sxx = pts.reduce((s,p)=>s+(p[0]-mx)**2,0); return sxx ? pts.reduce((s,p)=>s+(p[0]-mx)*(p[1]-my),0)/sxx : null; };
  const f0 = ms.length ? ms[0].m.fecha : null;
  const pg = pendiente(ms.filter(x=>x.s.pesoProm!==null).map(x=>[diasEntre(f0,x.m.fecha), x.s.pesoProm]));
  const pp = pendiente(ms.filter(x=>x.s.presProm!==null).map(x=>[diasEntre(f0,x.m.fecha), x.s.presProm]));
  const gan = pg!==null ? pg : CFG.ganDef;
  const perd = (pp!==null && pp<0) ? -pp : CFG.perdDef;
  const ganFuente = pg!==null ? 'tendencia' : 'por defecto';
  const perdFuente = (pp!==null && pp<0) ? 'tendencia' : 'por defecto';
  // última medición con presión → inicio de cosecha
  const ultPres = [...ms].reverse().find(x=>x.s.presProm!==null);
  const ultPeso = [...ms].reverse().find(x=>x.s.nPeso>0);
  let inicio = null, inicioNota = '';
  if(ultPres && perd>0){
    const p = ultPres.s.presProm;
    if(p > CFG.umbralInicio){ inicio = sumarDias(ultPres.m.fecha, (p-CFG.umbralInicio)/perd); }
    else {
      // ya bajó del umbral: fecha en que lo cruzó, interpolando entre las dos mediciones que lo encierran
      const cp = ms.filter(x=>x.s.presProm!==null);
      const k = cp.findIndex(x=>x.s.presProm<=CFG.umbralInicio);
      if(k>0){ const a = cp[k-1], b = cp[k], d = diasEntre(a.m.fecha, b.m.fecha);
        inicio = sumarDias(a.m.fecha, d*(a.s.presProm-CFG.umbralInicio)/(a.s.presProm-b.s.presProm)); }
      else inicio = cp[0].m.fecha;
      inicioNota = 'la presión ya cruzó el umbral; la fecha es cuando lo cruzó según las mediciones';
    }
  }
  const ventana = perd>0 ? (CFG.umbralInicio - CFG.umbralFin)/perd : null;
  // peso proyectado: últimas 3 mediciones con peso, promedio posición por posición + ganancia × días hasta inicio
  let proyectados = [], diasProy = null;
  if(ultPeso){
    const ultimas = ms.filter(x=>x.s.nPeso>0).slice(-3);
    const N = ultPeso.s.nPeso;
    const matrices = ultimas.map(x=>remuestrear([...x.s.pesos].sort((a,b)=>b-a), N));
    const base = Array.from({length:N},(_,i)=>prom(matrices.map(mm=>mm[i])));
    const fechaBase = ultPeso.m.fecha;
    diasProy = inicio ? Math.max(0, diasEntre(fechaBase, inicio)) : 0;
    proyectados = base.map(w=> w + gan*diasProy);
  }
  return {ms, gan, perd, ganFuente, perdFuente, inicio, inicioNota, ventana, proyectados, diasProy,
          pesoProy: prom(proyectados), curvaProy: curvaCalibres(proyectados)};
}

/* ---------------- datos ---------------- */
let cacheMed = null;
async function listMediciones(force){
  if(cacheMed && !force) return cacheMed;
  try{ const s = await db.collection(COL_MED_PERA).get(); cacheMed = s.docs.map(d=>d.data()); }
  catch(e){ console.error(e); alert('No se pudieron leer las mediciones. ¿Están publicadas las reglas nuevas de Firestore?'); cacheMed = []; }
  return cacheMed;
}
async function cargarConfig(){
  try{ const d = await db.collection(COL_CONFIG).doc('pera').get(); if(d.exists) CFG = {...JSON.parse(JSON.stringify(CFG_PERA_DEF)), ...d.data()}; }catch(e){}
}
async function getEstimacion(cuartelId){
  try{ const d = await db.collection(COL_EST_PERA).doc(cuartelId).get(); return d.exists ? d.data() : null; }catch(e){ return null; }
}
async function cuartelesPera(){ return (await listCuarteles(true)).filter(c=>c.especie==='pera').sort((a,b)=>((a.productor||'')+a.nombre).localeCompare((b.productor||'')+b.nombre)); }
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
async function abrirEstimacion(){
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
  if(!cs.length){ $('medLista').innerHTML = '<div class="empty">No hay cuarteles de pera. Créalos en la pestaña Cuarteles.</div>'; return; }
  $('medCuartel').onchange = ()=>{ cerrarEditor(); dibujarListaMed(); };
  await dibujarListaMed();
}
async function dibujarListaMed(){
  const cid = $('medCuartel').value;
  if(!cid){ $('medLista').innerHTML = '<div class="empty">Elige un productor o cuartel para ver y cargar sus mediciones.</div>'; $('btnNuevaMed').style.display='none'; return; }
  $('btnNuevaMed').style.display='';
  const ms = (await listMediciones(true)).filter(m=>m.cuartelId===cid).sort((a,b)=>b.fecha.localeCompare(a.fecha) || (a.sector||'').localeCompare(b.sector||''));
  if(!ms.length){ $('medLista').innerHTML = '<div class="empty">Este cuartel aún no tiene mediciones.</div>'; return; }
  $('medLista').innerHTML = '<table><thead><tr><th>Fecha</th><th>Sector</th><th>Con peso</th><th>Con presión</th><th>Peso prom.</th><th>Presión prom.</th><th></th></tr></thead><tbody>' +
    ms.map(m=>{ const s = statsMedicion(m); return `<tr><td class="txt">${fCorta(m.fecha)}</td><td class="txt">${esc(m.sector||'—')}</td><td>${s.nPeso}</td><td>${s.nPres}</td><td>${fmt(s.pesoProm)} g</td><td>${fmt(s.presProm,2)} Lb</td>
      <td style="white-space:nowrap;"><button class="icon-edit" onclick="abrirMedicion('${m.id}')">abrir</button><button class="icon-del" onclick="borrarMedicion('${m.id}')">borrar</button></td></tr>`; }).join('') + '</tbody></table>';
}
async function nuevaMedicion(){
  const c = await getCuartel($('medCuartel').value); if(!c) return;
  medActual = {
    id: nuevoId('mp'), especie:'pera', cuartelId:c.id, productor:c.productor||'', cuartelNombre:c.nombre, variedad:c.variedad,
    sector: sectoresDe(c)[0] || '', fecha: fechaLocalHoy(), temporada: temporadaDesdeFecha(fechaLocalHoy()),
    usaBrix: !!CFG.brixDef, usaColor: !!CFG.colorDef,
    frutos: Array.from({length: CFG.frutosSugeridos||30}, ()=>({})),
    creadoPor: correoActual, creadoEn: new Date().toISOString()
  };
  await pintarEditor(c, true);
}
window.abrirMedicion = async id=>{
  const m = (await listMediciones()).find(x=>x.id===id); if(!m) return;
  medActual = JSON.parse(JSON.stringify(m));
  const sug = CFG.frutosSugeridos||30;
  while(medActual.frutos.length < sug) medActual.frutos.push({});
  await pintarEditor(await getCuartel(m.cuartelId), false);
};
window.borrarMedicion = async id=>{
  const m = (await listMediciones()).find(x=>x.id===id); if(!m) return;
  if(!confirm(`¿Borrar la medición del ${fCorta(m.fecha)}${m.sector?' ('+m.sector+')':''}? No se puede deshacer.`)) return;
  await escrituraOffline(()=>db.collection(COL_MED_PERA).doc(id).delete());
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
  $('medUsaBrix').checked = !!medActual.usaBrix;
  $('medUsaColor').checked = !!medActual.usaColor;
  pintarTablaMed();
  $('medEditor').scrollIntoView({behavior:'smooth', block:'start'});
  if(nueva) setTimeout(()=>{ const i = document.querySelector('#medTabla input[data-col="peso"]'); if(i) i.focus(); }, 300);
}
const COLS_BASE = [{k:'peso', lbl:'Peso (g)'}, {k:'c1', lbl:'Cara 1 (Lb)'}, {k:'c2', lbl:'Cara 2 (Lb)'}];
function columnasMed(){ return [...COLS_BASE, ...(medActual.usaBrix?[{k:'brix', lbl:'°Brix'}]:[]), ...(medActual.usaColor?[{k:'color', lbl:'Color fondo', texto:true}]:[])]; }
function pintarTablaMed(){
  const cols = columnasMed();
  $('medTabla').innerHTML = '<table class="tabla-med"><thead><tr><th>N°</th>' + cols.map(c=>`<th>${c.lbl}</th>`).join('') + '<th>Presión</th></tr></thead><tbody>' +
    medActual.frutos.map((f,i)=>`<tr><td>${i+1}</td>` + cols.map(c=>`<td><input data-row="${i}" data-col="${c.k}" ${c.texto?'type="text"':'type="number" step="any" inputmode="decimal"'} value="${f[c.k]??''}"></td>`).join('') +
      `<td class="pres-calc" id="pc-${i}">${presionFruto(f)===null?'':fmt(presionFruto(f),2)}</td></tr>`).join('') + '</tbody></table>';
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
  if(k==='c1'||k==='c2'){ const p = presionFruto(medActual.frutos[i]); $('pc-'+i).textContent = p===null?'':fmt(p,2); }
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
  const s = statsMedicion(medActual), sug = CFG.frutosSugeridos||30;
  $('medContador').innerHTML = `<b>${s.nPeso}</b> con peso · <b>${s.nPres}</b> con presión <span style="color:var(--muted)">(sugerido: mínimo ${sug} frutos)</span>` +
    (s.nPeso && s.nPeso < sug ? ` <span class="pend">faltan ${sug-s.nPeso} pesos para el mínimo</span>` : '');
  $('medResumen').innerHTML = `
    <div class="box"><div class="v">${fmt(s.pesoProm)}</div><div class="l">peso prom. (g)</div></div>
    <div class="box"><div class="v">${fmt(s.pesoMed)}</div><div class="l">mediana (g)</div></div>
    <div class="box"><div class="v">${s.pesoMin===null?'—':fmt(s.pesoMin,0)+'–'+fmt(s.pesoMax,0)}</div><div class="l">mín – máx (g)</div></div>
    <div class="box"><div class="v">${fmt(s.presProm,2)}</div><div class="l">presión prom. (Lb)</div></div>
    <div class="box"><div class="v">${pctTxt(s.pAlta)}</div><div class="l">alta &gt;${CFG.presAlta}</div></div>
    <div class="box"><div class="v">${pctTxt(s.pOptA===null?null:s.pOptA+s.pOptB)}</div><div class="l">óptima ${CFG.presBaja}–${CFG.presAlta}</div></div>
    ${medActual.usaBrix?`<div class="box"><div class="v">${fmt(s.brixProm)}</div><div class="l">°Brix prom.</div></div>`:''}`;
  $('medCurva').innerHTML = s.nPeso ? barrasCurva(s.curva) : '';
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
  const ok = await escrituraOffline(()=>db.collection(COL_MED_PERA).doc(doc.id).set(doc));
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
  $('medUsaBrix').addEventListener('change', ()=>{ medActual.usaBrix = $('medUsaBrix').checked; pintarTablaMed(); programarGuardado(); });
  $('medUsaColor').addEventListener('change', ()=>{ medActual.usaColor = $('medUsaColor').checked; pintarTablaMed(); programarGuardado(); });
}

/* ---------- ANÁLISIS POR CUARTEL ---------- */
async function seriesDeCuartel(c, meds){
  const ms = meds.filter(m=>m.cuartelId===c.id);
  const sectores = [...new Set(ms.map(m=>m.sector||''))].sort();
  return sectores.map(sec=>({sector: sec, an: analizarSerie(ms.filter(m=>(m.sector||'')===sec))}));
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
  const fila = (lbl, fn, cls) => `<tr><td class="txt"${cls?` style="${cls}"`:''}>${lbl}</td>` + fs.map(x=>`<td>${fn(x)}</td>`).join('') + '</tr>';
  return '<div class="scroll-x"><table><thead><tr><th></th>' + fs.map(x=>`<th>${fMini(x.m.fecha)}</th>`).join('') + '</tr></thead><tbody>' +
    fila('Frutos con peso', x=>x.s.nPeso) +
    fila('Peso promedio (g)', x=>`<b>${fmt(x.s.pesoProm)}</b>`) +
    fila('Mediana (g)', x=>fmt(x.s.pesoMed)) +
    fila('Mínimo (g)', x=>fmt(x.s.pesoMin,0)) +
    fila('Ganancia (g/día)', x=>x.gan===null?'—':fmt(x.gan,2)) +
    fila('Frutos con presión', x=>x.s.nPres) +
    fila('Presión promedio (Lb)', x=>`<b>${fmt(x.s.presProm,2)}</b>`) +
    fila('Pérdida (Lb/día)', x=>x.perd===null?'—':fmt(x.perd,2)) +
    fila(`Alta (&gt;${CFG.presAlta} Lb)`, x=>pctTxt(x.s.pAlta)) +
    fila(`Óptima (${CFG.presOptima}–${CFG.presAlta} Lb)`, x=>pctTxt(x.s.pOptA)) +
    fila(`Óptima (${CFG.presBaja}–${CFG.presOptima} Lb)`, x=>pctTxt(x.s.pOptB)) +
    fila(`Baja (≤${CFG.presBaja} Lb)`, x=>pctTxt(x.s.pBaja)) +
    (fs.some(x=>x.s.nBrix)? fila('°Brix promedio', x=>fmt(x.s.brixProm)) : '') +
    '</tbody></table></div>';
}
function tablaCurvas(an){
  const ks = etiquetasCalibre();
  return '<div class="scroll-x"><table><thead><tr><th>Calibre</th>' + an.ms.map(x=>`<th>${fMini(x.m.fecha)}</th>`).join('') + '<th style="background:#FDEEF5;color:var(--cherry)">Proyectado</th></tr></thead><tbody>' +
    ks.map(k=>`<tr><td class="txt"><b>${k}</b></td>` + an.ms.map(x=>`<td>${x.s.nPeso?pctTxt(x.s.curva.pct[k]):'—'}</td>`).join('') + `<td style="background:#FDEEF5"><b>${an.proyectados.length?pctTxt(an.curvaProy.pct[k]):'—'}</b></td></tr>`).join('') +
    '</tbody></table></div>';
}
function cajaProyeccion(an){
  return `<div class="summary-strip">
    <div class="box big"><div class="v" style="font-size:24px;">${an.inicio?fCorta(an.inicio):'—'}</div><div class="l">inicio de cosecha (${CFG.umbralInicio} Lb)</div></div>
    <div class="box"><div class="v">${an.ventana===null?'—':fmt(an.ventana,0)}</div><div class="l">días de ventana (hasta ${CFG.umbralFin} Lb)</div></div>
    <div class="box"><div class="v">${fmt(an.perd,2)}</div><div class="l">pérdida Lb/día (${an.perdFuente})</div></div>
    <div class="box"><div class="v">${fmt(an.gan,2)}</div><div class="l">ganancia g/día (${an.ganFuente})</div></div>
    <div class="box"><div class="v">${fmt(an.pesoProy)}</div><div class="l">peso proyectado (g)</div></div>
  </div>${an.inicioNota?`<p class="sub">Nota: ${an.inicioNota}.</p>`:''}`;
}
async function dibujarAnalisis(){
  const c = await getCuartel($('anCuartel').value);
  if(!c){ $('anContenido').innerHTML = '<div class="empty">Elige un productor o cuartel.</div>'; return; }
  const meds = await listMediciones();
  const series = await seriesDeCuartel(c, meds);
  if(!series.length){ $('anContenido').innerHTML = '<div class="empty">Este cuartel aún no tiene mediciones.</div>'; return; }
  let h = '';
  series.forEach(s=>{
    h += `<div class="card" style="padding:16px;"><h2 style="font-size:17px;">${esc(nombreSerie(c, s.sector))}</h2>
      <p class="sub">${s.an.ms.length} medición(es) · última: ${fCorta(s.an.ms[s.an.ms.length-1].m.fecha)} · ganancia y pérdida = tendencia de todas las mediciones (la fila por fecha muestra cada intervalo)</p>
      ${cajaProyeccion(s.an)}
      <h3 class="h3sec">Evolución</h3>${tablaEvolucion(s.an)}
      <h3 class="h3sec">Curva de calibres (% de frutos)</h3>${barrasCurva(s.an.curvaProy)}<p class="sub" style="text-align:center;margin-top:2px;">Curva proyectada al inicio de cosecha</p>${tablaCurvas(s.an)}</div>`;
  });
  const e = await estimarKg(c, series);
  h += `<div class="card" style="padding:16px;border:2px solid var(--cherry);"><h2 style="font-size:17px;">Estimación de kilos · ${esc(nombreCuartel(c))}</h2>
    <p class="sub">${series.length>1?'Junta los sectores del cuartel. ':''}Peso proyectado ${fmt(e.pesoProy)} g · ${e.ha||'?'} ha · ${e.dens||'?'} pl/ha</p>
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
    ${e.kgTot===null?'':'<div class="scroll-x"><table><thead><tr><th>Calibre</th><th>% frutos</th><th>kg</th></tr></thead><tbody>' +
      etiquetasCalibre().map(k=>`<tr><td class="txt"><b>${k}</b></td><td>${pctTxt(e.curva.pct[k])}</td><td>${fmt(e.kgCal[k],0)}</td></tr>`).join('') + '</tbody></table></div>'}
  </div>`;
  $('anContenido').innerHTML = h;
  document.querySelectorAll('input[name=fuenteKg]').forEach(r=>r.addEventListener('change', async ()=>{
    await escrituraOffline(()=>db.collection(COL_EST_PERA).doc(c.id).set({cuartelId:c.id, fuente:r.value, actualizadoEn:new Date().toISOString()},{merge:true}));
    dibujarAnalisis();
  }));
  const bm = $('binsManual');
  if(bm) bm.addEventListener('change', async ()=>{
    await escrituraOffline(()=>db.collection(COL_EST_PERA).doc(c.id).set({cuartelId:c.id, binsManual: num(bm.value), actualizadoEn:new Date().toISOString()},{merge:true}));
    dibujarAnalisis();
  });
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
      const an = analizarSerie(deSerie.filter(m=>m.fecha<=elegida.fecha));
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
    fila('Mediana (g)', f=>fmt(f.x.s.pesoMed)) +
    fila('Ganancia (g/día)', f=>f.x.gan===null?'—':fmt(f.x.gan,2)) +
    fila('Presión promedio (Lb)', f=>`<b>${fmt(f.x.s.presProm,2)}</b>`) +
    fila('Pérdida (Lb/día)', f=>f.x.perd===null?'—':fmt(f.x.perd,2)) +
    fila(`Alta (&gt;${CFG.presAlta} Lb)`, f=>pctTxt(f.x.s.pAlta)) +
    fila(`Óptima (${CFG.presBaja}–${CFG.presAlta} Lb)`, f=>pctTxt(f.x.s.pOptA===null?null:f.x.s.pOptA+f.x.s.pOptB)) +
    fila(`Baja (≤${CFG.presBaja} Lb)`, f=>pctTxt(f.x.s.pBaja)) +
    fila('Inicio cosecha proyectado', f=>`<b>${f.an.inicio?fCorta(f.an.inicio):'—'}</b>`) +
    fila('Peso proyectado (g)', f=>fmt(f.an.pesoProy)) +
    etiquetasCalibre().map(k=>fila(`Calibre ${k}`, f=>f.x.s.nPeso?pctTxt(f.x.s.curva.pct[k]):'—')).join('') +
    '</tbody></table>';
}

/* ---------- EXPORTAR ---------- */
async function renderExportar(){
  const cs = await cuartelesPera();
  const meds = await listMediciones(true);
  $('expProductores').innerHTML = cs.length ? cs.map(c=>`<label class="chk"><input type="checkbox" value="${c.id}" checked> ${esc(nombreCuartel(c))} <span style="color:var(--muted)">(${meds.filter(m=>m.cuartelId===c.id).length})</span></label>`).join('') : '<div class="empty">Sin cuarteles de pera.</div>';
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
  const ks = etiquetasCalibre();
  // series con la historia COMPLETA hasta la última fecha filtrada (así la ganancia y la proyección son correctas)
  const claves = [...new Set(sel.map(m=>m.cuartelId+'|'+(m.sector||'')))];
  const series = claves.map(k=>{
    const [cid, sec] = k.split('|'); const c = cs.find(x=>x.id===cid);
    const hasta = sel.filter(m=>m.cuartelId===cid && (m.sector||'')===sec).map(m=>m.fecha).sort().pop();
    const an = analizarSerie(todas.filter(m=>m.cuartelId===cid && (m.sector||'')===sec && m.fecha<=hasta));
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
  function tabla(ws, filaIni, encabezados, filas, formatos){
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
  let ws = hoja('Resumen', 'Mediciones de pera · resumen');
  ws.getCell('A3').value = filtrosTxt; ws.getCell('A3').font = {italic:true, color:{argb:'FF7A6B76'}};
  const filasRes = [];
  series.forEach(s=> s.xs.forEach(x=> filasRes.push([fechaX(x.m.fecha), etiquetaSemana(claveSemana(x.m.fecha)), s.c?.productor||'', s.c?.nombre||'', s.sec||'',
    x.s.nPeso, r1(x.s.pesoProm), r1(x.s.pesoMed), x.s.pesoMin, x.s.pesoMax, r1(x.s.pesoDE), r2(x.gan),
    x.s.nPres, r2(x.s.presProm), r2(x.perd), x.s.pAlta, x.s.pOptA, x.s.pOptB, x.s.pBaja, r1(x.s.brixProm)])));
  filasRes.sort((a,b)=>a[0]-b[0] || String(a[2]).localeCompare(String(b[2])));
  tabla(ws, 5, ['Fecha','Semana','Productor','Cuartel','Sector','Frutos con peso','Peso prom. (g)','Mediana (g)','Mín (g)','Máx (g)','Desv. est. (g)','Ganancia (g/día)','Frutos con presión','Presión prom. (Lb)','Pérdida (Lb/día)',`Alta >${CFG.presAlta}`,`Óptima ${CFG.presOptima}-${CFG.presAlta}`,`Óptima ${CFG.presBaja}-${CFG.presOptima}`,`Baja ≤${CFG.presBaja}`,'°Brix prom.'],
    filasRes, {1:'dd-mm-yyyy',16:'0%',17:'0%',18:'0%',19:'0%'});
  ws.views=[{state:'frozen', ySplit:5, xSplit:3}];

  // 2. Evolución por productor (fechas en columnas, como la planilla)
  ws = hoja('Evolución', 'Evolución por productor');
  let fila = 4;
  const metricas = [
    ['Frutos con peso', x=>x.s.nPeso], ['Peso promedio (g)', x=>r1(x.s.pesoProm)], ['Mediana (g)', x=>r1(x.s.pesoMed)], ['Mínimo (g)', x=>x.s.pesoMin],
    ['Ganancia (g/día)', x=>r2(x.gan)], ['Frutos con presión', x=>x.s.nPres], ['Presión promedio (Lb)', x=>r2(x.s.presProm)], ['Pérdida (Lb/día)', x=>r2(x.perd)],
    [`Alta >${CFG.presAlta} Lb`, x=>x.s.pAlta, '0%'], [`Óptima ${CFG.presOptima}-${CFG.presAlta} Lb`, x=>x.s.pOptA, '0%'], [`Óptima ${CFG.presBaja}-${CFG.presOptima} Lb`, x=>x.s.pOptB, '0%'], [`Baja ≤${CFG.presBaja} Lb`, x=>x.s.pBaja, '0%'],
    ['°Brix promedio', x=>r1(x.s.brixProm)],
    ...ks.map(k=>[`Calibre ${k}`, x=>x.s.nPeso?x.s.curva.pct[k]:null, '0%'])
  ];
  series.forEach(s=>{
    ws.getCell(fila,1).value = nombreSerie(s.c, s.sec); ws.getCell(fila,1).font = {bold:true, size:12, color:{argb:MAG}};
    ws.getCell(fila,4).value = `Inicio cosecha proyectado: ${s.an.inicio?fCorta(s.an.inicio):'—'} · ventana ${s.an.ventana===null?'—':Math.round(s.an.ventana)} días · peso proyectado ${fmt(s.an.pesoProy)} g`;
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
      ['Inicio cosecha proyectado', f=>f.an.inicio?fCorta(f.an.inicio):'—'], ['Peso proyectado (g)', f=>r1(f.an.pesoProy)]];
    mets.forEach(([lbl, fn, fm])=>{ const r = ws.getRow(fila); r.values = [lbl, ...fs.map(fn)]; if(fm) for(let i=2;i<=fs.length+1;i++) r.getCell(i).numFmt = fm; fila++; });
    fila++;
  }
  ws.getColumn(1).width = 30; for(let i=2;i<=20;i++) ws.getColumn(i).width = 22;

  // 4. Curvas de calibre
  ws = hoja('Curvas calibre', 'Curva de calibres por medición (% de frutos)');
  const filasCur = [];
  series.forEach(s=>{
    s.xs.forEach(x=> filasCur.push([fechaX(x.m.fecha), s.c?.productor||'', s.c?.nombre||'', s.sec||'', 'Medición', x.s.nPeso, ...ks.map(k=>x.s.nPeso?x.s.curva.pct[k]:null)]));
    if(s.an.proyectados.length) filasCur.push([s.an.inicio?fechaX(s.an.inicio):null, s.c?.productor||'', s.c?.nombre||'', s.sec||'', 'Proyectado a cosecha', s.an.proyectados.length, ...ks.map(k=>s.an.curvaProy.pct[k])]);
  });
  const fmtCur = {1:'dd-mm-yyyy'}; ks.forEach((k,i)=>fmtCur[7+i]='0%');
  tabla(ws, 4, ['Fecha','Productor','Cuartel','Sector','Tipo','N° frutos', ...ks.map(k=>'Cal. '+k)], filasCur, fmtCur);
  ws.views=[{state:'frozen', ySplit:4, xSplit:4}];

  // 5. Proyección y kg
  ws = hoja('Proyección y kg', 'Proyección a cosecha y kilos por calibre');
  const filasPro = series.map(s=>[s.c?.productor||'', s.c?.nombre||'', s.sec||'', s.an.ms.length?fechaX(s.an.ms[s.an.ms.length-1].m.fecha):null,
    r2(s.an.gan), s.an.ganFuente, r2(s.an.perd), s.an.perdFuente, s.an.inicio?fechaX(s.an.inicio):null, s.an.ventana===null?null:Math.round(s.an.ventana), r1(s.an.pesoProy)]);
  fila = tabla(ws, 4, ['Productor','Cuartel','Sector','Última medición','Ganancia (g/día)','Origen ganancia','Pérdida (Lb/día)','Origen pérdida',`Inicio cosecha (${CFG.umbralInicio} Lb)`,`Días ventana (a ${CFG.umbralFin} Lb)`,'Peso proyectado (g)'], filasPro, {4:'dd-mm-yyyy',9:'dd-mm-yyyy'});
  fila += 2;
  const filasKg = [];
  for(const cid of [...new Set(series.map(s=>s.cid))]){
    const c = cs.find(x=>x.id===cid); if(!c) continue;
    const e = await estimarKg(c, series.filter(s=>s.cid===cid));
    filasKg.push([c.productor||'', c.nombre, e.fuente==='conteo'?'Conteo de frutos (app)':'Bins a mano', e.conteo?r1(e.conteo.fpp):null, e.dens, num(e.ha), r1(e.pesoProy),
      e.kgHa===null?null:Math.round(e.kgHa), e.kgTot===null?null:Math.round(e.kgTot), e.bins===null?null:Math.round(e.bins*10)/10, ...ks.map(k=>e.kgCal[k]===null?null:Math.round(e.kgCal[k]))]);
  }
  ws.getCell(fila,1).value = `Kilos estimados (bins de ${CFG.kgBin} kg)`; ws.getCell(fila,1).font = {bold:true, size:12, color:{argb:MAG}}; fila++;
  tabla(ws, fila, ['Productor','Cuartel','Fuente kg','Frutos/planta','pl/ha','ha','Peso proy. (g)','kg/ha','kg totales','Bins', ...ks.map(k=>'kg cal. '+k)], filasKg, {8:'#,##0',9:'#,##0'});

  // 6. Datos fruto a fruto
  ws = hoja('Fruto a fruto', 'Datos ingresados fruto a fruto');
  const filasFr = [];
  sel.slice().sort((a,b)=>a.fecha.localeCompare(b.fecha) || (a.productor||'').localeCompare(b.productor||'')).forEach(m=>{
    (m.frutos||[]).forEach((f,i)=>{ if(!Object.values(f).some(x=>x!==null && x!=='')) return;
      const p = presionFruto(f);
      filasFr.push([fechaX(m.fecha), m.productor||'', m.cuartelNombre||'', m.sector||'', i+1, num(f.peso), num(f.peso)===null?'':calibreDe(num(f.peso)), num(f.c1), num(f.c2), p===null?null:r2(p), num(f.brix), f.color||'']); });
  });
  tabla(ws, 4, ['Fecha','Productor','Cuartel','Sector','N° fruto','Peso (g)','Calibre','Cara 1 (Lb)','Cara 2 (Lb)','Presión (Lb)','°Brix','Color fondo'], filasFr, {1:'dd-mm-yyyy'});
  ws.views=[{state:'frozen', ySplit:4}];

  // 7. Parámetros usados
  ws = hoja('Parámetros', 'Parámetros usados en el cálculo');
  fila = tabla(ws, 4, ['Parámetro','Valor'], [
    ['Inicio de cosecha (Lb)', CFG.umbralInicio], ['Fin de ventana (Lb)', CFG.umbralFin], ['kg por bin', CFG.kgBin],
    ['Ganancia por defecto (g/día)', CFG.ganDef], ['Pérdida por defecto (Lb/día)', CFG.perdDef],
    ['Presión alta sobre (Lb)', CFG.presAlta], ['Presión óptima desde (Lb)', CFG.presOptima], ['Presión baja hasta (Lb)', CFG.presBaja],
    ['Caja de referencia (kg)', CFG.cajaRefKg], ['Frutos sugeridos por medición', CFG.frutosSugeridos]]);
  fila += 2;
  tabla(ws, fila, ['Calibre','Peso mín (g)','Peso máx (g)',`Peso teórico (caja ${CFG.cajaRefKg} kg)`,'Mín − teórico','Máx − teórico'],
    CFG.calibres.map(c=>{ const t = Number(c.cal) ? Math.round(CFG.cajaRefKg*1000/Number(c.cal)) : null; return [c.cal, c.min, c.max, t, t===null?null:c.min-t, t===null?null:c.max-t]; }));

  const nombre = 'mediciones_pera_' + ($('expDia').value || $('expSemana').value || fechaLocalHoy()) + '.xlsx';
  const blob = new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 2000);
}

/* ---------- CONFIGURACIÓN ---------- */
const CAMPOS_CFG = [
  ['umbralInicio','Inicio de cosecha (Lb)'], ['umbralFin','Fin de ventana de cosecha (Lb)'], ['kgBin','kg por bin'],
  ['ganDef','Ganancia por defecto (g/día)'], ['perdDef','Pérdida de presión por defecto (Lb/día)'],
  ['presAlta','Presión alta sobre (Lb)'], ['presOptima','Óptima desde (Lb)'], ['presBaja','Presión baja hasta (Lb)'],
  ['cajaRefKg','Caja de referencia (kg)'], ['frutosSugeridos','Frutos sugeridos por medición']
];
function renderConfig(){
  $('cfgCampos').innerHTML = CAMPOS_CFG.map(([k,l])=>`<div class="field"><label>${l}</label><input type="number" step="any" id="cfg-${k}" value="${CFG[k]}"></div>`).join('') +
    `<div class="field"><label>Registrar °Brix por defecto</label><select id="cfg-brixDef"><option value="0">No</option><option value="1" ${CFG.brixDef?'selected':''}>Sí</option></select></div>
     <div class="field"><label>Registrar color de fondo por defecto</label><select id="cfg-colorDef"><option value="0">No</option><option value="1" ${CFG.colorDef?'selected':''}>Sí</option></select></div>`;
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
    `<p class="sub" style="margin-top:6px;">Sobre: más de ${cals.length?Math.max(...cals.map(c=>c.max)):'—'} g · Pre: menos de ${cals.length?Math.min(...cals.map(c=>c.min)):'—'} g. La fruta se clasifica solo por estos rangos de peso; la caja de referencia sirve para comparar.</p>`;
  document.querySelectorAll('#cfgCalibres input').forEach(i=>i.addEventListener('change', ()=>pintarTablaCalibres()));
}
window.quitarCalibre = i=>{ const l = leerCalibresForm(); l.splice(i,1); pintarTablaCalibres(l); };
function initConfig(){
  $('btnAgregarCalibre').addEventListener('click', ()=>{ const l = leerCalibresForm(); l.push({cal:'', min:0, max:0}); pintarTablaCalibres(l.map(c=>({...c}))); });
  $('btnRestaurarCfg').addEventListener('click', ()=>{ if(!confirm('¿Volver a los valores originales (tabla de tu planilla, 16,5 Lb, 450 kg/bin, caja 18 kg)?')) return; CFG = JSON.parse(JSON.stringify(CFG_PERA_DEF)); renderConfig(); });
  $('btnGuardarCfg').addEventListener('click', async ()=>{
    const nuevo = {...CFG};
    CAMPOS_CFG.forEach(([k])=>{ const v = num($('cfg-'+k).value); if(v!==null) nuevo[k] = v; });
    nuevo.brixDef = $('cfg-brixDef').value==='1'; nuevo.colorDef = $('cfg-colorDef').value==='1';
    nuevo.calibres = leerCalibresForm().sort((a,b)=>b.min-a.min);
    if(!nuevo.calibres.length){ alert('La tabla de calibres no puede quedar vacía.'); return; }
    if(nuevo.umbralFin >= nuevo.umbralInicio){ alert('El fin de la ventana debe ser menor que el inicio de cosecha.'); return; }
    nuevo.actualizadoEn = new Date().toISOString(); nuevo.actualizadoPor = correoActual;
    if(await escrituraOffline(()=>db.collection(COL_CONFIG).doc('pera').set(nuevo))){ CFG = nuevo; alert('Configuración guardada.'); renderConfig(); }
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
