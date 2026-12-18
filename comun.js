// =====================================================================
//  CONFIGURACIÓN COMPARTIDA · Conteo de Frutos (Frutea)
//  Lo usan index.html (trabajadores) y admin.html (administradores).
//  Para agregar una variedad o un administrador, cámbialo solo aquí.
// =====================================================================

const firebaseConfig = {
  apiKey: "AIzaSyA0UR5HNvM4VGYRZUQoRNM-KHpLu1qVS6M",
  authDomain: "conteo-de-dardos.firebaseapp.com",
  projectId: "conteo-de-dardos",
  storageBucket: "conteo-de-dardos.firebasestorage.app",
  messagingSenderId: "328695582370",
  appId: "1:328695582370:web:ae667a5d985b6c3f8e11fb"
};

// Clave de Google Maps (solo la usa el mapa del admin). Pega aquí la clave entre las comillas.
// Si queda vacía, el mapa usa la imagen satelital de Esri.
const GOOGLE_MAPS_KEY = '';

// Deben coincidir con esAdminFrutos() en las reglas de Firestore
const ADMINS = ["cespinoza@frutea.cl", "rosorio@frutea.cl"];

const ESPECIES = {
  ciruela: {nombre:'Ciruela', ico:'🍑', pesoDef:70, pesoLbl:'Peso medio del fruto (g)',
    variedades:['Angeleno','Larry Ann','Fortune','Black Splendor','Black Amber','Sapphire','Laetitia','Friar','Royal Diamond','Flavor King','Red Beaut','Autumn Pride',"D'Agen"]},
  kiwi:    {nombre:'Kiwi', ico:'🥝', pesoDef:100, pesoLbl:'Peso medio del fruto (g)',
    variedades:['Hayward','Summerkiwi 3373','Soreli','Jintao','Zesy002 (SunGold)','Dorì']},
  pera:    {nombre:"Pera Packham's", ico:'🍐', pesoDef:200, pesoLbl:'Peso medio del fruto (g)',
    variedades:["Packham's Triumph"]},
  uva:     {nombre:'Uva de mesa', ico:'🍇', pesoDef:600, pesoLbl:'Peso medio del racimo (g)',
    variedades:['Thompson Seedless','Crimson Seedless','Red Globe','Flame Seedless','Autumn Royal','Sweet Celebration','Timco','Allison','Sweet Globe','Arra 15','Autumn Crisp',"Jack's Salute",'Sugraone (Superior Seedless)','Scarlotta Seedless']}
};
const CATS_UVA = {
  conformados:     {lbl:'Conformado',     color:'var(--c-conf)'},
  semiconformados: {lbl:'Semiconformado', color:'var(--c-semi)'},
  paludos:         {lbl:'Paludo',         color:'var(--c-palu)'},
  pampanos:        {lbl:'Pámpano',        color:'var(--c-pamp)'}
};
const RACIMO_CATS = ['conformados','semiconformados','paludos']; // los pámpanos NO suman a racimos

const COL_CUARTELES  = 'cuartelesFrutos';
const COL_CONTEOS    = 'conteosFrutos';
const COL_BORRADORES = 'borradoresFrutos';

// Versión de la app. Al publicar cambios, sube este número Y el de version.json (deben quedar iguales).
const APP_VERSION = '2026-12-18e';
async function hayVersionNuevaDisponible(){
  try{
    const r = await fetch('version.json?t=' + Date.now(), {cache:'no-store'});
    if(!r.ok) return false;
    const v = (await r.json()).version;
    return (!!v && v !== APP_VERSION) ? v : false;
  }catch(e){ return false; }
}

