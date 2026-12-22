// =====================================================================
//  RESUMEN DE LA TEMPORADA · solo admin.html
//  Filtros: temporada, especie, productor y variedad.
//  Junto a los filtros: total estimado según el filtro (cajas en uva, kg en las demás).
//  Tarjetas de uva: conteo + bayas por racimo + "Estimación" (peso racimo, % embalaje, cajas/ha).
//  Las estimaciones salen de la pestaña Estimaciones (mismo cálculo).
// =====================================================================

let resLabores = [];
let resUva = [];          // filas de estimación uva (de la temporada elegida)
let resKilos = {};        // {especie: {cuartelId: {c, e, kgBin}}}
let resTempUva = null;
let resCuarteles = [];

async function renderResumen(){
  resLabores = await listLabores(true);
  resCuarteles = await listCuarteles(true);
  const temps = [...new Set(resLabores.map(c=>c.temporada).filter(Boolean))].sort().reverse();
  rellenar($('resTemporada'), temps.length ? temps.map(t=>`<option>${esc(t)}</option>`).join('') : '<option value="">—</option>');
  rellenar($('resEspecie'), opcionesEsp('Todas'));
  pintarOpcionesResumen();
  ['resTemporada','resEspecie','resProductor','resVariedad'].forEach(id=>$(id).onchange = async ()=>{
    if(id==='resEspecie' || id==='resProductor') pintarOpcionesResumen();
    if(id==='resTemporada') resTempUva = null;
    await dibujarResumen();
  });
  $('resTotales').innerHTML = '<div class="res-cargando">Calculando estimaciones…</div>';
  // kilos de pera, kiwi y ciruela (mismo cálculo que Estimaciones)
  resKilos = {};
  for(const esp of ['pera','kiwi','ciruela']) resKilos[esp] = await kilosEspecie(esp);
  resTempUva = null;
  await dibujarResumen();
}
// productor y variedad dependen de lo elegido antes (especie → productor → variedad)
function pintarOpcionesResumen(){
  const esp = $('resEspecie').value, prodSel = $('resProductor').value, varSel = $('resVariedad').value;
  const cs = resCuarteles.filter(c=>c.activo!==false);
  const fuente = [...resLabores.map(l=>({especie:l.especie, productor:l.productor, variedad:l.variedad})), ...cs.map(c=>({especie:c.especie, productor:c.productor, variedad:c.variedad}))];
  const prods = [...new Set(fuente.filter(x=>!esp||x.especie===esp).map(x=>x.productor).filter(Boolean))].sort();
  rellenar($('resProductor'), opciones(prods, 'Todos'));
  if(prods.includes(prodSel)) $('resProductor').value = prodSel;
  const prod = $('resProductor').value;
  const vars = [...new Set(fuente.filter(x=>(!esp||x.especie===esp) && (!prod||x.productor===prod)).map(x=>x.variedad).filter(Boolean))].sort();
  rellenar($('resVariedad'), opciones(vars, 'Todas'));
  if(vars.includes(varSel)) $('resVariedad').value = varSel;
}
const resFiltro = () => ({temp:$('resTemporada').value, esp:$('resEspecie').value, prod:$('resProductor').value, vari:$('resVariedad').value});
const pasaFiltro = (x, f) => (!f.esp||x.especie===f.esp) && (!f.prod||x.productor===f.prod) && (!f.vari||x.variedad===f.vari);

async function dibujarResumen(){
  const f = resFiltro();
  if(resTempUva !== f.temp){ resUva = await filasEstimacionUva(resLabores, f.temp); resTempUva = f.temp; }
  const ls = resLabores.filter(l=>l.temporada===f.temp && pasaFiltro(l, f));
  pintarTotalesResumen(f);
  $('resumenTarjetas').innerHTML = tarjetasResumenAdmin(ls, f);
}

