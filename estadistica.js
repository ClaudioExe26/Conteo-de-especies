// =====================================================================
//  ESTADÍSTICA DE CONTEOS · solo admin.html
//  Mediana, moda, promedio ponderado (datos agrupados), tabla de frecuencias
//  (regla de Sturges) y gráfico nativo de Excel: histograma + curva normal.
// =====================================================================

/* ---------------- cálculo ---------------- */
function erfAprox(x){ // Abramowitz-Stegun 7.1.26
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1/(1+0.3275911*x);
  const y = 1 - (((((1.061405429*t - 1.453152027)*t) + 1.421413741)*t - 0.284496736)*t + 0.254829592)*t*Math.exp(-x*x);
  return s*y;
}
const normalCDF = (x, mu, sd) => 0.5*(1+erfAprox((x-mu)/(sd*Math.SQRT2)));

function estadisticaValores(valsIn){
  const v = valsIn.map(Number).filter(x=>!isNaN(x)).sort((a,b)=>a-b);
  const n = v.length;
  if(!n) return null;
  const suma = v.reduce((s,x)=>s+x,0), prom = suma/n;
  const mediana = n%2 ? v[(n-1)/2] : (v[n/2-1]+v[n/2])/2;
  const de = n>1 ? Math.sqrt(v.reduce((s,x)=>s+(x-prom)**2,0)/(n-1)) : 0;
  // moda: valor(es) más repetido(s)
  const frec = {}; v.forEach(x=>frec[x]=(frec[x]||0)+1);
  const maxF = Math.max(...Object.values(frec));
  const modas = maxF>1 ? Object.keys(frec).filter(k=>frec[k]===maxF).map(Number).sort((a,b)=>a-b) : [];
  // clases: regla de Sturges, intervalos de números enteros (ej. 33–35)
  const min = v[0], max = v[n-1], rango = max-min;
  const k = Math.max(1, Math.round(1 + 3.322*Math.log10(n)));
  const ancho = Math.max(1, Math.ceil((rango+1)/k));
  const clases = [];
  for(let li=min; li<=max; li+=ancho){
    const ls = li+ancho-1;
    const f = v.filter(x=>x>=li && x<=ls).length;
    const esperado = de>0 ? n*(normalCDF(ls+0.5,prom,de) - normalCDF(li-0.5,prom,de)) : (prom>=li&&prom<=ls?n:0);
    clases.push({li, ls, marca:(li+ls)/2, f, esperado});
  }
  let acum = 0; clases.forEach(c=>{ c.fr = c.f/n; acum += c.f; c.Fr = acum/n; });
  // promedio ponderado (datos agrupados): Σ(marca de clase × frecuencia) / n
  const promPond = clases.reduce((s,c)=>s+c.marca*c.f,0)/n;
  // moda de datos agrupados (fórmula de Czuber) sobre la clase de mayor frecuencia
  const im = clases.reduce((b,c,i)=>c.f>clases[b].f?i:b,0);
  const d1 = clases[im].f - (im>0?clases[im-1].f:0), d2 = clases[im].f - (im<clases.length-1?clases[im+1].f:0);
  const modaAgr = (d1+d2)>0 ? (clases[im].li-0.5) + d1/(d1+d2)*ancho : clases[im].marca;
  return {n, suma, min, max, rango, prom, mediana, de, cv: prom>0?de/prom*100:null, modas, modaFrec:maxF, k: clases.length, ancho, clases, promPond, modaAgr};
}
const unirY = a => a.length<=1 ? a.join('') : a.slice(0,-1).join(', ') + ' y ' + a[a.length-1];
const textoModa = e => e.modas.length ? unirY(e.modas) + ` (se repite${e.modas.length>1?'n':''} ${e.modaFrec} veces)` : 'Sin moda (ningún valor se repite)';
const valorPlantaEst = (esp, m) => esp==='uva' ? (Number(m.racimos)||0) : (Number(m.frutos)||0);

