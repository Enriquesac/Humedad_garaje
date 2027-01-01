// Las fechas representan horas del reloj del registrador, sin conversión por zona horaria.
const HOUR = 3600000, SENSORS = ['Entrada','G1','G2','G3'], GS = SENSORS.slice(1);
const metrics = {
  t: ['Temperatura','°C','thermometer','#e6803e'],
  r: ['Humedad relativa','%','droplets','#387aeb'],
  a: ['Humedad absoluta','g/m³','waves','#0b9f91'],
  d: ['Punto de rocío','°C','cloud-drizzle','#8b65dc'],
  e: ['Presión de vapor','hPa','gauge','#2783af']
};
const keys = Object.keys(metrics);
const iso = h => new Date(h*HOUR).toISOString().slice(0,10);
const hourOf = date => Date.parse(date+'T00:00:00Z')/HOUR;
const pad = n => String(n).padStart(2,'0');
const time = h => pad(h%24)+':00';
const months = 'ene feb mar abr may jun jul ago sep oct nov dic'.split(' ');
function day(h,year=false){
  const [y,m,d]=iso(h).split('-');
  return `${+d} ${months[m-1]}${year?' '+y:''}`;
}
const stamp = h => day(h,true)+' · '+time(h);
function mean(xs,fn=x=>x){
  return xs.length?xs.reduce((sum,x)=>sum+fn(x),0)/xs.length:null;
}
function extreme(xs,fn,sign=1){
  return xs.reduce((best,x)=>best==null || sign*fn(x)>sign*fn(best)?x:best,null);
}
function magnus(t,r){
  const log = Math.log(r/100)+17.62*t/(243.12+t);
  const e=6.112*Math.exp(log);
  return {t,r,e,a:216.7*e/(273.15+t),d:243.12*log/(17.62-log)};
}
function average(items){
  return items.length ? Object.fromEntries(keys.map(k=>[k,mean(items,x=>x[k])])) : null;
}
function group(items,fn){
  const map=new Map();
  for(const item of items){
    const key=fn(item);
    if(!map.has(key))map.set(key,[]);
    map.get(key).push(item);
  }
  return map;
}
function consecutive(items,ok){
  const result=[];
  let last;
  for (const x of items) {
    if(!ok(x))continue;
    if(!last||last.at(-1).h!==x.h-1){last=[];result.push(last)}
    last.push(x);
  }
  return result.sort((a,b)=>b.length-a.length);
}
function bounds(rows){
  return [extreme(rows,x=>x[0],-1)[0],extreme(rows,x=>x[0])[0]];
}
// El registro de suelo conserva minutos del reloj local, incluso entre dos muestras de aire.
const tsName=g=>'TS'+g.slice(1);
const soilDate=m=>new Date(m*60000).toISOString().slice(0,16);
const soilStamp=m=>day(m/60,true)+' · '+soilDate(m).slice(-5);
function soilMinute(str){
  const m=Date.parse(str+'Z')/60000;
  if(!Number.isInteger(m)||m<hourOf('2000-01-01')*60||m>=hourOf('2100-01-01')*60||soilDate(m)!==str)
    throw Error('Fecha u hora de medición no válida.');
  return m;
}
function soilLog(entries){
  const dates=new Set();
  for(const entry of entries){
    if(!Number.isInteger(entry.m)||entry.m<hourOf('2000-01-01')*60||entry.m>=hourOf('2100-01-01')*60)throw Error('Fecha de suelo no válida.');
    if(dates.has(entry.m))throw Error('Ya hay una medición en esa fecha y hora. Edita el registro existente.');
    dates.add(entry.m);
    if(!GS.some(g=>entry[g]!=null))throw Error('Introduce al menos una temperatura de suelo.');
    for(const g of GS){
      const t=entry[g];
      if(t!=null&&(!Number.isFinite(t)||t< -60||t>80))throw Error(`${tsName(g)} debe estar entre −60 y 80 °C.`);
    }
  }
  return [...entries].sort((a,b)=>a.m-b.m);
}
function soilAnalysis(interior,zone,entries){
  const log=soilLog(entries);
  const zones=GS.includes(zone)?[zone]:GS;
  const riskHours=new Set(),assessed=new Set();
  const points=zones.map(g=>{
    const records=log.filter(r=>r[g]!=null);
    let i=0,reading;
    const samples=[];
    for(const x of interior){
      while(i<records.length&&records[i].m<=x.h*60)reading=records[i++];
      if(!x[g])continue;
      const sample={h:x.h,dew:x[g].d};
      if(reading){
        sample.m=reading.m;
        sample.t=reading[g];
        sample.margin=sample.t-sample.dew;
        // Evitar falsos negativos debidos al redondeo de Magnus con HR del 100 %.
        if(Math.abs(sample.margin)<1e-10)sample.margin=0;
        sample.risk=sample.margin<=0;
        assessed.add(x.h);
        if(sample.risk)riskHours.add(x.h);
      }
      samples.push(sample);
    }
    const valid=samples.filter(x=>x.m!=null);
    const runs=consecutive(valid,x=>x.risk);
    return {g,ts:tsName(g),samples,valid,runs,low:extreme(valid,x=>x.margin,-1),
      count:valid.filter(x=>x.risk).length};
  });
  const episodes=points.flatMap(p=>p.runs.map(w=>({g:p.g,ts:p.ts,w,low:extreme(w,x=>x.margin,-1)})))
    .sort((a,b)=>b.w.length-a.w.length||a.w[0].h-b.w[0].h);
  return {log,points,episodes,count:riskHours.size,total:assessed.size};
}
function analysis(rows,s,soilEntries=[]){
  const start=hourOf(s.from),end=hourOf(s.to)+23;
  const raw=rows.filter(([h])=>h>=start&&h<=end);
  const all=[...group(raw,x=>x[0])].sort((a,b)=>a[0]-b[0]).map(([h,list])=>{
    const x={h};
    for (const [sensor,rr] of group(list,r=>r[1])){
      x[sensor]=average(rr.map(r=>magnus(r[2],r[3])));
    }
    x.n=GS.filter(name=>x[name]).length;
    x.g=GS.includes(s.zone)?x[s.zone]:s.zone==='full'&&x.n!==3?null:average(GS.map(name=>x[name]).filter(Boolean));
    x.o=x.Entrada;
    if(x.g&&x.o){
      x.delta=Object.fromEntries(keys.map(k=>[k,x.g[k]-x.o[k]]));
      x.status=x.delta.e>s.margin?0:x.delta.e< -s.margin?2:1;
    }
    return x;
  });
  const pairs=all.filter(x=>x.delta);
  const interior=s.zone==='full'?pairs:all.filter(x=>x.g);
  const statsOf=xs=>({
    count:xs.length, g:average(xs.map(x=>x.g)),o:average(xs.map(x=>x.o)),
    delta:average(xs.map(x=>x.delta)),
    counts:[0,1,2].map(n=>xs.filter(x=>x.status===n).length)
  });
  const stats=statsOf(pairs);
  const hours=Array.from({length:24},(_,i)=>{
    const xs=pairs.filter(x=>x.h%24===i);
    return {i,...statsOf(xs),abs:mean(xs,x=>Math.abs(x.delta.r))};
  });
  const daily=[];
  const days=group(pairs,x=>Math.floor(x.h/24));
  for(let n=start/24;n<=end/24;n++){
    const xs=days.get(n)||[];
    daily.push({h:n*24,...statsOf(xs),peak:extreme(xs,x=>Math.abs(x.delta.r))});
  }
  const sensors=SENSORS.map(name=>{
    const xs=all.filter(x=>x[name]);
    const original=raw.filter(r=>r[1]===name);
    const gaps=[];
    for(let i=1;i<xs.length;i++)if(xs[i].h-xs[i-1].h>1)gaps.push([xs[i-1].h+1,xs[i].h-1]);
    const dupes=[...group(original,r=>r[0])].filter(([,v])=>v.length>1);
    const values=xs.map(x=>x[name]);
    return {name,count:xs.length,raw:original.length,first:xs[0]?.h,last:xs.at(-1)?.h,gaps,dupes,
      missing:gaps.reduce((sum,[a,b])=>sum+b-a+1,0),avg:average(values),
      peak:extreme(values,x=>x.d)?.d, high:values.filter(x=>x.r>=s.threshold).length,
      min:extreme(values,x=>x.t,-1)?.t,max:extreme(values,x=>x.t)?.t,
      minR:extreme(values,x=>x.r,-1)?.r,maxR:extreme(values,x=>x.r)?.r};
  });
  const episodes=consecutive(interior,x=>x.g.r>=s.threshold);
  const soil=soilAnalysis(interior,s.zone,soilEntries);
  const common=all.filter(x=>x.n===3&&x.o);
  return {all,raw,pairs,stats,interior,hours,daily,sensors,episodes,soil,common,
    g3:mean(common,x=>x.G3.t-(x.G1.t+x.G2.t)/2),
    peak:extreme(hours.filter(x=>x.count),x=>x.abs),
    maxD:extreme(interior,x=>x.g.d),
    wetter:pairs.filter(x=>x.delta.e>0).length,
    contrary:pairs.filter(x=>x.delta.r<0&&x.delta.e>0).length};
}

