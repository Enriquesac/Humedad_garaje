function validRow(r){
  return Array.isArray(r)&&r.length===4&&Number.isInteger(r[0])&&r[0]>=hourOf('2000-01-01')&&r[0]<hourOf('2100-01-01')&&
    SENSORS.includes(r[1])&&Number.isFinite(r[2])&&r[2]>=-60&&r[2]<=80&&Number.isFinite(r[3])&&r[3]>0&&r[3]<=100;
}
const clean=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
function sensorName(v){
  const txt=clean(v);
  if(/entrada|exterior|calle|outside/.test(txt))return 'Entrada';
  const m=txt.match(/(?:^|[^a-z])g[\s_-]*([123])(?=\D|$)/);
  return m?'G'+m[1]:null;
}
function toHour(date,timeCell,mac=false){
  let year,month,dayOfMonth,hour=0;
  if(typeof date==='number'&&date>1e9){
    return Math.floor(date/(date>1e11?HOUR:3600));
  }else if(typeof date==='number'){
    const parts=XLSX.SSF.parse_date_code(date,{date1904:mac});
    if(!parts)return NaN;
    ({y:year,m:month,d:dayOfMonth,H:hour}=parts);
  }else{
    const text=String(date??'').trim();
    const parts=text.match(/^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})(?:[T ,]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?(?:\s*(am|pm))?(?:Z|[+-]\d\d:?\d\d)?$/i);
    if(!parts||+parts[5]>=60||+parts[6]>=60)return NaN;
    [year,month,dayOfMonth]=parts[1].length===4?[+parts[1],+parts[2],+parts[3]]:[+parts[3],+parts[2],+parts[1]];
    if(year<100)year+=2000;
    hour=+(parts[4]||0);
    if(parts[7])hour=hour%12+(parts[7].toLowerCase()==='pm'?12:0);
  }
  if(timeCell!==undefined&&timeCell!==null&&timeCell!==''){
    if(typeof timeCell==='number')hour=timeCell<1?Math.floor(timeCell*24+1e-8):timeCell;
    else {
      const m=String(timeCell).trim().match(/^(\d{1,2})(?::(\d{2})(?::(\d{2}))?)?$/);
      if(!m||+m[2]>=60||+m[3]>=60)return NaN;
      hour=+m[1];
    }
  }
  if(hour<0||hour>=24||!Number.isInteger(hour))return NaN;
  const dt=new Date(Date.UTC(year,month-1,dayOfMonth,hour));
  return dt.getUTCMonth()===month-1&&dt.getUTCDate()===dayOfMonth?dt.getTime()/HOUR:NaN;
}
function parseReading(value){
  if(typeof value==='number')return value;
  const text=String(value??'').replace(/(\s|%|°|º|℃|c$)/gi,'').replace(',','.');
  return text?Number(text):NaN;
}
function parseSheet(matrix,filename,mac=false){
  let start,di,ti,ri,si,hi;
  for(let i=0;i<Math.min(matrix.length,40);i++){
    const cells=matrix[i].map(clean);
    di=cells.findIndex(v=>/fecha|date|timestamp|tiempo/.test(v));
    hi=cells.findIndex(v=>/^(hora|time)(\b|$)/.test(v));
    if(di===-1){di=hi;hi=-1}
    ti=cells.findIndex(v=>/temper|^temp|^t$|^t\s*\(?[°º℃]/.test(v)&&!/°f|fahrenheit/.test(v));
    ri=cells.findIndex(v=>/hum|^hr\b|^rh\b|^hr_|^rh_/.test(v)&&!/absol/.test(v));
    si=cells.findIndex(v=>/sensor|dispositivo|device|ubicacion|zona/.test(v));
    if(di!==-1&&ti!==-1&&ri!==-1&&new Set([di,ti,ri]).size===3){start=i;break}
  }
  if(start==null)return null;
  const fixed=sensorName(filename),result=[],errors=[];
  if(!fixed&&si<0)throw Error('Indica Entrada, G1, G2 o G3 en el nombre del archivo o en una columna Sensor.');
  for(let i=start+1;i<matrix.length;i++){
    const v=matrix[i];
    if(!v.some(cell=>String(cell??'').trim()))continue;
    const sensor=si<0||!v[si]?fixed:sensorName(v[si]);
    const row=[toHour(v[di],v[hi],mac),sensor,parseReading(v[ti]),parseReading(v[ri])];
    if(validRow(row))result.push(row);
    else errors.push(i+1);
  }
  if(errors.length)throw Error(`${errors.length} filas no válidas (${errors.slice(0,6).join(', ')}${errors.length>6?'…':''}). Revisa fecha, sensor, temperatura y HR.`);
  return result;
}
async function openBook(file){
  if(file.size>15e6)throw Error('El archivo supera 15 MB.');
  const buf=await file.arrayBuffer();
  let book;
  if(/\.csv$/i.test(file.name)){
    let text=new TextDecoder().decode(buf);
    if(text.includes('\ufffd'))text=new TextDecoder('windows-1252').decode(buf);
    const header=text.split(/\r?\n/).find(x=>(/temp/i.test(x)&&/hum|HR|RH/i.test(x))||/TS[123]/i.test(x))||text.split('\n')[0];
    const FS=header.includes(';')?';':header.includes('\t')?'\t':',';
    book=XLSX.read(text,{type:'string',raw:true,FS});
  }else if(/\.xls[xm]?$/i.test(file.name)){
    book=XLSX.read(buf,{type:'array',cellNF:true});
  }else throw Error('Se admite CSV, XLS, XLSM o XLSX.');
  return book;
}
async function fileRows(file){
  const book=await openBook(file);
  const collected=[];
  const sheets=book.SheetNames.some(v=>clean(v)==='lecturas')?book.SheetNames.filter(v=>clean(v)==='lecturas'):book.SheetNames;
  for(const name of sheets){
    const sheet=book.Sheets[name];
    if(!sheet?.['!ref'])continue;
    const range=XLSX.utils.decode_range(sheet['!ref']);
    if(range.e.r>200000||range.e.c>300)throw Error('Hoja demasiado grande.');
    const matrix=XLSX.utils.sheet_to_json(sheet,{header:1,defval:null,raw:true});
    // Recuperar el número original evita que la conversión a Date pierda horas
    // en los cambios de horario. Los porcentajes de Excel se guardan como fracciones.
    for(const [cell,entry] of Object.entries(sheet)){
      if(cell[0]==='!'||entry.t!=='n')continue;
      const {r,c}=XLSX.utils.decode_cell(cell);
      if(matrix[r-range.s.r])matrix[r-range.s.r][c-range.s.c]=entry.v*(entry.z?.includes('%')?100:1);
    }
    const parsed=parseSheet(matrix,`${name} ${file.name}`,book.Workbook?.WBProps?.date1904);
    if(parsed)for(const r of parsed)collected.push(r);
  }
  if(!collected.length)throw Error('No se encontraron lecturas con columnas de fecha, temperatura y humedad.');
  return collected;
}
function combine(base,incoming){
  const replaced=new Set(incoming.map(r=>r[0]+r[1]));
  return base.filter(r=>!replaced.has(r[0]+r[1])).concat(incoming);
}
const dateStr=h=>iso(h)+' '+time(h);
function soilNumber(value,g){
  const str=String(value??'').trim().replace(',','.');
  if(!str)return null;
  if(!/^[+-]?\d+(?:\.\d{1,2})?$/.test(str))throw Error(`Introduce ${tsName(g)} en °C con hasta dos decimales.`);
  return Number(str);
}
function parseSoilTime(value,mac){
  if(typeof value==='number'){
    const dt=XLSX.SSF.parse_date_code(value,{date1904:mac});
    if(!dt||dt.S)throw Error('Indica fecha y hora con precisión de minutos.');
    return soilMinute(`${dt.y}-${pad(dt.m)}-${pad(dt.d)}T${pad(dt.H)}:${pad(dt.M)}`);
  }
  const match=String(value??'').trim().match(/^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})(?:[T ]+(\d{1,2}):(\d{2})(?::00)?)?$/);
  if(!match)throw Error('Indica fecha y hora en formato dd/mm/aaaa hh:mm.');
  const [y,d]=match[1].length===4?[match[1],match[3]]:[match[3],match[1]];
  return soilMinute(`${y}-${pad(match[2])}-${pad(d)}T${pad(match[4]||0)}:${match[5]||'00'}`);
}
function soilSheet(book){
  const name=book.SheetNames.find(n=>clean(n)==='suelo')||book.SheetNames[0];
  const sheet=book.Sheets[name];
  if(!sheet?.['!ref'])throw Error('No hay mediciones de suelo.');
  const area=XLSX.utils.decode_range(sheet['!ref']);
  if(area.e.r>20000||area.e.c>50)throw Error('La hoja Suelo es demasiado grande.');
  const matrix=XLSX.utils.sheet_to_json(sheet,{header:1,defval:null,raw:true,blankrows:true});
  const header=matrix[0].map(clean);
  const dt=header.findIndex(x=>/^fecha|^date/.test(x));
  const columns=GS.map(g=>header.findIndex(x=>x.split(/[\s(]/)[0]===tsName(g).toLowerCase()));
  if(dt<0||columns.some(c=>c<0))throw Error('Faltan columnas en la hoja Suelo. Usa Fecha y hora, TS1, TS2 y TS3.');
  const entries=[];
  for(let i=1;i<matrix.length;i++){
    const row=matrix[i];
    if(!row.some(x=>String(x??'').trim()))continue;
    try{
      const cell=sheet[XLSX.utils.encode_cell({r:i+area.s.r,c:dt+area.s.c})];
      const entry={m:parseSoilTime(cell?.v,book.Workbook?.WBProps?.date1904)};
      GS.forEach((g,j)=>entry[g]=soilNumber(row[columns[j]],g));
      soilLog([entry]);
      entries.push(entry);
    }catch(error){throw Error(`Fila ${i+area.s.r+1}: ${error.message}`)}
  }
  if(!entries.length)throw Error('La hoja Suelo no contiene mediciones.');
  return soilLog(entries);
}
async function readSoilFile(file){
  return soilSheet(await openBook(file));
}
function mergeSoil(base,incoming){
  const merged=new Map(base.map(r=>[r.m,{...r}]));
  let replaced=0;
  for(const entry of incoming){
    const r=merged.get(entry.m)||{m:entry.m};
    for(const g of GS)if(entry[g]!=null){
      if(r[g]!=null)replaced++;
      r[g]=entry[g];
    }
    merged.set(entry.m,r);
  }
  return {entries:soilLog([...merged.values()]),replaced};
}
function workbook(){
  const wb=XLSX.utils.book_new();
  function sheet(name,head,body){
    const ws=XLSX.utils.aoa_to_sheet([head,...body]);
    ws['!cols']=head.map(h=>({wch:Math.max(h.length+3,22)}));
    ws['!autofilter']={ref:ws['!ref']};
    XLSX.utils.book_append_sheet(wb,ws,name);
  }
  sheet('Parámetros',['Parámetro','Valor'],[['Desde',state.from],['Hasta',state.to],['Zona',zones[state.zone]],['Margen (hPa)',state.margin],['Umbral HR (%)',state.threshold],['Suelo','Última TS de cada punto hasta su próxima medición'],['Horas evaluadas de suelo',A.soil.total],['Horas con riesgo en algún punto',A.soil.total?A.soil.count:null],['Hora','Reloj del registrador'],['Comparación','Interior menos Entrada'],['Ventilación','Potencial de secado, no regula la ventilación obligatoria']]);
  sheet('Lecturas',['Fecha y hora','Sensor','Temperatura (°C)','Humedad (%)','Humedad absoluta (g/m³)','Presión (hPa)','Rocío (°C)'],A.raw.map(([h,s,t,r])=>{
    const {a,e,d}=magnus(t,r);return [dateStr(h),s,t,r,a,e,d];
  }));
  sheet('Comparación',['Fecha y hora','N.º de G disponibles',...keys.flatMap(k=>['Entrada','Interior','Diferencia'].map(l=>l+' '+metrics[k][0]+' '+(k==='r'&&l==='Diferencia'?'pts':metrics[k][1]))),'Secado'],A.pairs.map(x=>[dateStr(x.h),x.n,...keys.flatMap(k=>[x.o[k],x.g[k],x.delta[k]]),statusNames[x.status]]));
  sheet('Perfil horario',['Hora','Pares','Δ HR (pts)','Distancia HR (pts)','Δ presión (hPa)',...statusNames],A.hours.map(x=>[time(x.i),x.count,x.delta?.r,x.abs,x.delta?.e,...x.counts]));
  sheet('Episodios',['Inicio','Fin','Horas','HR máxima (%)','HR media (%)'],A.episodes.map(w=>[dateStr(w[0].h),dateStr(w.at(-1).h),w.length,extreme(w,x=>x.g.r).g.r,mean(w,x=>x.g.r)]));
  sheet('Suelo',['Fecha y hora','TS1 (°C)','TS2 (°C)','TS3 (°C)'],A.soil.log.map(r=>[soilDate(r.m).replace('T',' '),...GS.map(g=>r[g]??null)]));
  sheet('Suelo horario',['Hora de aire','Sensor','Punto','Medido el','Suelo (°C)','Rocío (°C)','Suelo menos rocío (°C)','Riesgo'],A.soil.points.flatMap(p=>p.samples.map(x=>[dateStr(x.h),p.g,p.ts,x.m==null?null:soilDate(x.m).replace('T',' '),x.t,x.dew,x.margin,x.m==null?'Sin medición':x.risk?'Sí':'No'])));
  sheet('Condensación',['Sensor','Punto','Inicio','Última hora','Horas','Rocío máximo (°C)','Margen mínimo (°C)'],A.soil.episodes.map(({g,ts,w,low})=>[g,ts,dateStr(w[0].h),dateStr(w.at(-1).h),w.length,extreme(w,x=>x.dew).dew,low.margin]));
  sheet('Cobertura',['Sensor','Lecturas','Horas únicas','Horas ausentes internas','Horas repetidas'],A.sensors.map(x=>[x.name,x.raw,x.count,x.missing,x.dupes.length]));
  return wb;
}
function pdfReport(){
  const doc=new jspdf.jsPDF({unit:'mm',format:'a4'});
  const ink='#14283f',teal='#007c70',gray='#506781',light='#eef4f7';
  const text=(s,x,y,sz=10,c=ink,b=false)=>{
    doc.setFont('helvetica',b?'bold':'normal');doc.setFontSize(sz);doc.setTextColor(c);
    doc.text(String(s).replaceAll('−','-').replaceAll('Δ','Dif.').replace(/[\u00a0\u202f]/g,' '),x,y);
  };
  const box=(x,y,w,h,c)=>doc.setFillColor(c).rect(x,y,w,h,'F');
  const title=(s,y)=>text(s,16,y,13,ink,true);
  function para(s,y,w=176){
    doc.setFont('helvetica','normal');doc.setFontSize(10);
    doc.splitTextToSize(s,w).forEach((line,i)=>text(line,16,y+i*5,10,gray));
  }
  function page(n,label){
    if(n>1)doc.addPage();
    box(0,0,210,35,ink);box(0,35,210,1.3,'#27c5ab');
    text('BERDINTASUNA    /    ANÁLISIS AMBIENTAL',16,12,9,'#73ead5',true);
    text(label,16,26,20,'#ffffff',true);
    text(periodText()+'     |     '+zones[state.zone]+'     |     '+num(A.pairs.length,0)+' horas comparables',16,46,10,teal,true);
    box(16,279,178,.3,'#dde6ed');
    text('Garaje Berdintasuna    /    '+new Date().toLocaleDateString('es-ES'),16,286,9,gray);
    text(n+' / 4',181,286,9,gray);
  }
  function grid(y,head,body,cols,h=9){
    [head,...body].forEach((r,i)=>{
      if(!i||i%2===0)box(16,y+h*i,178,h,i?light:teal);
      r.forEach((v,j)=>text(v,cols[j],y+i*h+h*.68,9,i?ink:'#ffffff',!i||!j));
    });
  }
  const {stats:s,episodes,soil}=A;
  page(1,'Resumen ambiental');
  title('Interior y Entrada a la misma hora',60);
  grid(66,['Indicador','Interior','Entrada','Diferencia'],keys.map(k=>[metrics[k][0],num(s.g?.[k],2)+' '+metrics[k][1],num(s.o?.[k],2)+' '+metrics[k][1],plus(s.delta?.[k],2)+' '+(k==='r'?'pts':metrics[k][1])]),[19,82,120,155]);
  title('Conclusiones del periodo',134);
  para(s.count?`La presión de vapor fue superior dentro en el ${pct(A.wetter,s.count)} de las horas. En ${num(A.contrary,0)} horas la humedad relativa interior fue menor y, aun así, la presión de vapor fue mayor. Estos datos no permiten atribuir una causa.`:'No hay suficientes horas con lecturas simultáneas. Las comparaciones no están disponibles.',143);
  if(A.peak)para(`La mayor distancia media de humedad relativa se dio a las ${time(A.peak.i)}: ${num(A.peak.abs,2)} puntos en valor absoluto y ${plus(A.peak.delta.r,2)} puntos con signo.`,164);
  title('Medias de cada sensor en sus horas disponibles',189);
  grid(195,['Sensor','Horas','T (°C)','HR (%)','Vapor (g/m³)','Rocío (°C)'],A.sensors.map(x=>[x.name,x.count,...['t','r','a','d'].map(k=>num(x.avg?.[k],2))]),[19,48,74,101,128,165]);
  para('Los indicadores superiores usan pares de lecturas. El resumen por sensor incluye todas sus horas disponibles. Los valores se calculan antes de promediar y los huecos no se interpolan.',252);
  page(2,'Potencial de secado por ventilación');
  para(`Margen de presión de vapor: ±${num(state.margin)} hPa. Favorable si la presión interior supera a la exterior en más de ese margen; desfavorable si sucede lo contrario. En el resto de casos el resultado es indeterminado.`,57);
  let offset=16;
  s.counts.forEach((n,i)=>{
    const width=s.count?178*n/s.count:0;
    box(offset,76,width,6,statusColors[i]);offset+=width;
    text(statusNames[i]+': '+n+' h ('+pct(n,s.count)+')',16+i*60,90,8.5,ink,true);
  });
  grid(98,['Hora','Pares','Dif. (hPa)','Favorable','Indeterminado','Desfavorable'],A.hours.map(v=>[time(v.i),v.count,plus(v.delta?.e,2),...v.counts.map(n=>pct(n,v.count))]),[19,40,61,89,121,161],6.1);
  para('El potencial de secado es orientativo. Mantén la ventilación obligatoria para garantizar la seguridad y la calidad del aire. La precisión de los sensores condiciona el resultado.',261);
  page(3,'Humedad, condensación y cobertura');
  title(`Episodios con humedad relativa de al menos ${state.threshold} %`,61);
  para(`Se detectaron ${episodes.length} episodios. Se muestran hasta cinco de los más largos. Los huecos interrumpen la racha.`,70);
  grid(81,['Inicio','Fin','Horas','HR máxima'],episodes.slice(0,5).map(w=>[dateStr(w[0].h),dateStr(w.at(-1).h),w.length,num(extreme(w,x=>x.g.r).g.r)+' %']),[19,73,125,155]);
  title('Condensación en el suelo',150);
  para(soil.total?`En ${soil.count} de ${soil.total} horas evaluables (${pct(soil.count,soil.total)}), el rocío alcanzó o superó la temperatura de suelo vigente en algún punto. Cada hora se cuenta una sola vez. Consulta el detalle por punto en la página siguiente.`:'No hay horas con mediciones de suelo y aire coincidentes en los puntos seleccionados. No se puede evaluar el riesgo de condensación.',159);
  title('Calidad de las mediciones',183);
  grid(189,['Sensor','Lecturas','Horas únicas','Huecos (h)','Horas repetidas'],A.sensors.map(x=>[x.name,x.raw,x.count,x.missing,x.dupes.length]),[19,51,84,124,154]);
  para('Se agrupan las lecturas por sensor y hora de reloj. Los huecos se cuentan entre la primera y la última hora de cada sensor. Entrada se toma como referencia exterior. Cálculo de presión de vapor y rocío mediante la aproximación de Magnus.',247);
  page(4,'Temperaturas de suelo y rocío');
  title('Evaluación por punto',60);
  grid(66,['Punto','Aire (h)','Con suelo (h)','Riesgo (h)','Riesgo (%)','Margen mín.'],soil.points.map(p=>[p.ts+' / '+p.g,p.samples.length,p.valid.length,p.valid.length?p.count:'-',p.valid.length?pct(p.count,p.valid.length):'-',p.low?plus(p.low.margin,2)+' °C':'-']),[19,47,70,102,131,160]);
  para('El margen es suelo menos punto de rocío en el mismo lugar. Un valor cero o negativo indica riesgo. Se conserva la última TS medida en cada punto hasta la siguiente visita con lectura de ese punto. No se evalúan las horas anteriores a la primera medición.',112);
  title('Últimas mediciones aplicadas en el periodo',139);
  grid(145,['Punto','Medido el','Suelo','Última hora evaluada'],soil.points.map(p=>{
    const x=p.valid.at(-1);
    return [p.ts,x?soilDate(x.m).replace('T',' '):'-',x?num(x.t,2)+' °C':'-',x?dateStr(x.h):'-'];
  }),[19,49,105,138]);
  title('Episodios de riesgo más largos',196);
  if(soil.episodes.length)grid(202,['Punto','Inicio','Última hora','Horas','Margen mín.'],soil.episodes.slice(0,5).map(({ts,w,low})=>[ts,dateStr(w[0].h),dateStr(w.at(-1).h),w.length,plus(low.margin,2)+' °C']),[19,42,89,136,160],8);
  else para(soil.total?'Sin episodios en las horas evaluadas.':'Sin datos suficientes.',211);
  para('Entre visitas la temperatura real del suelo puede variar. El cálculo estima el riesgo y no confirma la presencia de agua. La hoja Suelo horario del Excel contiene el detalle de cada comparación.',261);
  return doc;
}