/* ---------------- hoja "Estadística" ---------------- */
// Devuelve la lista de gráficos a insertar después (ExcelJS no crea gráficos)
function construirHojaEstadistica(wb, labores, logoId){
  const ws = wb.addWorksheet('Estadística', {pageSetup:{orientation:'landscape', paperSize:9, fitToPage:true, fitToWidth:1, fitToHeight:0, margins:{left:0.4,right:0.4,top:0.5,bottom:0.5,header:0.2,footer:0.2}}});
  const MAG = 'FFC2185B';
  ws.mergeCells('A1:H2'); ws.getRow(1).height = 24; ws.getRow(2).height = 24;
  if(logoId!==null) ws.addImage(logoId,{tl:{col:0.1,row:0.1},ext:{width:140,height:46}});
  ws.unMergeCells('A1:H2'); ws.mergeCells('C1:N2');
  ws.getCell('C1').value = 'Estadística de los conteos por planta'; ws.getCell('C1').font = {bold:true, size:14, color:{argb:MAG}}; ws.getCell('C1').alignment = {vertical:'middle'};
  ws.getCell('A3').value = 'Clases según la regla de Sturges (k = 1 + 3,322·log n). Promedio ponderado = Σ(marca de clase × plantas) ÷ n. Curva normal = plantas esperadas en cada clase con el promedio y la desviación de los datos.';
  ws.getCell('A3').font = {italic:true, size:9.5, color:{argb:'FF7A6B76'}};
  [34,30,3,12,9,9,9,10,11,12,18,3].forEach((w,i)=> ws.getColumn(i+1).width = w);
  const enc = c => { c.fill={type:'pattern',pattern:'solid',fgColor:{argb:MAG}}; c.font={color:{argb:'FFFFFFFF'},bold:true}; c.alignment={horizontal:'center',vertical:'middle',wrapText:true}; };
  const borde = {top:{style:'thin',color:{argb:'FFEAD9E4'}},bottom:{style:'thin',color:{argb:'FFEAD9E4'}}};

  // grupos: cada labor + cada especie/variedad con más de una labor (todas juntas)
  const grupos = [];
  const fCl = f => f ? f.slice(8,10)+'-'+f.slice(5,7)+'-'+f.slice(0,4) : '';
  labores.forEach(l=> grupos.push({titulo:`Labor ${fCl(l.fecha)} · ${l.productor||''} · cuartel ${l.cuartelNombre||''} · ${l.variedad||''} · ${l.responsable||''}`,
    corto:`${l.variedad||''} · ${l.responsable||''} · ${fCl(l.fecha)}`, especie:l.especie, vals:(l.muestras||[]).map(m=>valorPlantaEst(l.especie,m))}));
  const porVar = {};
  labores.forEach(l=>{ const k = l.especie+'|'+l.variedad; (porVar[k]=porVar[k]||{especie:l.especie, variedad:l.variedad, ls:[]}).ls.push(l); });
  Object.values(porVar).filter(g=>g.ls.length>1).forEach(g=> grupos.push({titulo:`Todas las labores de ${g.variedad} (${g.ls.length} labores juntas)`, corto:`${g.variedad} · ${g.ls.length} labores juntas`, especie:g.especie, juntas:true,
    vals: g.ls.flatMap(l=>(l.muestras||[]).map(m=>valorPlantaEst(l.especie,m))),
    promPondLabores: (()=>{ const t = g.ls.reduce((s,l)=>s+(l.muestras||[]).length,0); return t ? g.ls.reduce((s,l)=>{ const vs=(l.muestras||[]).map(m=>valorPlantaEst(l.especie,m)); return s + (vs.reduce((a,b)=>a+b,0)/Math.max(vs.length,1))*vs.length; },0)/t : null; })()}));

  const graficos = [];
  let fila = 5;
  grupos.forEach(g=>{
    const e = estadisticaValores(g.vals); if(!e) return;
    const unidad = g.especie==='uva' ? 'Racimos' : 'Frutos';
    ws.getCell(fila,1).value = g.titulo; ws.getCell(fila,1).font = {bold:true, size:12, color:{argb:MAG}};
    fila++;
    const ini = fila;
    // indicadores (A-B)
    ws.getCell(fila,1).value = 'Indicador'; ws.getCell(fila,2).value = `${unidad} / planta`; enc(ws.getCell(fila,1)); enc(ws.getCell(fila,2));
    const ind = [
      ['Plantas (n)', e.n, '0'], ['Promedio', e.prom, '0.0'], ['Promedio ponderado (agrupado)', e.promPond, '0.0'],
      ...(g.promPondLabores!=null ? [['Promedio ponderado por labor (n plantas)', g.promPondLabores, '0.0']] : []),
      ['Mediana', e.mediana, '0.0'], ['Moda', textoModa(e)], ['Moda agrupada', e.modaAgr, '0.0'],
      ['Desviación estándar', e.de, '0.0'], ['CV %', e.cv, '0'], ['Mínimo', e.min, '0'], ['Máximo', e.max, '0'], ['Rango', e.rango, '0'],
      ['N° de clases (Sturges)', e.k, '0'], ['Ancho de clase', e.ancho, '0']
    ];
    ind.forEach((r,i)=>{ const rr = fila+1+i; ws.getCell(rr,1).value = r[0]; const c = ws.getCell(rr,2); c.value = typeof r[1]==='number' ? Math.round(r[1]*100)/100 : r[1]; if(r[2]) c.numFmt = r[2]; c.alignment={horizontal:'right'}; ws.getCell(rr,1).border = borde; c.border = borde; });
    // tabla de frecuencias (D-K)
    const encF = ['Clase', 'Desde', 'Hasta', 'Marca', 'Plantas', '% plantas', '% acumulado', 'Curva normal (plantas esperadas)'];
    encF.forEach((t,i)=>{ const c = ws.getCell(fila, 4+i); c.value = t; enc(c); });
    ws.getRow(fila).height = 34;
    const f0 = fila+1;
    e.clases.forEach((c,i)=>{
      const r = f0+i;
      ws.getCell(r,4).value = `${c.li}–${c.ls}`; ws.getCell(r,4).alignment = {horizontal:'center'};
      ws.getCell(r,5).value = c.li; ws.getCell(r,6).value = c.ls; ws.getCell(r,7).value = c.marca;
      ws.getCell(r,8).value = c.f; ws.getCell(r,8).font = {bold:true};
      ws.getCell(r,9).value = c.fr; ws.getCell(r,9).numFmt = '0%';
      ws.getCell(r,10).value = c.Fr; ws.getCell(r,10).numFmt = '0%';
      ws.getCell(r,11).value = Math.round(c.esperado*100)/100; ws.getCell(r,11).numFmt = '0.0';
      for(let cc=4; cc<=11; cc++) ws.getCell(r,cc).border = borde;
    });
    const fN = f0 + e.clases.length - 1;
    ws.getCell(fN+1,4).value = 'Total'; ws.getCell(fN+1,4).font = {bold:true};
    ws.getCell(fN+1,8).value = e.n; ws.getCell(fN+1,8).font = {bold:true};
    // gráfico a la derecha (columna M en adelante)
    const altoGraf = 17;
    graficos.push({hoja:'Estadística', titulo:`${unidad} por planta · ${g.corto}`, ejeX:`${unidad} por planta (clases)`, ejeY:'N° de plantas',
      catRef:`$D$${f0}:$D$${fN}`, barRef:`$H$${f0}:$H$${fN}`, lineRef:`$K$${f0}:$K$${fN}`,
      cats:e.clases.map(c=>`${c.li}–${c.ls}`), bars:e.clases.map(c=>c.f), line:e.clases.map(c=>Math.round(c.esperado*100)/100),
      desde:{col:12, row:ini-1}, hasta:{col:20, row:ini-1+altoGraf}});
    fila = Math.max(fila+1+ind.length, fN+2, ini+altoGraf) + 3;
  });
  return graficos;
}