/* ---------------- agregados de estimación ---------------- */
function agregadoUva(filas){
  const pond = (k)=>{ let s=0, w=0; filas.forEach(x=>{ const v = x.r[k]; if(v===null||v===undefined) return; const p = x.r.ha || 1; s += v*p; w += p; }); return w ? s/w : null; };
  const conCajas = filas.filter(x=>x.r.cjsTot!==null);
  const cajas = conCajas.reduce((s,x)=>s+x.r.cjsTot,0);
  const haCon = conCajas.reduce((s,x)=>s+(x.r.ha||0),0);
  const sinHa = filas.filter(x=>x.r.cjsHa!==null && x.r.cjsTot===null);
  return {n: filas.length, nCon: conCajas.length, peso: pond('peso'), emb: pond('emb'),
    cajas: conCajas.length ? cajas : null, ha: filas.reduce((s,x)=>s+(x.r.ha||0),0), haCon,
    cajasHa: haCon ? cajas/haCon : (sinHa.length ? sinHa.reduce((s,x)=>s+x.r.cjsHa,0)/sinHa.length : null),
    comp: filas.reduce((s,x)=>s+(x.r.comp||0),0)};
}
function agregadoKg(items){
  const con = items.filter(x=>x.e.kgTot!==null);
  const kg = con.reduce((s,x)=>s+x.e.kgTot,0), haCon = con.reduce((s,x)=>s+(x.e.ha||0),0);
  const bins = con.reduce((s,x)=>s+x.e.kgTot/(x.kgBin||450),0);
  const conHa = items.filter(x=>x.e.kgHa!==null);
  return {n: items.length, nCon: con.length, kg: con.length ? kg : null, bins: con.length ? bins : null,
    ha: items.reduce((s,x)=>s+(num(x.c.hectareas)||0),0),
    kgHa: haCon ? kg/haCon : (conHa.length ? conHa.reduce((s,x)=>s+x.e.kgHa,0)/conHa.length : null)};
}
const filasUvaDe = (f, variedad) => resUva.filter(x=>pasaFiltro({especie:'uva', productor:x.c.productor, variedad:x.c.variedad}, f) && (!variedad || x.c.variedad===variedad));
const kilosDe = (esp, f, variedad) => Object.values(resKilos[esp]||{}).filter(x=>pasaFiltro({especie:esp, productor:x.c.productor, variedad:x.c.variedad}, f) && (!variedad || x.c.variedad===variedad));

/* ---------------- total junto a los filtros ---------------- */
function pintarTotalesResumen(f){
  const esps = f.esp ? [f.esp] : Object.keys(ESPECIES);
  const titulo = [f.esp?nombreEsp(f.esp):'Todas las especies', f.prod||'todos los productores', f.vari||(f.esp?'todas las variedades':'')].filter(Boolean).join(' · ');
  const bloques = esps.map(esp=>{
    if(esp==='uva'){
      const a = agregadoUva(filasUvaDe(f)); if(!a.n) return '';
      return `<div class="res-tot"><div class="res-tot-esp">${icoEsp('uva')} ${nombreEsp('uva')}</div>
        <div class="res-tot-v">${a.cajas===null?'—':fmt(a.cajas,0)}</div><div class="res-tot-l">cajas totales (${fmt(CFG_UVA.kgCaja,1)} kg)</div>
        <div class="res-tot-d">${a.cajasHa===null?'—':fmt(a.cajasHa,0)} cajas/ha · ${fmt(a.haCon||a.ha,1)} ha · ${a.nCon}/${a.n} cuarteles${a.comp?` · comprometidas ${fmt(a.comp,0)}`:''}</div></div>`;
    }
    const a = agregadoKg(kilosDe(esp, f)); if(!a.n) return '';
    return `<div class="res-tot"><div class="res-tot-esp">${icoEsp(esp)} ${nombreEsp(esp)}</div>
      <div class="res-tot-v">${a.kg===null?'—':fmt(a.kg,0)}</div><div class="res-tot-l">kg totales</div>
      <div class="res-tot-d">${a.kgHa===null?'—':fmt(a.kgHa,0)} kg/ha · ${a.bins===null?'—':fmt(a.bins,0)} bins · ${a.nCon}/${a.n} cuarteles</div></div>`;
  }).filter(Boolean);
  $('resTotales').innerHTML = bloques.length
    ? `<div class="res-tot-tit">Estimación · ${esc(titulo)}</div><div class="res-tot-fila">${bloques.join('')}</div>`
    : '<div class="res-tot-tit">Sin cuarteles para esta selección.</div>';
}

