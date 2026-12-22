// =====================================================================
//  MOVER PLANTAS ENTRE LABORES · solo admin.html (pestaña Labores)
//  Para corregir conteos hechos en el cuartel equivocado:
//   - Juntar con otra labor (ej.: 9 plantas de "Sweet Globe lado Crimson" → la labor de Crimson)
//   - Pasar a otro cuartel (si se mueven todas, la labor cambia de cuartel; si son algunas, se crea
//     una labor nueva en ese cuartel con la misma fecha y responsable)
//  Cada cambio queda anotado en la labor (cambiosAdmin). La labor que queda sin plantas se borra.
// =====================================================================

let movLabor = null;

function datosCuartelLabor(c){
  return {cuartelId: c.id, cuartelNombre: c.nombre||'', productor: c.productor||'', zona: c.zona||'', variedad: c.variedad||'',
          hacuartel: c.hectareas||null, densidad: densidadDe(c)};
}
function recalculo(especie, muestras){ const r = resumenLabor(especie, muestras); return {nPlantas: r.n, promedioPlanta: r.prom}; }
const etiquetaLabor = l => `${fCortaAdm(l.fecha)} · ${l.productor||'s/n'} · ${l.cuartelNombre||'—'} (${l.variedad||'—'}) · ${l.responsable||'sin responsable'} · ${(l.muestras||[]).length} pl`;
const valorTxt = (esp, m) => esp==='uva' ? `${m.racimos||0} racimos` : `${m.frutos||0} frutos`;

