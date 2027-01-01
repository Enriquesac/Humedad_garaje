const pages=[
  ['Resumen','layout-dashboard','Resumen general'],
  ['Temperatura y HR','chart-no-axes-combined','Temperatura y humedad'],
  ['Humedad absoluta','droplets','Contenido de vapor'],
  ['Ventilación','wind','Potencial de ventilación'],
  ['Condensación','cloud-drizzle','Riesgo de condensación'],
  ['Diagnóstico','activity','Diagnóstico ambiental'],
  ['Calidad de datos','database','Calidad de los datos']
];
const zones={avg:'Media del garaje',full:'Cuatro sensores',G1:'Sensor G1',G2:'Sensor G2',G3:'Sensor G3'};
const palette=['#6885bc','#00a591','#ee9d48','#8965d7'];
const statusNames=['Favorable','Indeterminado','Desfavorable'],statusColors=['#0aaa93','#f3b54a','#f16e67'];
const $=q=>document.querySelector(q);
const num=(v,n=1)=>Number.isFinite(v)?v.toLocaleString('es-ES',{minimumFractionDigits:n,maximumFractionDigits:n,useGrouping:'always'}):'—';
const pct=(n,total)=>total?num(n*100/total)+' %':'—';
const plus=(n,d=1)=>(n>0?'+':'')+num(n,d);
const icon=name=>`<i data-lucide="${name}" aria-hidden="true"></i>`;
const tile=(name,c)=>`<span class="tile" style="--accent:${c}">${icon(name)}</span>`;
const dot=c=>`<i class="dot" style="--c:${c}"></i>`;
const sensor=name=>`<span class="sensor">${dot(palette[SENSORS.indexOf(name)])}${name}</span>`;
const button=(name,label,action,cl='')=>`<button type="button" class="${cl}" data-action="${action}">${name?icon(name):''}${label}</button>`;
const jump=(id,text)=>`<button class="plain" data-page="${id}">${text} ${icon('arrow-right')}</button>`;
const select=(id,dict,label,pre='')=>`<div class="select">${pre?`<i class="pre" data-lucide="${pre}"></i>`:''}<select id="${id}" aria-label="${label}">${Object.entries(dict).map(([v,n])=>`<option value="${v}" ${state[id]===v?'selected':''}>${n}</option>`).join('')}</select>${icon('chevron-down')}</div>`;
const pick=(id,opts=keys)=>select(id,Object.fromEntries(opts.map(k=>[k,metrics[k][0]])),'Indicador');
const card=(title,body,actions='',cl='')=>`<section class="card ${cl}"><div class="between cardhead"><h2>${title}</h2>${actions}</div>${body}</section>`;
const sub=text=>`<p class="sub">${text}</p>`;
const hint=(text,warn=false)=>`<div class="hint ${warn?'warn':''}">${icon(warn?'triangle-alert':'info')}<div>${text}</div></div>`;
const empty=(msg='Sin datos en este intervalo')=>`<div class="empty">${icon('calendar-x')}${msg}</div>`;
const note=(ic,c,text)=>`<div class="note">${tile(ic,c)}<div>${text}</div></div>`;
const table=(cols,rows,cl='')=>`<div class="scroll"><table class="${cl}"><thead><tr>${cols.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const duo=(a,b,cl='duo')=>`<div class="grid ${cl}">${a}${b}</div>`;
const summary=(...items)=>`<div class="summary">${items.map(([t,v,u,d])=>`<article class="card"><h3>${t}</h3><div class="value">${v}<span>${u}</span></div><p class="small">${d}</p></article>`).join('')}</div>`;
const storage='berdintasuna.v1';
const soilStorage='berdintasuna.suelo.v1';
let soilEntries=[],soilMessage='',soilSnapshot=null;
try{
  soilSnapshot=localStorage.getItem(soilStorage);
  soilEntries=soilLog(JSON.parse(soilSnapshot||'[]'));
}catch{
  soilMessage='No se ha podido leer el historial de suelo de este navegador. Comprueba el almacenamiento antes de guardar.';
}
let rows=HISTORICO, saved=false;
try{
  const cached=JSON.parse(localStorage.getItem(storage));
  if(cached?.length&&cached.every(validRow)){rows=cached;saved=true}
}catch{}
function rangeOf(data){
  const [a,b]=bounds(data);
  return {from:iso(a),to:iso(b)};
}
const state={...rangeOf(rows),zone:'avg',page:0,metric:'r',climate:'t',vapor:'a',heat:'r',period:'day',lag:'e',margin:1,threshold:65,soilPoint:'G1',trend:'week'};
let A,charts=[],draw=[],toastId;
const periodText=()=>day(hourOf(state.from),state.from.slice(0,4)!==state.to.slice(0,4))+' – '+day(hourOf(state.to),true);
const zoneText=()=>GS.includes(state.zone)?state.zone:'Garaje';
const settings=()=>button('sliders-horizontal','Ajustes','settings','compact');
function notify(text){
  $('#toast').textContent=text;clearTimeout(toastId);
  toastId=setTimeout(()=>$('#toast').textContent='',4700);
}
function shell(){
  const nav=(start,end)=>`<nav>${pages.slice(start,end).map(([n,ic],i)=>`<button data-page="${start+i}" ${state.page===start+i?'class="active" aria-current="page"':''}>${icon(ic)}${n}</button>`).join('')}</nav>`;
  $('#sidebar').innerHTML=`<div class="brand"><img src="vendor/garaje.svg" alt=""><div>Berdintasuna<small>Control ambiental</small></div></div>
  <div class="navtitle">Análisis</div>${nav(0,6)}
  <div class="navtitle" style="margin-top:30px">Datos</div>${nav(6,7)}
  <div class="navfoot"><div class="sideinfo"><div class="row">${icon('hard-drive')}Datos locales</div><small>Última lectura</small>${stamp(bounds(rows)[1])}</div>
  ${button('settings-2','Configuración','settings')}${button('circle-help','Metodología','help')}</div>`;
  $('#top').innerHTML=`<div class="row crumb"><button class="mobile icon" style="display:none" data-action="menu" aria-label="Abrir menú">${icon('menu')}</button>${icon('warehouse')}<span><span class="long">Garaje </span>Berdintasuna</span>${icon('chevron-right')}<b>${pages[state.page][0]}</b></div>
  <div class="actions">${button('download','Exportar','export')}${button('upload','<span>Importar<span class="long"> datos</span></span>','import','primary')}</div>`;
}
function render(){
  charts.forEach(c=>c.destroy());charts=[];draw=[];
  A=analysis(rows,state,soilEntries);
  shell();
  const title=`<section class="between title"><div><h1>${pages[state.page][2]}</h1>
    <div class="meta">${num(A.raw.length,0)} lecturas <i class="sep"></i>${A.sensors.filter(s=>s.count).length} sensores<i class="sep"></i>${num(A.pairs.length,0)} h comparables</div></div>
    <div class="actions">${button('calendar-days',periodText()+icon('chevron-down'),'dates','datebtn')}${select('zone',state.page===4?{...zones,avg:'Todos los puntos'}:zones,'Zona interior','layers')}</div></section>`;
  let html='';
  if(state.page===4)html=condensation();
  else if(!A.all.length)html=card('Sin mediciones',empty('Prueba otro intervalo de fechas.'),button('rotate-ccw','Todo el periodo','resetDates'));
  else {
    if(!A.pairs.length)html+=hint('No coinciden lecturas de Entrada y la zona elegida. Cambia la zona o importa registros de las mismas horas. Puedes consultar los sensores disponibles en Temperatura y HR y en Calidad de datos.',true);
    if(A.pairs.length||[1,4,5,6].includes(state.page))html+=[overview,climate,vapor,ventilation,condensation,diagnostic,quality][state.page]();
    else html+=sensorTable();
  }
  $('#main').innerHTML=title+`<div class="stack">${html}</div><div class="screenfoot">${icon('info')} ${state.page===4?'Cálculo independiente en cada punto con la última temperatura de suelo disponible.':state.page===6||state.page===1?'Desglose por sensor con todas sus horas disponibles.':state.zone==='full'?'Solo horas coincidentes de los cuatro sensores.':`Comparación con Entrada · ${state.zone==='avg'?'Media de los sensores interiores disponibles por hora':state.zone}.`} ${button('','Cómo se calcula','help','plain')}</div>`;
  lucide.createIcons();
  draw.forEach(fn=>fn());
}
function spark(k){
  const values=(A.daily.filter(x=>x.g).length>2?A.daily:A.pairs).filter(x=>x.g).map(x=>x.g[k]);
  const min=extreme(values,x=>x,-1),max=extreme(values,x=>x);
  const pts=values.map((v,i)=>`${i*100/(values.length-1||1)},${35-(v-min)/(max-min||1)*30}`).join(' ');
  const c=metrics[k][3];
  return `<svg class="spark" aria-hidden="true" viewBox="0 0 100 40" preserveAspectRatio="none"><defs><linearGradient id="sp${k}" x2="0" y2="1"><stop stop-color="${c}" stop-opacity=".2"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><polygon points="0,40 ${pts} 100,40" fill="url(#sp${k})"/><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}
