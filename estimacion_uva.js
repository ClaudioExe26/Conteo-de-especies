// =====================================================================
//  ESTIMACIÓN UVA DE MESA · solo admin.html
//  Planilla por cuartel, igual a la planilla de estimación de cajas:
//  racimos/planta (conteo de la app) × peso prom. racimo × pl/ha × % embalaje ÷ kg caja
//  Colecciones: estimacionesUva/{cuartelId}, configFrutos/uva; datos del predio en cuartelesFrutos
// =====================================================================

const COL_EST_UVA = 'estimacionesUva';
const CFG_UVA_DEF = { kgCaja: 8.3, embalajeDef: 85, cats: {conformados:true, semiconformados:true, paludos:true} };
let CFG_UVA = JSON.parse(JSON.stringify(CFG_UVA_DEF));
let cacheEstUva = null;

const nU = v => (v===''||v===null||v===undefined||isNaN(Number(v))) ? null : Number(v);

async function cargarConfigUva(){
  CFG_UVA = JSON.parse(JSON.stringify(CFG_UVA_DEF));
  try{ const d = await db.collection(COL_CONFIG).doc('uva').get(); if(d.exists){ const x = d.data(); CFG_UVA = {...CFG_UVA, ...x, cats:{...CFG_UVA.cats, ...(x.cats||{})}}; } }catch(e){}
}
async function listEstUva(force, silencioso){
  if(cacheEstUva && !force) return cacheEstUva;
  try{ const s = await db.collection(COL_EST_UVA).get(); cacheEstUva = {}; s.docs.forEach(d=>cacheEstUva[d.id]=d.data()); }
  catch(e){ console.error(e); if(!silencioso) alert('No se pudieron leer las estimaciones de uva. ¿Están publicadas las reglas nuevas de Firestore?'); cacheEstUva = {}; }
  return cacheEstUva;
}
// Plantas/ha como la planilla: entero hacia abajo (10.000 / (hilera × planta)), o la densidad escrita a mano
function plantasHaUva(c){
  if(nU(c.densidadmanual)) return Math.floor(nU(c.densidadmanual));
  const a = nU(c.disthilera), b = nU(c.distplanta);
  return (a && b) ? Math.floor(10000/(a*b)) : null;
}
// último conteo de la app: racimos por planta (categorías elegidas en Configuración) y conformación
// conteo de la app: TODAS las labores del cuartel en la temporada de su último conteo
// (si se contó en varios días, se suman todas las plantas). Racimos por planta según las categorías elegidas.
function conteoUva(cuartelId, labores, temporada){
  const delCuartel = labores.filter(l=>l.cuartelId===cuartelId && l.especie==='uva');
  if(!delCuartel.length) return null;
  const tempDe = l => l.temporada || temporadaDesdeFecha(l.fecha);
  const temp = temporada || delCuartel.map(tempDe).sort().pop();
  const ls = delCuartel.filter(l=>tempDe(l)===temp).sort((a,b)=>(b.fecha||'').localeCompare(a.fecha||''));
  if(!ls.length) return null;
  const r = resumenLabor('uva', ls.flatMap(l=>l.muestras||[]));
  if(!r.n) return null;
  const cats = RACIMO_CATS.filter(k=>CFG_UVA.cats[k]);
  const tot = RACIMO_CATS.reduce((s,k)=>s+(r[k]||0),0);
  return { fecha: ls[0].fecha, n: r.n, nLab: ls.length, temporada: temp, rpp: cats.reduce((s,k)=>s+(r[k]||0),0)/r.n,
           pct: Object.fromEntries(RACIMO_CATS.map(k=>[k, tot ? (r[k]||0)/tot : null])) };
}
function calcularFilaUva(c, est, cont){
  const dens = plantasHaUva(c), ha = nU(c.hectareas);
  const racManual = nU(est.racimosManual);
  const rpp = racManual!==null ? racManual : (cont ? cont.rpp : null);
  const peso = nU(est.pesoRacimo);
  const emb = nU(est.embalaje)!==null ? nU(est.embalaje) : CFG_UVA.embalajeDef;
  const cjsHa = (rpp!==null && peso!==null && dens && emb!==null) ? rpp*peso*dens*(emb/100)/CFG_UVA.kgCaja : null;
  const cjsTot = (cjsHa!==null && ha) ? cjsHa*ha : null;
  const comp = nU(est.cajasComprometidas);
  return {dens, ha, rpp, racManual, peso, emb, cjsHa, cjsTot, comp, dif: (cjsTot!==null && comp!==null) ? cjsTot-comp : null};
}