/* ---------- utilidades ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nuevoId = p => p + Date.now() + Math.random().toString(36).slice(2,7);
const fechaLocalHoy = () => { const d = new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
const horaAhora = () => new Date().toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit',hour12:false});
const nombreEsp = e => ESPECIES[e] ? ESPECIES[e].nombre : (e||'—');
const icoEsp = e => ESPECIES[e] ? ESPECIES[e].ico : '';
const fmt = (n,d=1) => (n===null||n===undefined||isNaN(n)) ? '—' : Number(n).toLocaleString('es-CL',{minimumFractionDigits:d,maximumFractionDigits:d});
const esAdminEmail = e => ADMINS.includes(String(e||'').toLowerCase());
// Temporada agrícola: de julio a junio (enero 2027 = temporada 2026-2027)
function temporadaDesdeFecha(f){ const a = parseInt((f||'').slice(0,4),10), m = parseInt((f||'').slice(5,7),10); if(!a) return ''; return m>=7 ? a+'-'+(a+1) : (a-1)+'-'+a; }

/* ---------- Firebase ---------- */
let auth = null, db = null, FIREBASE_OK = false;
function initFirebase(){
  if(typeof firebase==='undefined'){ console.error('Firebase no cargó'); return false; }
  try{
    firebase.initializeApp(firebaseConfig);
    auth = firebase.auth(); db = firebase.firestore();
    db.enablePersistence({synchronizeTabs:true}).catch(err=>console.warn('Persistencia offline no disponible:', err.code));
    FIREBASE_OK = true;
  }catch(e){ console.error('Error inicializando Firebase', e); }
  return FIREBASE_OK;
}
// Sin señal, Firestore deja la escritura en cola y la envía al volver la conexión.
async function escrituraOffline(fn, silencioso){
  const p = fn();
  if(!navigator.onLine){ p.catch(e=>{ if(!silencioso) console.error('sincronización pendiente', e); }); return true; }
  try{ await p; return true; }catch(e){ if(!silencioso) console.error('firestore', e); return false; }
}
let cacheCuarteles = null;
async function listCuarteles(force){
  if(cacheCuarteles && !force) return cacheCuarteles;
  try{ const s = await db.collection(COL_CUARTELES).get(); cacheCuarteles = s.docs.map(d=>d.data()); }
  catch(e){ console.error(e); cacheCuarteles = cacheCuarteles || []; }
  return cacheCuarteles;
}
async function getCuartel(id){ if(!id) return null; return (await listCuarteles()).find(c=>c.id===id) || null; }

function actualizarEstadoConexion(){
  const el = $('estadoConexion'); if(!el) return;
  el.textContent = navigator.onLine ? '🟢 En línea' : '🔴 Sin conexión — guardando en el teléfono';
  el.className = 'conn-badge ' + (navigator.onLine ? 'conn-online' : 'conn-offline');
}
window.addEventListener('online', actualizarEstadoConexion);
window.addEventListener('offline', actualizarEstadoConexion);

/* ---------- cálculos ---------- */
function densidadDe(c){
  if(!c) return null;
  if(c.densidadmanual) return parseFloat(c.densidadmanual);
  if(c.disthilera && c.distplanta) return Math.round(10000/(parseFloat(c.disthilera)*parseFloat(c.distplanta)));
  return null;
}
function sugerirPlantas(ha){
  ha = parseFloat(ha);
  if(!ha || ha<=0) return null;
  if(ha<=1) return 8; if(ha<=2) return 12; if(ha<=3) return 15; if(ha<=5) return 20; if(ha<=8) return 25; if(ha<=12) return 30; return 38;
}
function sumaTipo(entradas, tipo){ return entradas.filter(e=>e.tipo===tipo).reduce((s,e)=>s+(Number(e.valor)||0),0); }
function totalesDeEntradas(esp, entradas){
  if(esp==='uva'){
    const t = {}; Object.keys(CATS_UVA).forEach(k=> t[k]=sumaTipo(entradas,k));
    t.racimos = RACIMO_CATS.reduce((s,k)=>s+t[k],0);
    return t;
  }
  return {frutos: sumaTipo(entradas,'frutos')};
}
// bayas contadas en los racimos de muestra de una planta (uva de mesa)
const RACIMOS_BAYAS = 5;
function bayasDe(m){ return (m.bayas||[]).map(Number).filter(v=>!isNaN(v)); }
function promBayas(m){ const b = bayasDe(m); return b.length ? b.reduce((s,v)=>s+v,0)/b.length : null; }
function glosaBayas(m){
  const b = bayasDe(m);
  if(!b.length) return 'sin conteo de bayas';
  return b.map((v,i)=>`R${i+1}: ${v}`).join(' · ') + ` → prom. ${fmt(promBayas(m))} bayas/racimo`;
}
function valorPlanta(esp, m){ return esp==='uva' ? (Number(m.racimos)||0) : (Number(m.frutos)||0); }
function estadisticas(vals){
  const n = vals.length; if(!n) return {n:0, prom:null, de:null, cv:null};
  const prom = vals.reduce((s,v)=>s+v,0)/n;
  const de = n>1 ? Math.sqrt(vals.reduce((s,v)=>s+(v-prom)**2,0)/(n-1)) : 0;
  return {n, prom, de, cv: prom>0 ? de/prom*100 : null};
}
function resumenLabor(esp, muestras){
  const vals = muestras.map(m=>valorPlanta(esp,m));
  const r = estadisticas(vals);
  r.total = vals.reduce((s,v)=>s+v,0);
  if(esp==='uva'){
    Object.keys(CATS_UVA).forEach(k=> r[k] = muestras.reduce((s,m)=>s+(Number(m[k])||0),0));
    r.racimosPampano = r.pampanos>0 ? r.total/r.pampanos : null;
    const bayas = muestras.flatMap(m=>bayasDe(m));
    r.nRacimosBayas = bayas.length;
    r.bayasProm = bayas.length ? bayas.reduce((s,v)=>s+v,0)/bayas.length : null;
  }
  return r;
}
// kg/ha: uva usa racimos comerciales (conformados + semiconformados); el resto, frutos/planta
function kgHa(esp, res, densidad, pesoG){
  if(!densidad || !pesoG || !res.n) return null;
  const porPlanta = esp==='uva' ? (res.conformados + res.semiconformados)/res.n : res.prom;
  return porPlanta * densidad * pesoG / 1000;
}
function distBarUva(r){
  const tot = r.total || 0;
  if(!tot) return '';
  const seg = RACIMO_CATS.map(k=>`<div style="width:${(r[k]/tot*100).toFixed(1)}%;background:${CATS_UVA[k].color}" title="${CATS_UVA[k].lbl}"></div>`).join('');
  const ley = RACIMO_CATS.map(k=>`<span style="color:${CATS_UVA[k].color};font-weight:700;">■</span> ${CATS_UVA[k].lbl} ${fmt(r[k]/tot*100)}%`).join(' &nbsp; ');
  return `<div class="dist-bar">${seg}</div><div style="font-size:12px;color:var(--muted);">${ley}</div>`;
}
function etiquetaTipo(t){ return t==='frutos' ? 'Frutos' : (CATS_UVA[t]?.lbl || t); }