// Correlación de cambios horarios. No se conectan muestras separadas por huecos.
function delays(pairs,k){
  const byH=new Map(pairs.map(x=>[x.h,x]));
  const diffs=new Map();
  for(const {h,o,g} of pairs){
    const prev=byH.get(h-1);
    if(prev)diffs.set(h,[o[k]-prev.o[k],g[k]-prev.g[k]]);
  }
  return Array.from({length:25},(_,lag)=>{
    let a=0,b=0,c=0,d=0,e=0,n=0;
    for(const [h,[x]] of diffs){
      const y=diffs.get(h+lag)?.[1];
      if(y==null)continue;
      n++;a+=x;b+=y;c+=x*x;d+=y*y;e+=x*y;
    }
    const den=Math.sqrt((n*c-a*a)*(n*d-b*b));
    return {lag,n,r:n>=24&&den>1e-8?(n*e-a*b)/den:null};
  });
}

// Pronóstico histórico a una hora. El ajuste y su evaluación respetan el orden temporal.
function forecast(pairs){
  const steps=[];
  for(let i=1;i<pairs.length;i++){
    const prev=pairs[i-1],next=pairs[i];
    if(next.h===prev.h+1)steps.push({x:prev.delta.e,r:prev.g.r,y:next.g.r});
  }
  if(steps.length<168)return null;
  const split=Math.floor(steps.length*.7);
  const train=steps.slice(0,split),test=steps.slice(split);
  const x0=mean(train,q=>q.x),y0=mean(train,q=>q.y-q.r);
  const variance=mean(train,q=>(q.x-x0)**2);
  const slope=variance>1e-8?mean(train,q=>(q.x-x0)*(q.y-q.r-y0))/variance:0;
  const predict=(r,x)=>Math.min(100,Math.max(0,r+y0+slope*(x-x0)));
  const baseline=mean(test,q=>Math.abs(q.y-q.r));
  const mae=mean(test,q=>Math.abs(q.y-predict(q.r,q.x)));
  const last=pairs.at(-1);
  return {mae,baseline,n:test.length,h:last.h+1,previous:last.g.r,value:predict(last.g.r,last.delta.e)};
}