/* ---------------- tarjetas ---------------- */
function tarjetasResumenAdmin(conteos, f){
  if(!conteos.length) return '<div class="empty">Aún no hay conteos guardados para esta selección.</div>';
  const grupos = {};
  conteos.forEach(c=>{ const k=c.especie+'|'+c.variedad; (grupos[k]=grupos[k]||{especie:c.especie, variedad:c.variedad, labores:[]}).labores.push(c); });
  return '<div class="grid">' + Object.values(grupos).sort((a,b)=>(a.especie+a.variedad).localeCompare(b.especie+b.variedad)).map(g=>{
    const r = resumenLabor(g.especie, g.labores.flatMap(l=>l.muestras||[]));
    const uva = g.especie==='uva';
    const cab = `<div class="vname">${icoEsp(g.especie)} ${esc(g.variedad)}</div>
      <div style="font-size:12px;color:var(--muted);">${nombreEsp(g.especie)} · ${g.labores.length} labor(es) · ${new Set(g.labores.map(l=>l.cuartelId)).size} cuartel(es)</div>`;
    if(uva){
      const a = agregadoUva(filasUvaDe(f, g.variedad));
      return `<div class="varcard">${cab}
        <div class="vmeta"><div>Plantas<span>${r.n}</span></div><div>Racimos/planta<span>${fmt(r.prom)}</span></div><div>CV<span>${r.cv===null?'—':fmt(r.cv,0)+'%'}</span></div>
          <div>Bayas por racimo<span>${r.bayasProm===null?'—':fmt(r.bayasProm)}</span>${r.bayasProm===null?'':`<small class="res-mini">${r.nRacimosBayas} racimos contados</small>`}</div></div>
        ${distBarUva(r)}
        <div class="res-est"><div class="res-est-tit">Estimación</div>
          <div class="vmeta"><div>Peso racimo<span>${a.peso===null?'—':fmt(a.peso,2)+' kg'}</span></div><div>% embalaje<span>${a.emb===null?'—':fmt(a.emb,0)+'%'}</span></div>
            <div>Cajas/ha<span>${a.cajasHa===null?'—':fmt(a.cajasHa,0)}</span></div><div>Cajas totales<span>${a.cajas===null?'—':fmt(a.cajas,0)}</span></div></div>
          ${a.nCon<a.n ? `<div class="res-mini">Cajas de ${fmt(CFG_UVA.kgCaja,1)} kg en ${fmt(a.haCon,2)} ha · ${a.n-a.nCon} de ${a.n} cuartel(es) sin cajas: falta peso de racimo, distancias o ha en Estimaciones → Uva.</div>` : `<div class="res-mini">Cajas de ${fmt(CFG_UVA.kgCaja,1)} kg en ${fmt(a.haCon||a.ha,2)} ha</div>`}
        </div></div>`;
    }
    const a = agregadoKg(kilosDe(g.especie, f, g.variedad));
    return `<div class="varcard">${cab}
      <div class="vmeta"><div>Plantas<span>${r.n}</span></div><div>Frutos/planta<span>${fmt(r.prom)}</span></div><div>CV<span>${r.cv===null?'—':fmt(r.cv,0)+'%'}</span></div></div>
      <div class="res-est"><div class="res-est-tit">Estimación</div>
        <div class="vmeta"><div>kg/ha<span>${a.kgHa===null?'—':fmt(a.kgHa,0)}</span></div><div>kg totales<span>${a.kg===null?'—':fmt(a.kg,0)}</span></div></div>
        ${a.nCon<a.n ? `<div class="res-mini">${a.n-a.nCon} de ${a.n} cuartel(es) sin kilos: faltan mediciones de peso o datos del cuartel en Estimaciones.</div>` : ''}
      </div></div>`;
  }).join('') + '</div>';
}