// Tarjetas de resumen por especie y variedad (las usan el resumen del trabajador y el del admin)
function tarjetasResumen(conteos, opt){
  const sinKg = opt && opt.sinKg;
  if(!conteos.length) return '<div class="empty">Aún no hay conteos guardados para esta selección.</div>';
  const grupos = {};
  conteos.forEach(c=>{ const k=c.especie+'|'+c.variedad; (grupos[k]=grupos[k]||{especie:c.especie, variedad:c.variedad, labores:[]}).labores.push(c); });
  return '<div class="grid">' + Object.values(grupos).sort((a,b)=>(a.especie+a.variedad).localeCompare(b.especie+b.variedad)).map(g=>{
    const r = resumenLabor(g.especie, g.labores.flatMap(l=>l.muestras||[]));
    const kgs = g.labores.map(l=>kgHa(l.especie, resumenLabor(l.especie,l.muestras||[]), l.densidad, l.pesoMedio)).filter(v=>v!==null);
    const kgProm = kgs.length ? kgs.reduce((s,v)=>s+v,0)/kgs.length : null;
    const uva = g.especie==='uva';
    return `<div class="varcard"><div class="vname">${icoEsp(g.especie)} ${esc(g.variedad)}</div>
      <div style="font-size:12px;color:var(--muted);">${nombreEsp(g.especie)} · ${g.labores.length} labor(es) · ${new Set(g.labores.map(l=>l.cuartelId)).size} cuartel(es)</div>
      <div class="vmeta"><div>Plantas<span>${r.n}</span></div><div>${uva?'Racimos':'Frutos'}/planta<span>${fmt(r.prom)}</span></div><div>CV<span>${r.cv===null?'—':fmt(r.cv,0)+'%'}</span></div>${sinKg?'':`<div>kg/ha est.<span>${kgProm===null?'—':fmt(kgProm,0)}</span></div>`}</div>
      ${uva?distBarUva(r):''}${uva&&r.bayasProm!==null?`<div style="font-size:12px;color:var(--muted);margin-top:6px;">Bayas por racimo: <b style="color:var(--ink)">${fmt(r.bayasProm)}</b> (${r.nRacimosBayas} racimos contados)</div>`:''}</div>`;
  }).join('') + '</div>';
}