function kpi(k){
  const [name,u,ic,c]=metrics[k],{g,o,delta}=A.stats,n=k==='a'?2:1;
  return `<article class="card kpi"><div class="row">${tile(ic,c)}${name}</div><div class="between"><div class="value">${num(g[k],n)}<span>${u}</span></div>${spark(k)}</div>
  <div class="bottom"><span class="badge ${delta[k]>0?'warn':'neutral'}">${icon(delta[k]>=0?'arrow-up-right':'arrow-down-right')}${plus(delta[k],n)} ${k==='r'?'pts':u}</span><span>Entrada: ${num(o[k],n)}<span class="repeat-unit"> ${u}</span></span></div></article>`;
}
function makeChart(id,config){
  draw.push(()=>charts.push(new Chart(document.getElementById(id),config)));
}
const timeline=()=>{
  if(state.period==='hour'||A.daily.length<3){
    const map=new Map(A.pairs.map(x=>[x.h,x]));
    return Array.from({length:A.all.at(-1).h-A.all[0].h+1},(_,i)=>map.get(A.all[0].h+i)||{h:A.all[0].h+i});
  }
  return A.daily;
};
function graph(id,labels,sets,unit='',type='line'){
  const datasets=sets.map(([label,data,color,dashed,fill,step])=>({
    label,data,borderColor:color,borderDash:dashed?[5,4]:[],pointRadius:labels.length<4?3:0,
    pointHitRadius:8,pointHoverRadius:4,pointHoverBorderWidth:2,pointHoverBackgroundColor:'white',borderWidth:type==='bar'?0:2.25,
    stepped:step?'before':false,tension:.28,cubicInterpolationMode:'monotone',fill:!!fill,spanGaps:false,borderRadius:4,
    backgroundColor:fill?({chart})=>{
      if(!chart.chartArea)return color+'14';
      const gr=chart.ctx.createLinearGradient(0,chart.chartArea.top,0,chart.chartArea.bottom);
      gr.addColorStop(0,color+'37');gr.addColorStop(1,color+'03');return gr;
    }:color
  }));
  makeChart(id,{type,data:{labels,datasets},options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{intersect:false,mode:'index'},
    plugins:{legend:{display:false},tooltip:{displayColors:true,boxPadding:5,padding:12,cornerRadius:9,backgroundColor:'#102039',callbacks:{label:c=>`${c.dataset.label}: ${num(c.parsed.y,2)} ${unit}`}}},
    scales:{x:{grid:{display:false},border:{display:false},ticks:{maxTicksLimit:8,autoSkip:true,maxRotation:0,padding:7}},
      y:{grace:'6%',border:{display:false,dash:[4,4]},grid:{color:'#e4eaf2'},ticks:{maxTicksLimit:6,padding:8,callback:v=>num(v,Number.isInteger(v)?0:1)+(unit==='%'?' %':unit==='°C'?'°':'')}}}}});
  return `<div class="legend">${sets.map(([name,,c,dash])=>`<span><i class="${dash?'dash':''}" style="--c:${c}"></i>${name}</span>`).join('')}</div><div class="plot"><canvas id="${id}" aria-label="${sets.map(x=>x[0]).join(' y ')}"></canvas></div>`;
}
function seriesChart(id,k){
  const data=timeline(),hourly=data!==A.daily;
  return graph(id,data.map(x=>day(x.h)+(hourly?' '+time(x.h):'')),[
    [zoneText(),data.map(x=>x.g?.[k]??null),'#009f8d',false,true],
    ['Entrada',data.map(x=>x.o?.[k]??null),'#6386c1',true]
  ],metrics[k][1]);
}
function ring(){
  const {counts,count}=A.stats;
  makeChart('ring',{type:'doughnut',data:{labels:statusNames,datasets:[{data:counts,backgroundColor:statusColors,borderWidth:2,borderRadius:4,hoverOffset:2}]},
    options:{animation:false,cutout:'78%',plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>num(c.raw,0)+' h'}}}}});
  return card('Potencial de secado',`<div class="ring"><canvas id="ring" aria-label="Potencial de secado por ventilación"></canvas><div class="center"><b>${pct(counts[0],count)}</b><small>Favorable</small></div></div>
  <div class="statuses">${statusNames.map((n,i)=>`<div class="status"><span class="row">${dot(statusColors[i])}${n}</span><span>${num(counts[i],0)} h</span><b>${pct(counts[i],count)}</b></div>`).join('')}</div>
  ${state.page===0?jump(3,'Ver ventilación'):sub('Margen: ±'+num(state.margin)+' hPa')}`,`<button class="icon" aria-label="Cómo se calcula el potencial de secado" data-action="dry">${icon('info')}</button>`,'ringcard');
}
function sensorTable(){
  return card('Comparativa por sensor',table(['Sensor','Temp.','HR','H. absoluta','Rocío','Horas'],A.sensors.map(s=>[sensor(s.name),num(s.avg?.t)+' °C',num(s.avg?.r)+' %',num(s.avg?.a,2)+' g/m³',num(s.avg?.d)+' °C',num(s.count,0)]))+sub('Medias de todas las horas disponibles de cada sensor.'),jump(1,'Ver detalle'));
}
function insights(){
  return `<div class="notes">
  ${note('cloud-drizzle','#008778',A.soil.total?`Posible condensación en <b>${num(A.soil.count,0)} de ${num(A.soil.total,0)} h</b> evaluadas. ${jump(4,'Ver suelo')}`:`${A.soil.log.length?'Sin datos de suelo y aire coincidentes.':'Faltan las temperaturas del suelo.'} ${jump(4,'Registrar TS1, TS2 y TS3')}`)}
  ${note('droplets','#3380ea',`En el <b>${pct(A.wetter,A.pairs.length)}</b> de las horas, la presión de vapor fue mayor en el interior.`)}
  ${A.episodes.length?note('timer','#e7912c',`El episodio más largo con HR ≥ ${state.threshold} % duró <b>${A.episodes[0].length} h</b> desde el ${day(A.episodes[0][0].h)}.`):note('circle-check','#009e88',`No hubo horas con HR ≥ ${state.threshold} %.`)}
  ${A.common.length?note('thermometer','#8965d7',`G3 frente a la media de G1 y G2: <b>${plus(A.g3,2)} °C</b> en ${num(A.common.length,0)} h con los cuatro sensores.`):''}
  </div>`;
}
function overview(){
  return `<div class="grid kpis">${keys.slice(0,4).map(kpi).join('')}</div>`+
  duo(card(A.daily.length<3||state.period==='hour'?'Evolución horaria':'Evolución diaria',seriesChart('trendPlot',state.metric),pick('metric')),ring())+
  duo(sensorTable(),card('Hallazgos',insights(),jump(5,'Diagnóstico')));
}
function resolution(){
  return select('period',{day:'Diaria',hour:'Horaria'},'Resolución temporal');
}
function climate(){
  const k=state.climate, map=new Map(A.all.map(x=>[x.h,x]));
  const daily=state.period==='day'&&A.daily.length>=3;
  const grouped=group(A.all,x=>Math.floor(x.h/24));
  const data=daily?A.daily.map(x=>({...x,values:grouped.get(x.h/24)||[]})):timeline().map(x=>({h:x.h,values:[map.get(x.h)].filter(Boolean)}));
  const plot=graph('compare',data.map(x=>day(x.h)+(daily?'':' '+time(x.h))),SENSORS.map((n,i)=>[n,data.map(x=>mean(x.values.filter(y=>y[n]),y=>y[n][k])),palette[i],i===0]),metrics[k][1]);
  return card('Evolución por sensor',plot,`<div class="actions">${pick('climate')}${resolution()}</div>`)+
  card('Extremos por sensor',table(['Sensor','T mín.','T media','T máx.','HR mín.','HR media','HR máx.',`HR ≥ ${state.threshold} %`],A.sensors.map(s=>[sensor(s.name),...([s.min,s.avg?.t,s.max].map(x=>num(x)+' °C')),...([s.minR,s.avg?.r,s.maxR].map(x=>num(x)+' %')),num(s.high,0)+' h'])))+
  (A.pairs.length?heatmap():'');
}
function heatmap(){
  const vent=state.page===3,k=vent?'e':state.heat;
  const map=new Map(A.pairs.map(x=>[x.h,x]));
  const rows=A.daily.map(d=>{
    const cells=Array.from({length:24},(_,i)=>map.get(d.h+i));
    const peak=extreme(cells.filter(Boolean),x=>Math.abs(x.delta[k]));
    return `<tr><td>${day(d.h)}</td>${cells.map(x=>{
      if(!x)return '<td></td>';
      const v=x.delta[k],c=vent?statusColors[x.status]:v>0?'#29a897':'#5992ea';
      const label=`${stamp(x.h)} · ${plus(v,2)} ${k==='r'?'puntos':metrics[k][1]}${vent?' · '+statusNames[x.status]:''}`;
      return `<td data-hour="${x.h}" title="${label}" class="${!vent&&x===peak?'mark':''}" style="background:color-mix(in srgb,${c} ${vent?42:Math.min(75,9+Math.abs(v)*(k==='r'?2:6))}%,white)"><button data-hour="${x.h}" aria-label="${label}">${num(v,k==='r'?0:1)}</button></td>`;
    }).join('')}</tr>`;
  });
  return card(vent?'Calendario de ventilación':'Diferencia horaria frente a Entrada',sub((vent?'Presión de vapor interior menos exterior (hPa). Verde: favorable · Amarillo: indeterminado · Rojo: desfavorable.':'Interior menos Entrada. Verde: mayor dentro · Azul: menor dentro. Recuadro: mayor distancia diaria. Vacío: sin par de medidas.')+' Pulsa una hora para ver las mediciones.')+
  `<div class="scroll"><table class="heat"><thead><tr><th>Día</th>${A.hours.map(x=>`<th>${pad(x.i)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`+
  (!vent&&k==='r'?sub(`Mayor distancia media: ${time(A.peak.i)} · ${num(A.peak.abs,2)} puntos en valor absoluto · ${plus(A.peak.delta.r,2)} puntos con signo. Pico en ${A.daily.filter(x=>x.peak?.h%24===A.peak.i).length} fechas.`):''),vent?'':pick('heat',['r','t']));
}
function vapor(){
  const {g,o,delta}=A.stats;
  return summary(['Humedad absoluta',num(g.a,2),'g/m³','Entrada: '+num(o.a,2)+' g/m³'],['Presión de vapor',num(g.e,2),'hPa','Entrada: '+num(o.e,2)+' hPa'],['Diferencia de presión',plus(delta.e,2),'hPa','Interior menos Entrada'],['Mayor presión dentro',pct(A.wetter,A.pairs.length),'',num(A.wetter,0)+' horas'])+
  card('Evolución del vapor',seriesChart('vaporPlot',state.vapor),`<div class="actions">${pick('vapor',['a','e','d'])}${resolution()}</div>`)+
  hint(`<b>La temperatura influye en la humedad relativa.</b> En ${num(A.contrary,0)} de ${num(A.pairs.length,0)} horas, la humedad relativa era menor dentro y, aun así, la presión de vapor interior era superior. Esto por sí solo no identifica el origen de la humedad.`)+
  card('Horas con mayor exceso de vapor interior',table(['Fecha','T interior','HR interior','Interior','Entrada','Diferencia'],A.pairs.filter(x=>x.delta.e>0).sort((a,b)=>b.delta.e-a.delta.e).slice(0,12).map(x=>[stamp(x.h),num(x.g.t)+' °C',num(x.g.r)+' %',num(x.g.e,2)+' hPa',num(x.o.e,2)+' hPa',plus(x.delta.e,2)+' hPa'])));
}
function ventilation(){
  const windows=consecutive(A.pairs,x=>x.status===0);
  const hrs=A.hours.filter(x=>x.count);
  const best=extreme(hrs,x=>x.counts[0]/x.count);
  return hint(`La entrada de aire puede secar cuando la presión de vapor exterior es menor. Margen de comparación: <b>±${num(state.margin)} hPa</b>. Este análisis histórico no sustituye la ventilación obligatoria por seguridad y calidad del aire.`)+
    duo(card('Diferencia de presión por hora',sub('Media interior menos Entrada, en hPa. Las líneas señalan el margen configurado.')+graph('pressure',A.hours.map(x=>time(x.i)),[
      ['Diferencia',A.hours.map(x=>x.delta?.e??null),'#009f8d'],['Límite superior',A.hours.map(()=>state.margin),'#e7a12d',true],['Límite inferior',A.hours.map(()=>-state.margin),'#e47563',true]],'hPa'),settings()),ring())+
    card('Frecuencia de secado potencial',sub(`Mayor proporción favorable: ${time(best.i)} (${best.counts[0]} de ${best.count} observaciones). Comprueba las condiciones antes de extrapolar un horario.`)+
      table(['Hora','Muestras','Δ presión','Distribución','Favorable','Indeterminado','Desfavorable'],hrs.map(x=>[time(x.i),x.count,plus(x.delta.e,2)+' hPa',`<div class="meter">${x.counts.map((v,i)=>`<span style="width:${100*v/x.count}%;background:${statusColors[i]}"></span>`).join('')}</div>`,...x.counts.map(y=>pct(y,x.count))])))+
    heatmap()+card('Periodos favorables más largos',windows.length?table(['Inicio','Fin','Horas','Δ media'],windows.slice(0,12).map(w=>[stamp(w[0].h),stamp(w.at(-1).h),w.length,plus(mean(w,x=>x.delta.e),2)+' hPa'])):empty('Sin periodos favorables.'));
}
const tempText=t=>t==null?'—':num(t,Number.isInteger(t*10)?1:2)+' °C';
function soilPanel(){
  const log=A.soil.log;
  const latest=GS.map((g,i)=>{
    const r=log.findLast(row=>row[g]!=null);
    return `<article class="soil-point"><h3>${dot(palette[i+1])} ${tsName(g)} <small>Suelo de ${g}</small></h3>
      <div class="value">${r?num(r[g],Number.isInteger(r[g]*10)?1:2)+' <span>°C</span>':'—'}</div>
      <small>${r?'Desde '+soilStamp(r.m):'Sin medición'}</small></article>`;
  }).join('');
  const controls=`<div class="actions">${button('file-up','Importar suelo','loadSoil','compact')}${button('plus','Nueva medición','newSoil','primary')}</div>`;
  const history=log.length?`<details class="soil-history"><summary>Historial completo · ${log.length} ${log.length===1?'registro':'registros'} · Editar o eliminar</summary>
    ${table(['Medición','TS1 · G1','TS2 · G2','TS3 · G3','Acciones'],[...log].reverse().map(r=>[
      soilStamp(r.m),...GS.map(g=>tempText(r[g])),
      `<button class="compact" data-edit="${r.m}">${icon('pencil')}Editar</button> <button class="icon" data-remove="${r.m}" aria-label="Eliminar medición del ${soilStamp(r.m)}">${icon('trash-2')}</button>`]))}
    ${sub('Un guion conserva la medición anterior de ese punto. El historial se guarda en este navegador. Para trasladarlo, exporta a Excel e importa la hoja Suelo en el otro dispositivo.')}</details>`:'';
  return card('Temperaturas del suelo',sub('Última medición de cada punto, independientemente del filtro. Cada valor se mantiene hasta la siguiente medición de ese punto, aunque pasen más de 15 días.')+
    `<div class="soil-points">${latest}</div>`+history+(soilMessage?hint(soilMessage,true):''),controls);
}
function condensation(){
  const {log,points,total,count,episodes}=A.soil;
  const panel=soilPanel();
  const guide=hint('<b>Riesgo si el suelo está a la temperatura de rocío o más frío.</b> Cada hora se compara TS1 con el rocío de G1, TS2 con G2 y TS3 con G3. El margen es suelo menos rocío. Entre visitas se supone que el suelo mantiene la última temperatura medida.');
  if(!log.length)return panel+guide+card('Evaluación por punto',empty('Añade la primera medición de suelo para calcular el riesgo. Las horas anteriores quedarán sin evaluar.'));
  const detail=card('Evaluación por punto',table(['Punto','Horas de aire','Con suelo','Sin suelo','Con riesgo','% riesgo','Margen mínimo'],points.map(p=>[
    sensor(p.g)+'<small>'+p.ts+'</small>',num(p.samples.length,0),num(p.valid.length,0),num(p.samples.length-p.valid.length,0),
    p.valid.length?num(p.count,0):'—',pct(p.count,p.valid.length),
    p.low?`<span class="badge ${p.low.risk?'red':''}">${plus(p.low.margin,2)} °C</span>`:'—'
  ]))+sub('El porcentaje usa solo horas con mediciones de aire y una temperatura de suelo vigente en el mismo punto.'));
  if(!total)return panel+hint('No coinciden mediciones de aire y suelo en este periodo. Los registros de suelo quedan guardados y se aplicarán al importar nuevas lecturas de aire. Comprueba también las fechas y la zona elegidas.',true)+detail+guide;
  const selected=points.find(p=>p.g===state.soilPoint&&p.valid.length)||points.find(p=>p.valid.length);
  if(points.length>1)state.soilPoint=selected.g;
  const times=new Map(selected.samples.map(x=>[x.h,x]));
  const data=Array.from({length:selected.samples.at(-1).h-selected.samples[0].h+1},(_,i)=>selected.samples[0].h+i);
  const graphPicker=points.length>1?select('soilPoint',Object.fromEntries(points.filter(p=>p.valid.length).map(p=>[p.g,p.ts+' · '+p.g])),'Punto del gráfico'):'';
  const chart=card(`Suelo y rocío · ${selected.g}`,graph('dew',data.map(h=>day(h)+' '+time(h)),[
    ['Suelo '+selected.ts,data.map(h=>times.get(h)?.t??null),'#008f80',false,false,true],
    ['Rocío '+selected.g,data.map(h=>times.get(h)?.dew??null),'#8965d7']
  ],'°C'),graphPicker);
  return panel+summary(['Horas evaluadas',num(total,0),'h','Al menos un punto con datos'],['Riesgo en algún punto',num(count,0),'h',pct(count,total)+' de las evaluadas'],['Mayor racha local',episodes[0]?.w.length||0,'h',episodes.length?episodes[0].ts+' · '+episodes[0].g:'Sin episodios'] )+
    guide+detail+chart+
    card('Episodios de riesgo por punto',episodes.length?table(['Punto','Inicio','Última hora','Duración','Suelo mín.','Rocío máx.','Margen mín.'],episodes.map(({g,w,low})=>[sensor(g),stamp(w[0].h),stamp(w.at(-1).h),w.length+' h',tempText(extreme(w,x=>x.t,-1).t),tempText(extreme(w,x=>x.dew).dew),plus(low.margin,2)+' °C'])):empty('Sin riesgo en las horas evaluadas.'))+
    card('Vigencia en el periodo',sub('Primera y última lectura horaria de aire a las que se aplicó cada medición, dentro del filtro.')+
    table(['Punto','Medido el','Suelo','Primera hora','Última hora','Evaluadas','Con riesgo'],points.flatMap(p=>[...group(p.valid,x=>x.m)].map(([m,w])=>[p.ts,soilStamp(m),tempText(w[0].t),stamp(w[0].h),stamp(w.at(-1).h),w.length,w.filter(x=>x.risk).length]))));
}
function diagnostic(){
  if(!A.interior.length)return empty('Sin mediciones interiores de la zona seleccionada.');
  const forecastData=forecast(A.pairs);
  const next=forecastData?card('Estimación de humedad a una hora',
    sub('Proyección histórica desde el último par de mediciones. La regresión lineal usa la diferencia de presión de vapor para estimar el cambio de HR en la hora siguiente.')+
    table(['Fecha estimada','HR anterior','HR estimada','Error del modelo','Error al repetir la HR'],[[stamp(forecastData.h),num(forecastData.previous)+' %',num(forecastData.value)+' %',num(forecastData.mae,2)+' pts',num(forecastData.baseline,2)+' pts']])+
    sub(`Ajuste con el primer 70 % de los pasos horarios consecutivos. Error absoluto medio en los últimos ${forecastData.n} pasos. ${forecastData.mae<forecastData.baseline?'El error fue menor que al repetir la última lectura en este periodo.':'El modelo no mejoró la referencia; conviene conservar la última lectura como estimación.'}`)
  ):card('Estimación de humedad a una hora',sub('Se requieren al menos 168 cambios entre horas consecutivas con mediciones interiores y exteriores.'));
  const changes=A.interior.flatMap((x,i,arr)=>{
    const y=arr[i-1];
    if(!y||y.h!==x.h-1)return [];
    return [{h:x.h,d:x.g.r-y.g.r,v:x.g.e-y.g.e,o:x.o&&y.o?x.o.e-y.o.e:null}];
  });
  const periods=group(A.interior,x=>{
    if(state.trend==='month')return iso(x.h).slice(0,7);
    const midnight=x.h-x.h%24;
    return iso(midnight-24*((new Date(midnight*HOUR).getUTCDay()+6)%7));
  });
  const lags=delays(A.pairs,state.lag),peak=extreme(lags.filter(x=>x.r!=null),x=>x.r);
  return card(`Episodios de humedad relativa ≥ ${state.threshold} %`,sub('Lecturas horarias consecutivas de la zona elegida. Los huecos interrumpen la racha. El umbral es orientativo.')+
    (A.episodes.length?table(['Inicio','Fin','Horas','HR máx.','HR media','HR exterior','Secado favorable¹'],A.episodes.map(w=>{
      const q=w.filter(x=>x.o);
      return [stamp(w[0].h),stamp(w.at(-1).h),w.length,num(extreme(w,x=>x.g.r).g.r)+' %',num(mean(w,x=>x.g.r))+' %',q.length?num(mean(q,x=>x.o.r))+' %':'—',q.length?`${q.filter(x=>!x.status).length} de ${q.length} h`:'—'];
    }))+sub('¹ Solo horas con datos de Entrada.'):empty('Sin episodios para el umbral elegido.')),settings())+
    card('Tendencia interior',table(['Inicio del periodo','Horas','T media','HR media','H. absoluta','Punto de rocío',`HR ≥ ${state.threshold} %`],[...periods].map(([d,w])=>{
      const m=average(w.map(x=>x.g));return [d,w.length,num(m.t)+' °C',num(m.r)+' %',num(m.a,2)+' g/m³',num(m.d)+' °C',pct(w.filter(x=>x.g.r>=state.threshold).length,w.length)];
    })),select('trend',{week:'Semanal',month:'Mensual'},'Agrupación'))+next+
    card('Mayores cambios en una hora',sub('Revisa los saltos de humedad relativa frente al cambio simultáneo de presión de vapor. Un salto no demuestra una avería ni una filtración.')+
    table(['Fecha','Δ HR interior','Δ vapor interior','Δ vapor exterior'],changes.sort((a,b)=>Math.abs(b.d)-Math.abs(a.d)).slice(0,10).map(x=>[stamp(x.h),plus(x.d)+' pts',plus(x.v,2)+' hPa',x.o==null?'—':plus(x.o,2)+' hPa'])))+
    card('Respuesta a los cambios exteriores',peak?graph('lagPlot',lags.map(x=>x.lag+' h'),[['Correlación de Pearson',lags.map(x=>x.r),'#5a84be']],'','bar')+
    sub(`Máximo r = ${num(peak.r,3)} a ${peak.lag} h (${peak.n} pares de cambios). Se compara el cambio horario exterior con el interior entre 0 y 24 h después. Una asociación débil o un máximo aparente no establecen causalidad ni tiempo real de renovación.`):empty('Se necesitan al menos 24 pares de cambios horarios con variación.'),pick('lag',['e','t','r']));
}
function quality(){
  const gaps=A.sensors.flatMap(s=>s.gaps.map(([a,b])=>[sensor(s.name),stamp(a),stamp(b),b-a+1+' h']));
  const dupes=A.sensors.flatMap(s=>s.dupes.map(([h,v])=>[sensor(s.name),stamp(h),v.length,num(mean(v,r=>r[2]),2)+' °C',num(mean(v,r=>r[3]))+' %']));
  const expected=A.all.at(-1).h-A.all[0].h+1;
  return summary(['Lecturas',num(A.raw.length,0),'','Antes de agrupar'],['Horas del periodo',num(expected,0),'h','Entre primera y última lectura'],['Cuatro sensores',num(A.common.length,0),'h',pct(A.common.length,expected)+' de cobertura'],['Horas repetidas',dupes.length,'','Suma por sensor'])+
    card('Cobertura por sensor',table(['Sensor','Lecturas','Horas únicas','Cobertura','Primera lectura','Última lectura','Huecos internos'],A.sensors.map(s=>[sensor(s.name),num(s.raw,0),num(s.count,0),pct(s.count,expected),s.count?stamp(s.first):'—',s.count?stamp(s.last):'—',s.missing+' h']))+sub('La cobertura usa el intervalo común de referencia entre la primera y la última lectura de cualquier sensor. Los huecos internos solo cuentan horas entre las propias lecturas de cada sensor.'))+
    card('Interrupciones',gaps.length?table(['Sensor','Primera hora ausente','Última hora ausente','Duración'],gaps):empty('Sin huecos internos.'))+
    card('Varias lecturas en la misma hora',sub('Se calcula la media por sensor y hora de reloj. Esto también agrupa la hora repetida en el cambio al horario de invierno.')+(dupes.length?table(['Sensor','Fecha','Muestras','T media','HR media'],dupes):empty('Sin horas repetidas.')))+
    card('Origen de las mediciones',sub(rows===HISTORICO?'Histórico incluido de garaje-berdintasuna.vercel.app.':'Datos importados '+(saved?'guardados en este navegador.':'en memoria para esta sesión.')),rows===HISTORICO?'':button('rotate-ccw','Restaurar histórico','restore'));
}
const modal=$('#modal');
function dialog(title,content,submit,handler){
  modal.innerHTML=`<form><div class="between"><h2 id="modalTitle">${title}</h2><button class="icon" type="button" aria-label="Cerrar" data-action="close">${icon('x')}</button></div>${content}<p role="alert" class="error"></p>
    ${submit?`<div class="actions">${button('','Cancelar','close')}<button class="primary confirm" type="button">${submit}</button></div>`:''}</form>`;
  modal.setAttribute('aria-labelledby','modalTitle');
  lucide.createIcons();
  if(!modal.open)modal.showModal();
  const form=modal.querySelector('form');
  const btn=form.querySelector('.confirm');
  const confirmForm=async ()=>{
    if(!handler||btn.disabled||!form.reportValidity())return;
    btn.disabled=true;
    try {await handler(new FormData(form),form)}
    catch(err){form.querySelector('.error').textContent=err.message}
    finally{btn.disabled=false}
  };
  if(btn)btn.onclick=confirmForm;
  form.onsubmit=ev=>{ev.preventDefault();confirmForm()};
  form.onkeydown=ev=>{
    if(ev.key==='Enter'&&ev.target.matches('input[type=number],input[type=date]')){
      ev.preventDefault();confirmForm();
    }
  };
}
const field=(label,key,value,min,max,type='number',step=1)=>`<label class="field">${label}<input required type="${type}" name="${key}" value="${value}" min="${min}" max="${max}" step="${step}"></label>`;
function apply(changes){
  Object.assign(state,changes);
  modal.close();render();
}
function setRows(data,save){
  rows=data;saved=false;
  try{
    if(save){localStorage.setItem(storage,JSON.stringify(rows));saved=true}
    else localStorage.removeItem(storage);
  }catch{notify('No se pudo actualizar el almacenamiento. Los cambios solo se aplican en esta sesión.')}
  apply({...rangeOf(rows),zone:'avg',page:0});
  scrollTo(0,0);
}
function saveSoil(entries){
  const updated=soilLog(entries);
  const encoded=JSON.stringify(updated);
  let concurrent=false;
  try{
    concurrent=localStorage.getItem(soilStorage)!==soilSnapshot;
    if(!concurrent){
      localStorage.setItem(soilStorage,encoded);
      soilSnapshot=encoded;
      soilMessage='';
    }
  }catch{
    soilMessage='Almacenamiento no disponible. Las temperaturas de suelo solo se conservan en esta sesión. Exporta una copia Excel antes de cerrar.';
  }
  if(concurrent)throw Error('El historial de suelo cambió en otra pestaña. Recarga la página antes de guardar.');
  soilEntries=updated;
  apply({page:4});
  scrollTo(0,0);
  notify(soilMessage||'Historial de suelo actualizado. Riesgo recalculado.');
}
function soilForm(previous){
  const now=new Date();
  const date=previous?soilDate(previous.m):new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16);
  dialog(previous?'Editar medición de suelo':'Nueva medición de suelo',
    `<p>Usa la fecha y hora del garaje. Cada TS se aplicará desde ese momento hasta la siguiente medición del mismo punto.</p>
    ${field('Fecha y hora de la medición','when',date,'2000-01-01T00:00','2099-12-31T23:59','datetime-local',60)}
    <div class="soil-inputs">${GS.map((g,i)=>`<label class="field"><span>${dot(palette[i+1])} ${tsName(g)} · ${g}</span><span class="soil-input"><input inputmode="decimal" type="text" name="${g}" value="${previous?.[g]??''}" placeholder="—" maxlength="7" aria-label="Temperatura ${tsName(g)} en °C"><span>°C</span></span></label>`).join('')}</div>
    ${hint('Si falta una lectura, deja su campo vacío. Seguirá vigente la anterior de ese punto. Antes de su primera medición no se estima el riesgo.')}
    ${sub('Se guarda en este navegador. La próxima descarga de los termohigrómetros usará estas temperaturas automáticamente.')}`,
    previous?'Guardar cambios':'Guardar medición',fd=>{
      const m=soilMinute(fd.get('when'));
      const r={m};
      for(const g of GS)r[g]=soilNumber(fd.get(g),g);
      saveSoil([...soilEntries.filter(x=>x!==previous),r]);
    });
}
function soilImport(){
  dialog('Importar temperaturas de suelo',`<p>Selecciona un Excel exportado por la aplicación o un CSV con las columnas Fecha y hora, TS1, TS2 y TS3. Las lecturas de aire se importan por separado.</p>
    <label class="drop">${icon('file-spreadsheet')}Mediciones de suelo<input type="file" name="soil" accept=".xlsx,.xls,.csv" required></label>
    <div>${button('file-down','Plantilla de suelo CSV','soilTemplate','plain')}</div>`,'Revisar mediciones',async(fd,form)=>{
    const incoming=await readSoilFile(fd.get('soil'));
    if(!modal.open||!form.isConnected)return;
    const {entries,replaced}=mergeSoil(soilEntries,incoming);
    dialog('Revisar temperaturas',table(['Medición','TS1','TS2','TS3'],incoming.map(r=>[soilStamp(r.m),...GS.map(g=>tempText(r[g]))]))+
      `<p>Se actualizarán ${replaced} valores ya existentes del mismo punto y minuto. Las celdas vacías conservan los datos previos. El historial quedará con ${entries.length} registros.</p>`,'Confirmar importación',()=>saveSoil(entries));
  });
}
function importDialog(){
  dialog('Importar mediciones',`<p>Selecciona uno o varios CSV o Excel. Se leen en este dispositivo. Se requieren fecha y hora, temperatura en °C y humedad relativa en %.</p>
    <label class="drop">${icon('file-spreadsheet')}Archivos de sensores<input required type="file" name="files" multiple accept=".csv,.xlsx,.xls,.xlsm"></label>
    <p>Indica Entrada, G1, G2 o G3 en la columna Sensor o en el nombre de archivo. Fecha: día/mes/año o año-mes-día, con hora de 24 horas. Los minutos se agrupan por hora de reloj.</p>
    <label class="field">Al aplicar los datos<select name="mode"><option value="merge">Actualizar horas coincidentes y añadir nuevas</option><option value="replace">Reemplazar todo el conjunto de datos</option></select></label>
    <label class="row small"><input type="checkbox" name="save" checked> Conservar los datos en este navegador</label>
    <div>${button('file-down','Descargar plantilla CSV','template','plain')}</div>
    ${button('thermometer','Registrar temperaturas del suelo','newSoil','option')}${button('file-up','Importar solo temperaturas de suelo','loadSoil','option')}`,'Revisar datos',async (fd,form)=>{
    const arr=[];
    for(const f of fd.getAll('files')){
      try{
        const parsed=await fileRows(f);
        for(const row of parsed)arr.push(row);
      }catch(err){throw Error(f.name+': '+err.message)}
    }
    if(!modal.open||!form.isConnected)return;
    const merge=fd.get('mode')==='merge',next=merge?combine(rows,arr):arr;
    if(next.length>200000)throw Error('El conjunto supera las 200.000 lecturas. Limita el periodo.');
    const [a,b]=bounds(next);
    if(b-a>24*366*6)throw Error('El intervalo supera seis años. Comprueba el formato de las fechas.');
    const count=SENSORS.map(s=>[s,arr.filter(r=>r[1]===s).length]);
    dialog('Confirmar importación',table(['Sensor','Lecturas nuevas'],count.map(([s,n])=>[sensor(s),num(n,0)]))+
      `<p>${merge?`Se sustituirán ${num(rows.length+arr.length-next.length,0)} lecturas previas con el mismo sensor y hora.`:'Se reemplazarán todas las lecturas de aire actuales.'} El conjunto resultante tendrá <b>${num(next.length,0)} lecturas</b> del ${day(a,true)} al ${day(b,true)}. Se mantiene el historial local de suelo. Si el Excel incluye la hoja Suelo, impórtala por separado en Condensación.</p>`+
      hint(fd.has('save')?'Este navegador recordará el conjunto importado. Puedes recuperar el histórico incluido desde Calidad de datos.':'Solo para esta sesión. Al confirmar también se eliminará cualquier importación guardada anteriormente en este navegador.',!fd.has('save')),
      'Confirmar importación',()=>setRows(next,fd.has('save')));
  });
}
const fileTitle=()=>`Berdintasuna_${state.from}_${state.to}`;
const actions={
  menu:()=>document.body.classList.toggle('opened'),
  close:()=>modal.close(),
  resetDates:()=>apply(rangeOf(rows)),
  dates:()=>{
    const {from,to}=rangeOf(rows);
    dialog('Periodo de análisis',`<div class="grid halves">${field('Desde','from',state.from,from,to,'date')}${field('Hasta','to',state.to,from,to,'date')}</div>
      <div class="row">${[7,30].map(n=>`<button type="button" data-days="${n}">Últimos ${n} días</button>`).join('')}${button('','Todo','resetDates')}</div>
      <p>Intervalo disponible: ${day(hourOf(from),true)} – ${day(hourOf(to),true)}. Ambos extremos se incluyen.</p>`,'Aplicar filtro',fd=>{
      if(fd.get('from')>fd.get('to'))throw Error('La fecha inicial debe ser anterior o igual a la final.');
      apply(Object.fromEntries(fd));
    });
  },
  settings:()=>dialog('Configuración del análisis',`<p>Los cambios afectan a los indicadores y a los informes de esta sesión.</p>
    ${field('Margen para ventilación (hPa)','margin',state.margin,0,10,'number',.1)}
    ${field('Umbral de humedad relativa (%)','threshold',state.threshold,1,100)}
    ${hint('Valores iniciales orientativos: ±1 hPa y 65 %. Las temperaturas del suelo se registran en Condensación.')}`,'Guardar ajustes',fd=>apply(Object.fromEntries([...fd].map(([k,v])=>[k,+v])))),
  dry:()=>dialog('Potencial de secado',`<p>Porcentaje de horas comparables en las que renovar aire podría favorecer el secado. Se compara la presión de vapor del interior con la de Entrada, suponiendo presión atmosférica similar.</p>
    <p><b>Favorable:</b> diferencia interior menos exterior superior a ${num(state.margin)} hPa.<br><b>Indeterminado:</b> dentro del margen de ±${num(state.margin)} hPa.<br><b>Desfavorable:</b> por debajo del límite inferior.</p>`+hint('Es una estimación histórica. Mantén siempre la ventilación obligatoria por seguridad.',true)+settings()),
  help:()=>dialog('Metodología',`<p><b>Datos.</b> El histórico inicial procede de garaje-berdintasuna.vercel.app. Entrada se considera representativa del exterior. Se desconoce la calibración de los sensores.</p>
    <p><b>Comparación.</b> Primero calculamos los parámetros por lectura. Promediamos por sensor y hora del reloj, incluidas las horas repetidas. La media del garaje utiliza los G disponibles con igual peso. «Cuatro sensores» exige las cuatro mediciones. Las tarjetas del resumen y los gráficos comparados usan solo horas con Entrada.</p>
    <p><b>Seguimiento interior.</b> Diagnóstico y condensación incluyen todas las horas interiores de la zona, salvo en modo «Cuatro sensores». No se completan huecos. Las rachas cuentan muestras horarias consecutivas. Las diferencias de HR se expresan en puntos.</p>
    <p><b>Suelo.</b> Cada TS se compara con el rocío de su propio termohigrómetro desde el minuto de medición hasta la siguiente lectura de ese punto. Hay riesgo cuando TS ≤ rocío. El total cuenta una sola vez cada hora con riesgo en algún punto. Los periodos sin TS previa no se evalúan. Las temperaturas entre visitas se suponen constantes.</p>
    <p><b>Aproximación de Magnus.</b> Para temperatura T en °C y humedad relativa HR en %, γ = ln(HR/100) + 17,62 T / (243,12 + T). Presión de vapor: 6,112 exp(γ) hPa. Humedad absoluta: 216,7 × presión de vapor / (273,15 + T) g/m³. Rocío: 243,12 γ / (17,62 − γ) °C.</p>
    <p>Los umbrales son configurables y orientativos. No se diagnostican filtraciones ni se mide la calidad del aire. Los cálculos se realizan localmente.</p>`+settings()),
  import:importDialog,
  newSoil:()=>soilForm(),
  loadSoil:soilImport,
  soilTemplate:()=>{
    const a=document.createElement('a');
    a.href='data:text/csv;charset=utf-8,'+encodeURIComponent('\ufeffFecha y hora;TS1;TS2;TS3\r\n');
    a.download='Plantilla_suelo.csv';a.click();
  },
  restore:()=>dialog('Restaurar histórico',`<p>Se eliminarán los datos de aire importados del navegador y se recuperarán las 6.051 lecturas originales. Se conservará el registro de temperaturas del suelo. Exporta antes a Excel si quieres conservar los datos de aire.</p>`,'Restaurar',()=>setRows(HISTORICO,false)),
  template:()=>{
    const a=document.createElement('a');
    a.href='data:text/csv;charset=utf-8,'+encodeURIComponent('\ufeffFecha y hora;Sensor;Temperatura (°C);Humedad (%)\r\n2026-12-21 08:00;Entrada;11,5;70\r\n2026-12-21 08:00;G1;19,5;54\r\n');
    a.download='Plantilla_Berdintasuna.csv';a.click();
  },
  export:()=>dialog('Exportar análisis',`<p>${periodText()} · ${zones[state.zone]}</p>
    ${button('file-text','<span>Informe PDF<small>Resumen, ventilación, episodios y calidad</small></span>','pdf','option')}
    ${button('file-spreadsheet','<span>Libro de Excel<small>Periodo seleccionado e historial completo de suelo</small></span>','xlsx','option')}`),
  pdf:()=>{pdfReport().save(fileTitle()+'.pdf');modal.close()},
  xlsx:()=>{XLSX.writeFile(workbook(),fileTitle()+'.xlsx',{compression:true});modal.close()}
};
document.addEventListener('click',ev=>{
  const b=ev.target.closest('button');
  if(!b)return;
  const {page,action,days,hour,edit,remove}=b.dataset;
  if(edit!==undefined)soilForm(soilEntries.find(x=>x.m===+edit));
  else if(remove!==undefined){
    dialog('Eliminar medición',`<p>¿Eliminar las temperaturas del ${soilStamp(+remove)}? Se recalcularán las horas afectadas con la medición anterior de cada punto, si existe.</p>`,'Eliminar registro',()=>saveSoil(soilEntries.filter(x=>x.m!==+remove)));
  }else if(hour!==undefined){
    const x=A.pairs.find(x=>x.h===+hour);
    dialog(stamp(x.h),hint(`<b>Secado ${statusNames[x.status].toLowerCase()}</b> · Diferencia de presión de vapor: ${plus(x.delta.e,2)} hPa. Margen: ±${num(state.margin)} hPa.`)+
      table(['Indicador','Entrada',zoneText(),'Diferencia'],keys.map(k=>[metrics[k][0],num(x.o[k],2),num(x.g[k],2),plus(x.delta[k],2)+' '+(k==='r'?'pts':metrics[k][1])]))+
      table(['Sensor','°C','HR (%)','g/m³','Rocío (°C)'],GS.map(s=>[sensor(s),...['t','r','a','d'].map(k=>num(x[s]?.[k],2))]))+sub('Los guiones indican que falta el dato. La comparación usa la zona seleccionada.'));
  }else if(page!==undefined){
    state.page=Number(page);
    document.body.classList.remove('opened');render();scrollTo(0,0);
  }else if(days){
    const [a,z]=bounds(rows);
    apply({to:iso(z),from:iso(Math.max(a,z-24*(+days-1)))});
  }else if(action){
    if(action!=='menu')document.body.classList.remove('opened');
    try{actions[action]()}catch(err){
      if(modal.open)modal.querySelector('.error').textContent=err.message;
      else notify(err.message);
      console.error(err);
    }
  }
});
$('#main').addEventListener('change',ev=>{
  if(ev.target.tagName==='SELECT'){
    const {id,value}=ev.target;
    state[id]=value;render();document.getElementById(id)?.focus({preventScroll:true});
  }
});
document.addEventListener('keydown',e=>{if(e.key==='Escape')document.body.classList.remove('opened')});
Chart.defaults.font.family='Inter, Arial, sans-serif';
Chart.defaults.font.size=11;
Chart.defaults.color='#6b7b92';
render();