/* ---------------- gráficos nativos (post-proceso del .xlsx con JSZip) ---------------- */
const escXml = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function xmlTitulo(t, sz){ return `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="1"/></a:pPr><a:r><a:rPr lang="es-CL" sz="${sz}" b="1"/><a:t>${escXml(t)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`; }
function xmlCacheStr(arr){ return `<c:strCache><c:ptCount val="${arr.length}"/>${arr.map((v,i)=>`<c:pt idx="${i}"><c:v>${escXml(v)}</c:v></c:pt>`).join('')}</c:strCache>`; }
function xmlCacheNum(arr){ return `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${arr.length}"/>${arr.map((v,i)=>`<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache>`; }
function xmlGrafico(g){
  const hoja = `'${g.hoja.replace(/'/g,"''")}'`;
  const cat = `<c:cat><c:strRef><c:f>${escXml(hoja)}!${g.catRef}</c:f>${xmlCacheStr(g.cats)}</c:strRef></c:cat>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<c:roundedCorners val="0"/>
<c:chart>${xmlTitulo(g.titulo, 1100)}<c:autoTitleDeleted val="0"/>
<c:plotArea><c:layout/>
<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>
<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>Plantas</c:v></c:tx>
<c:spPr><a:solidFill><a:srgbClr val="E8A3C4"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="C2185B"/></a:solidFill></a:ln></c:spPr><c:invertIfNegative val="0"/>
<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900" b="1"/></a:pPr><a:endParaRPr lang="es-CL"/></a:p></c:txPr><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>
${cat}<c:val><c:numRef><c:f>${escXml(hoja)}!${g.barRef}</c:f>${xmlCacheNum(g.bars)}</c:numRef></c:val></c:ser>
<c:gapWidth val="8"/><c:axId val="5001"/><c:axId val="5002"/></c:barChart>
<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>
<c:ser><c:idx val="1"/><c:order val="1"/><c:tx><c:v>Curva normal (campana de Gauss)</c:v></c:tx>
<c:spPr><a:ln w="31750" cap="rnd"><a:solidFill><a:srgbClr val="3B0F30"/></a:solidFill><a:round/></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>
${cat}<c:val><c:numRef><c:f>${escXml(hoja)}!${g.lineRef}</c:f>${xmlCacheNum(g.line)}</c:numRef></c:val><c:smooth val="1"/></c:ser>
<c:marker val="1"/><c:axId val="5001"/><c:axId val="5002"/></c:lineChart>
<c:catAx><c:axId val="5001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/>${xmlTitulo(g.ejeX, 900)}<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="5002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>
<c:valAx><c:axId val="5002"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln><a:solidFill><a:srgbClr val="EAD9E4"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>${xmlTitulo(g.ejeY, 900)}<c:numFmt formatCode="0" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="5001"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>
</c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>
<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="EAD9E4"/></a:solidFill></a:ln></c:spPr>
</c:chartSpace>`;
}
function xmlAncla(g, rid, id){
  return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${g.desde.col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${g.desde.row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${g.hasta.col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${g.hasta.row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="Gráfico ${id}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${rid}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
}
async function agregarGraficosXlsx(buffer, graficos){
  if(!graficos.length || typeof JSZip==='undefined') return buffer;
  const zip = await JSZip.loadAsync(buffer);
  const wbXml = await zip.file('xl/workbook.xml').async('string');
  const wbRels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
  let ct = await zip.file('[Content_Types].xml').async('string');
  const porHoja = {};
  graficos.forEach(g=>(porHoja[g.hoja]=porHoja[g.hoja]||[]).push(g));
  let nChart = 1;
  for(const [hoja, gs] of Object.entries(porHoja)){
    // ubicar el XML de la hoja
    const mSheet = [...wbXml.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)].find(m=>m[1]===escXml(hoja) || m[1]===hoja);
    if(!mSheet) continue;
    const rel = [...wbRels.matchAll(/<Relationship [^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)].find(m=>m[1]===mSheet[2]);
    if(!rel) continue;
    const sheetPath = 'xl/' + rel[2].replace(/^\/?xl\//,'').replace(/^\.\//,'');
    const sheetName = sheetPath.split('/').pop();
    const sheetRelsPath = `xl/worksheets/_rels/${sheetName}.rels`;
    let sheetXml = await zip.file(sheetPath).async('string');
    let sheetRels = zip.file(sheetRelsPath) ? await zip.file(sheetRelsPath).async('string') : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
    // dibujo existente de la hoja (el logo) o uno nuevo
    let drawingPath, drawingXml;
    const mDraw = [...sheetRels.matchAll(/<Relationship [^>]*Id="([^"]+)"[^>]*Type="[^"]*\/drawing"[^>]*Target="([^"]+)"/g)][0]
               || [...sheetRels.matchAll(/<Relationship [^>]*Type="[^"]*\/drawing"[^>]*Target="([^"]+)"[^>]*Id="([^"]+)"/g)].map(m=>[m[0],m[2],m[1]])[0];
    if(mDraw){
      drawingPath = 'xl/drawings/' + mDraw[2].split('/').pop();
      drawingXml = await zip.file(drawingPath).async('string');
    } else {
      let i = 1; while(zip.file(`xl/drawings/drawing${i}.xml`)) i++;
      drawingPath = `xl/drawings/drawing${i}.xml`;
      drawingXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"></xdr:wsDr>';
      sheetRels = sheetRels.replace('</Relationships>', `<Relationship Id="rIdDibujoGraf" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${i}.xml"/></Relationships>`);
      sheetXml = sheetXml.replace('</worksheet>', '<drawing r:id="rIdDibujoGraf"/></worksheet>');
      if(!/xmlns:r=/.test(sheetXml.slice(0,600))) sheetXml = sheetXml.replace('<worksheet ', '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ');
      ct = ct.replace('</Types>', `<Override PartName="/${drawingPath}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);
    }
    const drawingName = drawingPath.split('/').pop();
    const drawingRelsPath = `xl/drawings/_rels/${drawingName}.rels`;
    let drawingRels = zip.file(drawingRelsPath) ? await zip.file(drawingRelsPath).async('string') : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
    let anclas = '';
    gs.forEach((g,j)=>{
      while(zip.file(`xl/charts/chart${nChart}.xml`)) nChart++;
      const rid = `rIdGraf${nChart}`;
      zip.file(`xl/charts/chart${nChart}.xml`, xmlGrafico(g));
      drawingRels = drawingRels.replace('</Relationships>', `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${nChart}.xml"/></Relationships>`);
      ct = ct.replace('</Types>', `<Override PartName="/xl/charts/chart${nChart}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`);
      anclas += xmlAncla(g, rid, 1000+nChart);
      nChart++;
    });
    drawingXml = drawingXml.replace('</xdr:wsDr>', anclas + '</xdr:wsDr>');
    zip.file(drawingPath, drawingXml); zip.file(drawingRelsPath, drawingRels);
    zip.file(sheetPath, sheetXml); zip.file(sheetRelsPath, sheetRels);
  }
  zip.file('[Content_Types].xml', ct);
  return await zip.generateAsync({type:'arraybuffer', compression:'DEFLATE'});
}