window.moverPlantas = async id=>{
  const ls = await listLabores(true);
  const l = ls.find(x=>x.id===id); if(!l) return;
  if(!(l.muestras||[]).length){ alert('Esta labor no tiene plantas.'); return; }
  movLabor = l;
  const cs = (await listCuarteles(true)).filter(c=>c.especie===l.especie && c.activo!==false);
  // otras labores de la misma especie: primero las del mismo día y responsable
  const otras = ls.filter(x=>x.id!==l.id && x.especie===l.especie)
    .sort((a,b)=>{ const pa = (a.fecha===l.fecha?2:0)+(a.responsable===l.responsable?1:0), pb = (b.fecha===l.fecha?2:0)+(b.responsable===l.responsable?1:0);
      return pb-pa || (b.fecha||'').localeCompare(a.fecha||''); });
  const html = `<p class="sub" style="margin-top:0;">Origen: <b>${esc(etiquetaLabor(l))}</b></p>
    <div class="mov-paso">1. ¿Qué plantas quieres mover?</div>
    <div class="actions" style="margin:0 0 6px;"><button class="btn btn-secondary btn-sm" id="movTodas">Marcar todas</button><button class="btn btn-secondary btn-sm" id="movNinguna">Ninguna</button></div>
    <div class="mov-lista">${l.muestras.map((m,i)=>`<label class="chk"><input type="checkbox" class="mov-chk" value="${i}" checked> Planta ${i+1} · H${esc(m.hilera??'—')} P${esc(m.planta??'—')} · ${valorTxt(l.especie,m)}${m.gps?.t?' · '+new Date(m.gps.t).toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit',hour12:false}):''}</label>`).join('')}</div>
    <div class="mov-paso">2. ¿A dónde van?</div>
    <label class="chk"><input type="radio" name="movModo" value="labor" checked> Juntar con otra labor</label>
    <select id="movLaborDest" style="width:100%;margin:4px 0 10px;">${otras.length ? otras.map(x=>`<option value="${x.id}">${esc(etiquetaLabor(x))}</option>`).join('') : '<option value="">No hay otras labores de esta especie</option>'}</select>
    <label class="chk"><input type="radio" name="movModo" value="cuartel"> Pasar a otro cuartel</label>
    <select id="movCuartelDest" style="width:100%;margin:4px 0 4px;">${cs.filter(c=>c.id!==l.cuartelId).map(c=>`<option value="${c.id}">${esc(c.productor||'s/n')} · ${esc(c.nombre)} (${esc(c.variedad)})</option>`).join('') || '<option value="">No hay otros cuarteles de esta especie</option>'}</select>
    <p class="sub" style="margin:2px 0 8px;">Si mueves todas, la labor cambia de cuartel. Si mueves algunas, se crea una labor nueva en ese cuartel con la misma fecha y responsable.</p>
    <div id="movResumen" class="note-box" aria-live="polite"></div>
    <div class="actions"><button class="btn btn-primary" id="movConfirmar">Mover plantas</button></div>`;
  abrirModal('Mover plantas', html);
  const actualizar = ()=>{
    const sel = [...document.querySelectorAll('.mov-chk:checked')].length;
    const modo = document.querySelector('input[name=movModo]:checked').value;
    const dest = modo==='labor' ? otras.find(x=>x.id===$('movLaborDest').value) : cs.find(c=>c.id===$('movCuartelDest').value);
    const resto = l.muestras.length - sel;
    $('movResumen').innerHTML = !sel ? 'Marca al menos una planta.' : !dest ? 'Elige el destino.' :
      modo==='labor'
        ? `Se moverán <b>${sel}</b> planta(s) a la labor de <b>${esc(dest.cuartelNombre||'')} (${esc(dest.variedad||'')})</b>, que quedará con ${(dest.muestras||[]).length+sel} plantas. ${resto?`La labor de origen queda con ${resto}.`:'La labor de origen queda vacía y se borra.'}`
        : resto ? `Se creará una labor nueva en <b>${esc(dest.nombre)} (${esc(dest.variedad)})</b> con ${sel} planta(s). La labor de origen queda con ${resto}.`
                : `La labor completa (${sel} plantas) pasará al cuartel <b>${esc(dest.nombre)} (${esc(dest.variedad)})</b>.`;
  };
  document.querySelectorAll('.mov-chk, input[name=movModo]').forEach(i=>i.addEventListener('change', actualizar));
  ['movLaborDest','movCuartelDest'].forEach(i=>$(i).addEventListener('change', ()=>{ document.querySelector(`input[name=movModo][value=${i==='movLaborDest'?'labor':'cuartel'}]`).checked = true; actualizar(); }));
  $('movTodas').onclick = ()=>{ document.querySelectorAll('.mov-chk').forEach(c=>c.checked=true); actualizar(); };
  $('movNinguna').onclick = ()=>{ document.querySelectorAll('.mov-chk').forEach(c=>c.checked=false); actualizar(); };
  $('movConfirmar').onclick = ()=>confirmarMover(otras, cs);
  actualizar();
};

async function confirmarMover(otras, cs){
  const l = movLabor;
  const idx = [...document.querySelectorAll('.mov-chk:checked')].map(c=>+c.value);
  if(!idx.length){ alert('Marca al menos una planta.'); return; }
  const modo = document.querySelector('input[name=movModo]:checked').value;
  const mover = l.muestras.filter((m,i)=>idx.includes(i));
  const quedan = l.muestras.filter((m,i)=>!idx.includes(i));
  const ahora = new Date().toISOString();
  const nota = (accion, extra) => ({t: ahora, por: correoActual, accion, plantas: mover.length, ...extra});
  const btn = $('movConfirmar'); btn.disabled = true; btn.textContent = 'Moviendo…';
  let ok = true;
  try{
    if(modo==='labor'){
      const d = otras.find(x=>x.id===$('movLaborDest').value);
      if(!d){ alert('Elige la labor de destino.'); return; }
      if(!confirm(`¿Mover ${mover.length} planta(s) a la labor de ${d.cuartelNombre} (${d.variedad}) del ${fCortaAdm(d.fecha)}?`)) return;
      const muestrasD = [...(d.muestras||[]), ...mover];
      // primero se escribe el destino; después se descuenta del origen (así nunca se pierden plantas)
      ok = await escrituraOffline(()=>db.collection(COL_CONTEOS).doc(d.id).set({...d, muestras: muestrasD, ...recalculo(d.especie, muestrasD), actualizadoEn: ahora,
        cambiosAdmin: [...(d.cambiosAdmin||[]), nota('recibe plantas', {desdeLabor: l.id, desdeCuartel: l.cuartelNombre||''})]}));
      if(ok) ok = await quitarDeOrigen(l, quedan, nota('entrega plantas', {haciaLabor: d.id, haciaCuartel: d.cuartelNombre||''}));
    } else {
      const c = cs.find(x=>x.id===$('movCuartelDest').value);
      if(!c){ alert('Elige el cuartel de destino.'); return; }
      if(!quedan.length){
        if(!confirm(`¿Pasar la labor completa (${mover.length} plantas) al cuartel ${c.nombre} (${c.variedad})?`)) return;
        ok = await escrituraOffline(()=>db.collection(COL_CONTEOS).doc(l.id).set({...l, ...datosCuartelLabor(c), actualizadoEn: ahora,
          cambiosAdmin: [...(l.cambiosAdmin||[]), nota('cambia de cuartel', {desdeCuartel: l.cuartelNombre||'', haciaCuartel: c.nombre||''})]}));
      } else {
        if(!confirm(`¿Crear una labor nueva en ${c.nombre} (${c.variedad}) con ${mover.length} planta(s)?`)) return;
        const nueva = {...l, id: nuevoId('lab'), ...datosCuartelLabor(c), muestras: mover, ...recalculo(l.especie, mover), creadoEn: ahora, actualizadoEn: ahora,
          cambiosAdmin: [nota('creada al mover plantas', {desdeLabor: l.id, desdeCuartel: l.cuartelNombre||''})]};
        ok = await escrituraOffline(()=>db.collection(COL_CONTEOS).doc(nueva.id).set(nueva));
        if(ok) ok = await quitarDeOrigen(l, quedan, nota('entrega plantas', {haciaLabor: nueva.id, haciaCuartel: c.nombre||''}));
      }
    }
  } finally { btn.disabled = false; btn.textContent = 'Mover plantas'; }
  if(!ok){ alert('No se pudo completar el movimiento. Revisa la conexión y que las reglas de Firestore estén publicadas.'); return; }
  $('modalDetalle').style.display = 'none';
  cacheLabores = null; renderLabores();
  alert('Plantas movidas.');
}
async function quitarDeOrigen(l, quedan, nota){
  if(!quedan.length) return escrituraOffline(()=>db.collection(COL_CONTEOS).doc(l.id).delete());
  return escrituraOffline(()=>db.collection(COL_CONTEOS).doc(l.id).set({...l, muestras: quedan, ...recalculo(l.especie, quedan), actualizadoEn: new Date().toISOString(),
    cambiosAdmin: [...(l.cambiosAdmin||[]), nota]}));
}