/* ---------- Excel ---------- */
function round(v,d){ return (v===null||v===undefined||isNaN(v)) ? '' : Number(v.toFixed(d)); }
function pct(a,b){ return b ? Number((a/b*100).toFixed(1)) : ''; }
async function exportarLabores(labores, nombreArchivo){
  if(!labores.length){ alert('No hay datos para exportar con este filtro.'); return; }
  const filasLab = labores.map(f=>{
    const r = resumenLabor(f.especie, f.muestras||[]);
    const kg = kgHa(f.especie, r, f.densidad, f.pesoMedio);
    const base = {Fecha:f.fecha, Temporada:f.temporada, Especie:nombreEsp(f.especie), Zona:f.zona, Productor:f.productor, Cuartel:f.cuartelNombre, Variedad:f.variedad,
      Responsable:f.responsable||'', Plantas:r.n, 'Promedio / planta':round(r.prom,1)};
    // mediana, moda y promedio ponderado (solo en el admin, que carga estadistica.js)
    if(typeof estadisticaValores==='function'){
      const e = estadisticaValores((f.muestras||[]).map(m=>valorPlanta(f.especie,m)));
      if(e) Object.assign(base, {'Promedio ponderado (agrupado)':round(e.promPond,1), 'Mediana':round(e.mediana,1), 'Moda': e.modas.length ? unirY(e.modas) : 'Sin moda'});
    }
    Object.assign(base, {'Desv. estándar':round(r.de,1), 'CV %':round(r.cv,0)});
    if(f.especie==='uva') Object.assign(base, {'Racimos totales':r.total, Conformados:r.conformados, Semiconformados:r.semiconformados, Paludos:r.paludos, 'Pámpanos':r.pampanos,
      '% Conformados':pct(r.conformados,r.total), '% Semiconformados':pct(r.semiconformados,r.total), '% Paludos':pct(r.paludos,r.total), 'Racimos / pámpano':round(r.racimosPampano,2), 'Racimos con bayas contadas':r.nRacimosBayas, 'Bayas / racimo (prom.)':round(r.bayasProm,1)});
    else base['Frutos totales'] = r.total;
    Object.assign(base, {'Densidad (pl/ha)':f.densidad||'', 'Peso medio (g)':f.pesoMedio||'', 'kg/ha estimado':round(kg,0)});
    return base;
  });
  const plantas = [], ingresos = [];
  labores.forEach(f=> (f.muestras||[]).forEach(m=>{
    const id = {Fecha:f.fecha, Especie:nombreEsp(f.especie), Productor:f.productor, Cuartel:f.cuartelNombre, Variedad:f.variedad, Responsable:f.responsable||'', Hilera:m.hilera, Planta:m.planta};
    const geo = {Latitud: m.gps?.lat ?? '', Longitud: m.gps?.lng ?? '', 'Precisión GPS (m)': m.gps ? Math.round(m.gps.acc) : ''};
    plantas.push(f.especie==='uva'
      ? {...id, ...geo, Racimos:m.racimos, Conformados:m.conformados, Semiconformados:m.semiconformados, Paludos:m.paludos, 'Pámpanos':m.pampanos, ...Object.fromEntries(Array.from({length:RACIMOS_BAYAS},(_,i)=>['Bayas R'+(i+1), bayasDe(m)[i] ?? ''])), 'Bayas / racimo (prom.)':round(promBayas(m),1), Ingresos:(m.entradas||[]).length}
      : {...id, ...geo, Frutos:m.frutos, Ingresos:(m.entradas||[]).length});
    (m.entradas||[]).forEach((e,j)=> ingresos.push({...id, '# ingreso':j+1, Hora:e.hora||'', Tipo:etiquetaTipo(e.tipo), Valor:e.valor}));
  }));
  await exportarExcel(nombreArchivo, [{nombre:'Labores', filas:filasLab},{nombre:'Plantas', filas:plantas},{nombre:'Ingresos', filas:ingresos}],
    typeof construirHojaEstadistica==='function' ? (wb, logoId)=>construirHojaEstadistica(wb, labores, logoId) : null);
}
async function exportarExcel(nombreArchivo, hojas, hojaExtra){
  if(typeof ExcelJS==='undefined'){ alert('No se pudo cargar el generador de Excel. Revisa tu conexión.'); return; }
  const wb = new ExcelJS.Workbook(); wb.creator='Frutea Group'; wb.created=new Date();
  let logoId = null;
  try{ const buf = await (await fetch('logo-frutea.png')).arrayBuffer(); logoId = wb.addImage({buffer:buf, extension:'png'}); }catch(e){}
  hojas.forEach(h=>{
    const ws = wb.addWorksheet(h.nombre.slice(0,31));
    const cols = [...new Set(h.filas.flatMap(f=>Object.keys(f)))];
    if(!cols.length) return;
    ws.mergeCells(1,1,2,Math.max(cols.length,3)); ws.getRow(1).height=26; ws.getRow(2).height=26;
    if(logoId!==null) ws.addImage(logoId,{tl:{col:0.15,row:0.15},ext:{width:150,height:50}});
    const hr = ws.getRow(3); hr.values = cols; hr.height=20;
    hr.eachCell(c=>{ c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFC2185B'}}; c.font={color:{argb:'FFFFFFFF'},bold:true,size:11}; c.alignment={vertical:'middle',horizontal:'center',wrapText:true}; });
    h.filas.forEach(f=> ws.addRow(cols.map(k=>f[k] ?? '')));
    cols.forEach((k,i)=>{ let mx=k.length; h.filas.forEach(f=>mx=Math.max(mx,String(f[k]??'').length)); ws.getColumn(i+1).width=Math.min(Math.max(mx+2,9),40); });
    ws.views=[{state:'frozen',ySplit:3}];
  });
  let graficos = [];
  if(hojaExtra){ try{ graficos = hojaExtra(wb, logoId) || []; }catch(e){ console.error('hoja de estadística', e); } }
  let buffer = await wb.xlsx.writeBuffer();
  if(graficos.length && typeof agregarGraficosXlsx==='function'){
    try{ buffer = await agregarGraficosXlsx(buffer, graficos); }catch(e){ console.error('gráficos', e); }   // si falla, el Excel sale igual, sin gráficos
  }
  const blob = new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombreArchivo;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 2000);
}

/* ---------- detalle de una labor (modal) ---------- */
function urlComoLlegar(g){ return `https://www.google.com/maps/dir/?api=1&destination=${g.lat},${g.lng}&travelmode=walking`; }
function htmlDetalleLabor(l, opt){
  const sinKg = opt && opt.sinKg;
  const uva = l.especie==='uva';
  const r = resumenLabor(l.especie, l.muestras||[]);
  const kg = kgHa(l.especie, r, l.densidad, l.pesoMedio);
  let h = `<p class="sub"><span class="chip-esp">${icoEsp(l.especie)} ${nombreEsp(l.especie)}</span> <b>${esc(l.productor||'')}</b> · ${esc(l.cuartelNombre||'')} · ${esc(l.variedad)} · ${l.fecha} · ${esc(l.responsable||'')}</p>
    <div class="summary-strip">
      <div class="box"><div class="v">${r.n}</div><div class="l">plantas</div></div>
      <div class="box"><div class="v">${fmt(r.prom)}</div><div class="l">${uva?'racimos':'frutos'} / planta</div></div>
      <div class="box"><div class="v">${r.cv===null?'—':fmt(r.cv,0)+'%'}</div><div class="l">CV</div></div>
      ${sinKg?'':`<div class="box"><div class="v">${kg===null?'—':fmt(kg,0)}</div><div class="l">kg/ha est.</div></div>`}
      ${uva?`<div class="box"><div class="v">${fmt(r.bayasProm)}</div><div class="l">bayas / racimo</div></div>`:''}
    </div>${uva?distBarUva(r):''}`;
  h += '<div class="scroll-x" style="margin-top:12px;"><table><thead><tr><th>Hilera</th><th>Planta</th><th>Ubicación</th>' + (uva?'<th>Racimos</th><th>Conf.</th><th>Semi.</th><th>Palu.</th><th>Pámp.</th><th>Bayas en 5 racimos</th>':'<th>Frutos</th>') + '<th>Ingresos (hora · valor)</th></tr></thead><tbody>' +
    (l.muestras||[]).map(m=>`<tr><td>${esc(m.hilera)}</td><td>${esc(m.planta)}</td><td class="txt">${m.gps?`<a href="${urlComoLlegar(m.gps)}" target="_blank" rel="noopener">📍 ±${Math.round(m.gps.acc)} m</a>`:'—'}</td>` + (uva?`<td><b>${m.racimos}</b></td><td>${m.conformados}</td><td>${m.semiconformados}</td><td>${m.paludos}</td><td>${m.pampanos}</td><td class="txt" style="font-size:11.5px;">${glosaBayas(m)}</td>`:`<td><b>${m.frutos}</b></td>`) +
      `<td class="txt" style="font-size:11.5px;">${(m.entradas||[]).map(e=>`<b>${e.valor}</b>${uva?' '+etiquetaTipo(e.tipo).toLowerCase():''} <span style="color:var(--muted)">(${e.hora||''})</span>`).join(' + ')}</td></tr>`).join('') +
    '</tbody></table></div>';
  return h;
}
function abrirModal(titulo, html){
  let m = $('modalDetalle');
  if(!m){ m = document.createElement('div'); m.id='modalDetalle'; m.className='modal-bg'; document.body.appendChild(m);
    m.addEventListener('click', e=>{ if(e.target===m) m.style.display='none'; }); }
  m.innerHTML = `<div class="modal-card"><button class="modal-close" onclick="document.getElementById('modalDetalle').style.display='none'">×</button><h2>${titulo}</h2>${html}</div>`;
  m.style.display='flex';
}

if('serviceWorker' in navigator){ navigator.serviceWorker.register('sw.js').catch(()=>{}); }