// filas de estimación de uva (para la planilla y para el Resumen)
async function filasEstimacionUva(labores, temporada){
  await cargarConfigUva();
  const cs = (await listCuarteles()).filter(c=>c.especie==='uva' && c.activo!==false);
  const ests = await listEstUva(false, true);
  return cs.map(c=>{ const est = ests[c.id]||{}, cont = conteoUva(c.id, labores, temporada); return {c, est, cont, r: calcularFilaUva(c, est, cont)}; });
}

/* ---------------- interfaz ---------------- */
let uvaFilas = [];   // [{c, est, cont, r}]
async function abrirEstimacionUva(){
  await cargarConfigUva();
  pintarConfigUva();
  await dibujarPlanillaUva(true);
}
async function datosPlanillaUva(force){
  const cs = (await listCuarteles(true)).filter(c=>c.especie==='uva' && c.activo!==false);
  const ests = await listEstUva(force);
  const labores = await listLabores(force);
  return cs.map(c=>{ const est = ests[c.id]||{}, cont = conteoUva(c.id, labores); return {c, est, cont, r: calcularFilaUva(c, est, cont)}; })
    .sort((a,b)=>(prodDeU(a.c)+'|'+a.c.variedad+'|'+a.c.nombre).localeCompare(prodDeU(b.c)+'|'+b.c.variedad+'|'+b.c.nombre, 'es', {numeric:true}));
}
const rsDe = c => c.razonSocial || c.productor || '';
const prodDeU = c => c.productor || c.razonSocial || 's/n';
function filtradasUva(){
  const pr = $('uvaFiltroProd').value, va = $('uvaFiltroVar').value;
  return uvaFilas.filter(f=>(!pr || prodDeU(f.c)===pr) && (!va || f.c.variedad===va));
}
function opcionesFiltrosUva(){
  const sp = $('uvaFiltroProd'), sv = $('uvaFiltroVar'), pp = sp.value, pv = sv.value;
  const prods = [...new Set(uvaFilas.map(f=>prodDeU(f.c)))].sort();
  sp.innerHTML = '<option value="">Todos los productores</option>' + prods.map(r=>`<option value="${esc(r)}">${esc(r)}</option>`).join('');
  if(prods.includes(pp)) sp.value = pp;
  const vars = [...new Set(uvaFilas.filter(f=>!sp.value || prodDeU(f.c)===sp.value).map(f=>f.c.variedad).filter(Boolean))].sort();
  sv.innerHTML = '<option value="">Todas las variedades</option>' + vars.map(r=>`<option value="${esc(r)}">${esc(r)}</option>`).join('');
  if(vars.includes(pv)) sv.value = pv;
}
let uvaVerPredio = false;
try{ uvaVerPredio = localStorage.getItem('cf_uvaVerPredio')==='1'; }catch(e){}
async function dibujarPlanillaUva(force){
  if(force !== null) uvaFilas = await datosPlanillaUva(force);
  if(!uvaFilas.length){ $('uvaTabla').innerHTML = '<div class="empty">No hay cuarteles de uva de mesa. Créalos en la pestaña Cuarteles.</div>'; $('uvaTotales').innerHTML=''; $('uvaAviso').innerHTML=''; return; }
  opcionesFiltrosUva();
  $('uvaVerPredio').checked = uvaVerPredio;
  const filas = filtradasUva();
  const inp = (id, campo, val, opt={}) => `<input class="uva-in${opt.cls?' '+opt.cls:''}" data-id="${id}" data-campo="${campo}" ${opt.texto?'type="text"':'type="number" step="any" inputmode="decimal"'} value="${esc(val??'')}" ${opt.ph?`placeholder="${esc(opt.ph)}"`:''} style="${opt.w?'width:'+opt.w+'px;':''}">`;
  const P = 'class="col-predio"';
  const nCols = 15 + 6;
  // agrupar por productor
  const grupos = {};
  filas.forEach(f=>{ (grupos[prodDeU(f.c)] = grupos[prodDeU(f.c)] || []).push(f); });
  let cuerpo = '';
  Object.keys(grupos).sort().forEach((prod, gi)=>{
    cuerpo += `<tr class="uva-grupo"><td colspan="${nCols}" id="u-grupo-${gi}" data-prod="${esc(prod)}">${grupoHtml(prod, grupos[prod])}</td></tr>`;
    cuerpo += grupos[prod].map(({c, est, cont, r})=>`<tr data-fila="${c.id}">
      <td class="txt uva-cuartel"><b>${esc(c.nombre)}</b><small>${esc(c.variedad)}</small></td>
      <td ${P}>${inp(c.id,'razonSocial',c.razonSocial,{texto:1, ph:c.productor||'', w:180})}</td>
      <td ${P}>${inp(c.id,'csg',c.csg,{texto:1, w:76})}</td>
      <td ${P}>${inp(c.id,'predio',c.predio,{texto:1, w:160})}</td>
      <td ${P}>${inp(c.id,'anioplant',c.anioplant,{w:62})}</td>
      <td ${P}>${inp(c.id,'disthilera',c.disthilera,{w:56})}</td>
      <td ${P}>${inp(c.id,'distplanta',c.distplanta,{w:56})}</td>
      <td>${inp(c.id,'hectareas',c.hectareas,{w:62})}</td>
      <td id="u-dens-${c.id}" class="num">${r.dens?fmt(r.dens,0):'—'}</td>
      <td class="td-verde">${inp(c.id,'racimosManual',est.racimosManual,{ph: cont?fmt(cont.rpp,1):'', w:62})}<div class="uva-nota" id="u-racnota-${c.id}">${notaRacimos(r, cont)}</div></td>
      <td class="uva-conf">${cont?RACIMO_CATS.map(k=>fmt((cont.pct[k]||0)*100,0)+'%').join(' · '):'—'}</td>
      <td class="td-amarillo">${inp(c.id,'pesoRacimo',est.pesoRacimo,{w:62})}</td>
      <td>${inp(c.id,'embalaje',est.embalaje,{ph:String(CFG_UVA.embalajeDef), w:52})}</td>
      <td id="u-cjsha-${c.id}" class="num"><b>${r.cjsHa===null?'—':fmt(r.cjsHa,0)}</b></td>
      <td id="u-cjstot-${c.id}" class="num"><b>${r.cjsTot===null?'—':fmt(r.cjsTot,0)}</b></td>
      <td>${inp(c.id,'cajasComprometidas',est.cajasComprometidas,{w:78})}</td>
      <td id="u-dif-${c.id}" class="num">${difHtml(r.dif)}</td>
    </tr>`).join('');
  });
  $('uvaTabla').innerHTML = `<table class="tabla-uva${uvaVerPredio?'':' sin-predio'}"><thead><tr>
      <th>Cuartel / variedad</th><th ${P}>Razón social</th><th ${P}>CSG</th><th ${P}>Predio</th><th ${P}>Año plant.</th><th ${P}>Dist. hileras (m)</th><th ${P}>Dist. plantas (m)</th>
      <th>Superficie (ha)</th><th>Plantas/ha</th><th class="th-verde">Racimos/planta</th><th>Conformación<br><small>C · S · P</small></th><th class="th-amarillo">Peso racimo (kg)</th><th>% Emb.</th>
      <th>Cjs/ha</th><th>Cajas totales</th><th>Cajas compro&shy;metidas</th><th>Diferencia</th>
    </tr></thead><tbody>${cuerpo || `<tr><td colspan="${nCols}"><div class="empty">Sin cuarteles para este filtro.</div></td></tr>`}</tbody></table>`;
  document.querySelectorAll('#uvaTabla .uva-in').forEach(i=>{ i.addEventListener('change', onCambioUva); i.addEventListener('focus', ()=>i.select()); });
  pintarTotalesUva(filas);
}
function grupoHtml(prod, fs){
  const a = sumarUva(fs);
  return `<span class="uva-grupo-nom">${esc(prod)}</span><span class="uva-grupo-det">${fs.length} cuartel(es) · ${fmt(a.ha,2)} ha · <b>${a.nCon?fmt(a.tot,0):'—'}</b> cajas${a.haCon?` · ${fmt(a.tot/a.haCon,0)} cajas/ha`:''}${a.nCon<fs.length?` · ${fs.length-a.nCon} sin cajas`:''}</span>`;
}
function sumarUva(fs){
  const con = fs.filter(f=>f.r.cjsTot!==null);
  return {ha: fs.reduce((s,f)=>s+(f.r.ha||0),0), haCon: con.reduce((s,f)=>s+(f.r.ha||0),0), tot: con.reduce((s,f)=>s+f.r.cjsTot,0),
          comp: fs.reduce((s,f)=>s+(f.r.comp||0),0), nCon: con.length};
}
function notaRacimos(r, cont){
  if(r.racManual!==null) return cont ? `a mano · conteo ${fmt(cont.rpp,1)}` : 'a mano';
  return cont ? `conteo ${cont.nLab>1?cont.nLab+' labores, últ. ':''}${fMini(cont.fecha)} · ${cont.n} pl` : 'sin conteo';
}
const difHtml = d => d===null ? '—' : `<b style="color:${d<0?'#C0392B':'#1E8449'}">${d>0?'+':''}${fmt(d,0)}</b>`;
const CAMPOS_CUARTEL_UVA = ['razonSocial','csg','predio','anioplant','disthilera','distplanta','hectareas'];
async function onCambioUva(e){
  const id = e.target.dataset.id, campo = e.target.dataset.campo, el = e.target;
  const texto = el.type==='text';
  const val = texto ? el.value.trim() : (el.value==='' ? null : Number(el.value));
  const f = uvaFilas.find(x=>x.c.id===id); if(!f) return;
  let ok;
  if(CAMPOS_CUARTEL_UVA.includes(campo)){
    const guardar = texto ? val : (val===null ? '' : String(val));   // el cuartel guarda estos campos como texto
    f.c[campo] = guardar;
    ok = await escrituraOffline(()=>db.collection(COL_CUARTELES).doc(id).set({[campo]: guardar, actualizadoEn: new Date().toISOString()}, {merge:true}));
    if(typeof cacheCuarteles!=='undefined') cacheCuarteles = null;
  } else {
    f.est[campo] = val;
    ok = await escrituraOffline(()=>db.collection(COL_EST_UVA).doc(id).set({cuartelId:id, [campo]: val, actualizadoEn: new Date().toISOString(), actualizadoPor: correoActual}, {merge:true}));
    cacheEstUva = null;
  }
  el.classList.toggle('uva-error', !ok);
  f.r = calcularFilaUva(f.c, f.est, f.cont);
  // la fila puede ya no estar en pantalla (cambió el filtro mientras se guardaba): el dato igual quedó guardado
  const poner = (eid, html) => { const e = $(eid); if(e) e.innerHTML = html; };
  poner('u-dens-'+id, f.r.dens ? fmt(f.r.dens,0) : '—');
  poner('u-racnota-'+id, esc(notaRacimos(f.r, f.cont)));
  poner('u-cjsha-'+id, `<b>${f.r.cjsHa===null?'—':fmt(f.r.cjsHa,0)}</b>`);
  poner('u-cjstot-'+id, `<b>${f.r.cjsTot===null?'—':fmt(f.r.cjsTot,0)}</b>`);
  poner('u-dif-'+id, difHtml(f.r.dif));
  pintarTotalesUva(filtradasUva());
  document.querySelectorAll('#uvaTabla .uva-grupo td').forEach(td=>{ const prod = td.dataset.prod; td.innerHTML = grupoHtml(prod, filtradasUva().filter(x=>prodDeU(x.c)===prod)); });
}
function pintarTotalesUva(filas){
  const a = sumarUva(filas);
  const faltan = filas.length - a.nCon;
  const box = (v,l,big)=>`<div class="box${big?' big':''}"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  $('uvaTotales').innerHTML = box(fmt(a.haCon,2)+(a.haCon<a.ha?`<small> de ${fmt(a.ha,2)}</small>`:''),'hectáreas con cajas') + box(a.nCon?fmt(a.tot,0):'—','cajas totales',true) +
    box(a.haCon?fmt(a.tot/a.haCon,0):'—','cajas/ha promedio') + box(fmt(a.comp,0),'cajas comprometidas') + box(a.comp||a.nCon ? difHtml(a.tot-a.comp) : '—','diferencia');
  $('uvaAviso').innerHTML = faltan ? `<div class="note-box uva-aviso">${faltan} de ${filas.length} cuartel(es) sin cajas: falta racimos/planta, peso de racimo o distancias de plantación. No suman en hectáreas ni en cajas/ha.</div>` : '';
}

/* ---------------- configuración ---------------- */
function pintarConfigUva(){
  $('uvaCfgKgCaja').value = CFG_UVA.kgCaja;
  $('uvaCfgEmb').value = CFG_UVA.embalajeDef;
  $('uvaCfgCats').innerHTML = RACIMO_CATS.map(k=>`<label class="chk"><input type="checkbox" data-cat="${k}" ${CFG_UVA.cats[k]?'checked':''}> ${CATS_UVA[k].lbl}s</label>`).join('');
  $('uvaKgCajaTxt').textContent = fmt(CFG_UVA.kgCaja,1);
}
async function guardarConfigUva(){
  const kg = nU($('uvaCfgKgCaja').value), emb = nU($('uvaCfgEmb').value);
  if(!kg || kg<=0){ alert('Ingresa los kg por caja.'); return; }
  if(emb===null || emb<=0 || emb>100){ alert('El % de embalaje debe estar entre 1 y 100.'); return; }
  const cats = {}; document.querySelectorAll('#uvaCfgCats input').forEach(i=>cats[i.dataset.cat]=i.checked);
  if(!Object.values(cats).some(Boolean)){ alert('Marca al menos un tipo de racimo.'); return; }
  const nuevo = {kgCaja:kg, embalajeDef:emb, cats, actualizadoEn:new Date().toISOString(), actualizadoPor:correoActual};
  if(await escrituraOffline(()=>db.collection(COL_CONFIG).doc('uva').set(nuevo))){ CFG_UVA = nuevo; pintarConfigUva(); await dibujarPlanillaUva(false); alert('Configuración guardada.'); }
  else alert('No se pudo guardar.');
}

/* ---------------- Excel (con fórmulas, como la planilla) ---------------- */
async function exportarPlanillaUva(){
  if(typeof ExcelJS==='undefined'){ alert('No se pudo cargar el generador de Excel. Revisa tu conexión.'); return; }
  const filas = filtradasUva();
  if(!filas.length){ alert('No hay cuarteles para exportar.'); return; }
  const wb = new ExcelJS.Workbook(); wb.creator = 'Frutea Group'; wb.created = new Date();
  const ws = wb.addWorksheet('Estimación uva', {views:[{state:'frozen', ySplit:4, xSplit:5}]});
  let logoId = null;
  try{ const buf = await (await fetch('logo-frutea.png')).arrayBuffer(); logoId = wb.addImage({buffer:buf, extension:'png'}); }catch(e){}
  if(logoId!==null) ws.addImage(logoId, {tl:{col:0.1,row:0.1}, ext:{width:140,height:46}});
  ws.getRow(1).height = 24; ws.getRow(2).height = 24;
  ws.mergeCells('C1:L2'); ws.getCell('C1').value = `Estimación de cajas uva de mesa · ${fCorta(fechaLocalHoy())}`;
  ws.getCell('C1').font = {bold:true, size:14, color:{argb:'FFC2185B'}}; ws.getCell('C1').alignment = {vertical:'middle'};
  ws.getCell('A3').value = `Caja de ${String(CFG_UVA.kgCaja).replace('.',',')} kg · racimos que cuentan: ${RACIMO_CATS.filter(k=>CFG_UVA.cats[k]).map(k=>CATS_UVA[k].lbl.toLowerCase()+'s').join(', ')} · celda verde = racimos/planta (conteo o a mano) · celda amarilla = peso de racimo`;
  ws.getCell('A3').font = {italic:true, color:{argb:'FF7A6B76'}};
  const enc = ['Razón social','CSG','Predio','Cuartel','Variedad','Año plantación','Dist. hileras (m)','Dist. plantas (m)','Plantas/ha','Superficie (ha)',
    'Racimos/planta','Peso prom. racimo (kg)','% Embalaje','Cjs/ha','Cajas totales','Cajas comprometidas','Diferencia','Origen racimos','Conformados %','Semiconformados %','Paludos %'];
  const hr = ws.getRow(4); hr.values = enc; hr.height = 34;
  hr.eachCell(c=>{ c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE6007E'}}; c.font={color:{argb:'FFFFFFFF'},bold:true}; c.alignment={vertical:'middle',horizontal:'center',wrapText:true}; });
  ws.getCell('Z4').value = 'kg caja'; ws.getCell('AA4').value = CFG_UVA.kgCaja;  // parámetro usado por las fórmulas
  const KG = '$AA$4';
  filas.forEach((f,i)=>{
    const R = 5+i, c = f.c, r = f.r;
    const row = ws.getRow(R);
    row.values = [rsDe(c), nU(c.csg)!==null?nU(c.csg):(c.csg||''), c.predio||'', c.nombre, c.variedad, nU(c.anioplant), nU(c.disthilera), nU(c.distplanta), null, nU(c.hectareas),
      r.rpp===null?null:Math.round(r.rpp*100)/100, r.peso, r.emb===null?null:r.emb/100, null, null, r.comp, null,
      r.racManual!==null?'A mano':(f.cont?`Conteo ${fCorta(f.cont.fecha)} (${f.cont.n} pl)`:'Sin conteo'),
      f.cont?f.cont.pct.conformados:null, f.cont?f.cont.pct.semiconformados:null, f.cont?f.cont.pct.paludos:null];
    row.getCell(9).value = nU(c.densidadmanual) ? {formula:`INT(${nU(c.densidadmanual)})`, result:r.dens} : {formula:`IF(AND(G${R}>0,H${R}>0),INT(10000/(G${R}*H${R})),"")`, result:r.dens??''};
    row.getCell(14).value = {formula:`IF(AND(K${R}<>"",L${R}<>"",I${R}<>"",M${R}<>""),K${R}*L${R}*I${R}*M${R}/${KG},"")`, result: r.cjsHa===null?'':r.cjsHa};
    row.getCell(15).value = {formula:`IF(AND(N${R}<>"",J${R}<>""),N${R}*J${R},"")`, result: r.cjsTot===null?'':r.cjsTot};
    row.getCell(17).value = {formula:`IF(AND(O${R}<>"",P${R}<>""),O${R}-P${R},"")`, result: r.dif===null?'':r.dif};
    row.getCell(11).fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FFE2EFDA'}};
    row.getCell(12).fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FFFFFF00'}};
    [7,8].forEach(k=>row.getCell(k).numFmt='0.0'); row.getCell(10).numFmt='0.00'; row.getCell(9).numFmt='#,##0';
    row.getCell(11).numFmt='0.0'; row.getCell(12).numFmt='0.00'; row.getCell(13).numFmt='0%';
    [14,15,16,17].forEach(k=>row.getCell(k).numFmt='#,##0;[Red]-#,##0'); [19,20,21].forEach(k=>row.getCell(k).numFmt='0%');
  });
  const T = 5+filas.length, U = T-1;
  const tr = ws.getRow(T);
  tr.getCell(1).value = 'TOTAL';
  tr.getCell(10).value = {formula:`SUM(J5:J${U})`, result: filas.reduce((s,f)=>s+(f.r.ha||0),0)};
  tr.getCell(15).value = {formula:`SUM(O5:O${U})`, result: filas.reduce((s,f)=>s+(f.r.cjsTot||0),0)};
  tr.getCell(16).value = {formula:`SUM(P5:P${U})`, result: filas.reduce((s,f)=>s+(f.r.comp||0),0)};
  tr.getCell(17).value = {formula:`O${T}-P${T}`, result: filas.reduce((s,f)=>s+(f.r.cjsTot||0),0)-filas.reduce((s,f)=>s+(f.r.comp||0),0)};
  { const ha = filas.reduce((s,f)=>s+(f.r.ha||0),0), tot = filas.reduce((s,f)=>s+(f.r.cjsTot||0),0);
    tr.getCell(14).value = {formula:`IF(J${T}>0,O${T}/J${T},"")`, result: ha ? tot/ha : ''}; }
  tr.font = {bold:true}; tr.eachCell(c=>{ c.border = {top:{style:'medium'}}; });
  tr.getCell(10).numFmt='0.00'; [14,15,16,17].forEach(k=>tr.getCell(k).numFmt='#,##0;[Red]-#,##0');
  const anchos = [34,10,28,16,18,10,10,10,10,11,11,12,10,10,12,14,12,24,12,14,10];
  anchos.forEach((w,i)=>ws.getColumn(i+1).width = w);
  ws.autoFilter = {from:{row:4,column:1}, to:{row:U<5?4:U, column:enc.length}};
  const blob = new Blob([await wb.xlsx.writeBuffer()], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `estimacion_uva_${fechaLocalHoy()}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 2000);
}

function initEstimacionUva(){
  $('uvaFiltroProd').addEventListener('change', ()=>dibujarPlanillaUva(null));
  $('uvaFiltroVar').addEventListener('change', ()=>dibujarPlanillaUva(null));
  $('uvaVerPredio').addEventListener('change', e=>{ uvaVerPredio = e.target.checked; try{ localStorage.setItem('cf_uvaVerPredio', uvaVerPredio?'1':'0'); }catch(_){} $('uvaTabla').querySelector('table')?.classList.toggle('sin-predio', !uvaVerPredio); });
  $('btnUvaExcel').addEventListener('click', exportarPlanillaUva);
  $('btnUvaRefrescar').addEventListener('click', ()=>dibujarPlanillaUva(true));
  $('btnUvaGuardarCfg').addEventListener('click', guardarConfigUva);
}
