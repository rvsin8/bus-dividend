import {displayRoute,monthIndex,monthKey,monthLabel,normalizeRoute,weighted,monthly} from './analysis';
import {cameraRegister,routeStory,windowName} from './route-story';
import {citationID} from './citation-reference';
import {settingsURL} from './share';
import {annotateCitationPNG} from './citation-png';
import type {Config,Monthly,Result,Snapshot} from './types';

const dates=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const printDate=(date:string)=>dates.format(new Date(date.length===10?date+'T12:00Z':date));
const palette={paper:'#FDF8F1',ink:'#484D40',title:'#5D1D2E',pink:'#FBCDD3',lime:'#CAEB7E',rule:'#D0B391',inset:'#F6ECDF'};
const sans='"Source Sans 3", Arial, sans-serif';
const display='Fraunces, Georgia, serif';
const WIDTH=1200;
const MARGIN=64;

function percentage(n:number|null) {
  if(n===null || !Number.isFinite(n)) return 'Unavailable';
  return (n<0?'−':n>0?'+':'')+Math.abs(n).toFixed(1)+'%';
}
function yearEarlier(months:string[]) { return months.map(month=>monthKey(monthIndex(month)-12)); }

function observedWindow(series:Monthly[],months:string[],rowIndices:number[],value?:Monthly|null) {
  const rows=series.filter(row=>months.includes(row.month));
  const complete=months.length>0 && rows.length===months.length;
  const observed=complete ? (value===undefined ? weighted(rows) : value) : null;
  return {months:[...months],speed:observed?.speed??null,miles:observed?.miles??null,hours:observed?.hours??null,
    rows:observed?.rows??null,observedMonths:rows.map(row=>row.month),sourceRowIndices:rowIndices};
}
function printWindow(window:ReturnType<typeof observedWindow>) {
  return {value:window.speed===null?'Unavailable':window.speed.toFixed(2),
    interval:window.months.length?windowName(window.months):'Dates unavailable'};
}

function makeEvidence(result:Result,config:Config,snapshot:Snapshot,site?:{origin:string;sourceHash:string}) {
  const source=snapshot.sources.filter(s=>s.id==='cudb-vcni'||s.id==='ki2b-sg5y');
  const monthsByRoute=new Map<string,Map<string,number[]>>();
  let through='';
  snapshot.speed_rows.forEach((row,index)=>{
    const month=row.month.slice(0,7);
    if(month>through) through=month;
    if(row.day_type!==config.day || (config.period!=='All' && row.period!==config.period)) return;
    const id=normalizeRoute(row.route_id);
    if(id!==result.route && !(config.method==='control' && id===config.control)) return;
    let byMonth=monthsByRoute.get(id);
    if(!byMonth){byMonth=new Map();monthsByRoute.set(id,byMonth);}
    const indices=byMonth.get(month)??[];indices.push(index);byMonth.set(month,indices);
  });
  const indices=(routeID:string,months:string[])=>months.flatMap(month=>monthsByRoute.get(routeID)?.get(month)??[]);
  const before=observedWindow(result.series,result.preMonths,indices(result.route,result.preMonths),result.pre);
  const after=observedWindow(result.series,result.postMonths,indices(result.route,result.postMonths),result.post);
  const prior=(months:string[])=>{
    const previous=yearEarlier(months);
    return observedWindow(result.series,previous,indices(result.route,previous));
  };
  const priorBefore=prior(result.preMonths),priorAfter=prior(result.postMonths);
  const priorChange=priorBefore.speed!==null && priorBefore.speed>0 && priorAfter.speed!==null
    ?100*(priorAfter.speed-priorBefore.speed)/priorBefore.speed:null;
  const sameMonthsLastYear={before:priorBefore,after:priorAfter,rawChangePct:priorChange};
  const controlSeries=config.method==='control'?monthly(snapshot,config.control,config):null;
  const control=controlSeries?{
    route:config.control,before:observedWindow(controlSeries,result.preMonths,indices(config.control,result.preMonths)),
    after:observedWindow(controlSeries,result.postMonths,indices(config.control,result.postMonths))}:null;
  const sourceSha256=site?.sourceHash??null;
  const studyId=sourceSha256?citationID(result.route,config,sourceSha256):null;
  const studyURL=site?settingsURL(site.origin,config,result.route,site.sourceHash):null;
  const shortURL=site&&studyId?new URL('/?c='+encodeURIComponent(studyId),site.origin).href:null;
  const event=cameraRegister(result,snapshot);
  const eventIDs=snapshot.events.flatMap((row,i)=>normalizeRoute(row.route)===result.route&&
    (row.implementation_date.slice(0,10)===event.date || row.implementation_date.slice(0,10)===event.earlierBusLaneDate)?[i]:[]);
  const caveat='Before/after comparison. It does not show what caused the change.';
  const story=routeStory(result,config,snapshot);
  const manifest={schema:'nyc-bus-speed-citation/2',route:result.route,method:config.method,config:{...config},
    sourceSha256,studyId,studyURL,shortURL,status:result.status,eligible:result.valid,before,after,
    rawChangePct:result.pct,adjustedChangePct:result.netPct,sameMonthsLastYear,control,
    event:{...event,sourceRowIndices:eventIDs},throughMonth:through,retrievedAt:snapshot.retrieved_at,
    source:source.map(s=>({id:s.id,url:s.url,query:s.query_url,updatedAt:s.updated_at})),
    rowIndexBase:0,rowArrays:{speed:'speed_rows',event:'events'},
    formula:{speed:'sum(total_mileage) / sum(total_operating_time)',rawChangePct:'100 × (after mph − before mph) / before mph',adjustedChangePct:'100 × (route change in mph − comparison route change in mph) / route before mph'},
    statement:story.statement,adjustedStatement:story.adjusted,priorAble:result.priorAble,caveat};
  return manifest;
}

export function citationContent(result:Result,config:Config,snapshot:Snapshot,site?:{origin:string;sourceHash:string}) {
  const evidence=makeEvidence(result,config,snapshot,site);
  const fields=imageTextFromManifest(evidence);
  const caption=[evidence.statement,evidence.adjustedStatement,evidence.caveat,'MTA camera register: '+fields.basis,
    'Same months a year earlier (context, not a control): '+fields.context,fields.source+'. '+fields.freshness+'.'].filter(Boolean).join(' ');
  return {...fields,caption,manifest:{...evidence,caption}};
}

function imageTextFromManifest(m:ReturnType<typeof makeEvidence>) {
  const {config,before,after,caveat,studyId,shortURL}=m;
  const route=displayRoute(m.route),day=config.day==='1'?'Weekday':'Weekend';
  const period=config.period==='All'?'all service periods':config.period.toLowerCase()+' service';
  const credit='Analysis of MTA Open Data ('+m.source.map(s=>s.id).join(', ')+')';
  const freshness='Data through '+(m.throughMonth?monthLabel(m.throughMonth,true):'an unknown month')+' · Retrieved '+printDate(m.retrievedAt);
  const basis=m.event.date
    ? (m.priorAble?'Expanded enforcement':'Camera enforcement')+' · '+printDate(m.event.date)+'.'+
      (m.event.earlierBusLaneDate?' Bus-lane cameras since '+printDate(m.event.earlierBusLaneDate)+'.':'')+
      (m.event.announcement?' NYC DOT dates the expansion announcement to '+printDate(m.event.announcement.date)+'. It added double-parking and bus-stop violations.':'')
    :'The MTA camera register has no event date for this route.';
  const adjusted=config.method==='control';
  const comparison=adjusted?'Change relative to '+displayRoute(config.control):'Observed change';
  const reason=!m.eligible?m.status.replace('Incomplete panel','Available months'):'';
  const detail=adjusted&&m.eligible?'The route’s own speed changed '+percentage(m.rawChangePct)+'.':'';
  const {before:priorBefore,after:priorAfter,rawChangePct:priorChange}=m.sameMonthsLastYear;
  const context=priorChange===null?'The previous year has incomplete windows for these settings.':
    windowName(priorBefore.months)+' · '+priorBefore.speed!.toFixed(2)+' mph / '+
    windowName(priorAfter.months)+' · '+priorAfter.speed!.toFixed(2)+' mph ('+percentage(priorChange)+').';
  return {route,service:day+' buses · '+period,comparison,value:percentage(m.eligible?(adjusted?m.adjustedChangePct:m.rawChangePct):null),
    before:printWindow(before),after:printWindow(after),reason,details:[detail,basis].filter(Boolean),context,detail,basis,
    caveat,freshness,source:credit,studyId,shortURL,
    file:['nyc-bus-speeds',route.toLowerCase().replace(/[^a-z0-9]+/g,'-'),day.toLowerCase(),config.period.toLowerCase(),config.method,
      adjusted?config.control.toLowerCase():'',config.window+'mo',config.warningDays+'d',m.retrievedAt.slice(0,10)].filter(Boolean).join('-')+'.png'};
}

type Card=ReturnType<typeof citationContent>;
export async function renderCitationImage(card:Card):Promise<Blob>{
  if(document.fonts)await Promise.allSettled([
    document.fonts.load('600 86px Fraunces',card.route+' 0123456789'),document.fonts.load('400 36px "Source Sans 3"',card.caption),
    document.fonts.load('600 36px "Source Sans 3"',card.service)]);
  const canvas=document.createElement('canvas');canvas.width=WIDTH;
  const ctx=canvas.getContext('2d');
  if(!ctx) throw new Error('This browser could not draw the citation image.');
  const width=WIDTH-2*MARGIN;
  const commands:Array<()=>void>=[];
  function rect(x:number,y:number,w:number,h:number,color:string){commands.push(()=>{ctx!.fillStyle=color;ctx!.fillRect(x,y,w,h);});}
  function text(copy:string,x:number,y:number,font:string,color:string=palette.ink,align:CanvasTextAlign='left'){
    commands.push(()=>{ctx!.font=font;ctx!.fillStyle=color;ctx!.textAlign=align;ctx!.fillText(copy,x,y);});}
  function paragraph(copy:string,x:number,y:number,max:number,size:number,step:number,weight=400,color:string=palette.ink){
    const font=weight+' '+size+'px '+sans;ctx!.font=font;
    let line='';
    for(const word of copy.split(/\s+/)){
      const next=line?line+' '+word:word;
      if(line && ctx!.measureText(next).width>max){text(line,x,y,font,color);y+=step;line=word;}else line=next;
    }
    if(line){text(line,x,y,font,color);y+=step;}return y;
  }
  text('New York City bus speeds',MARGIN,79,'600 42px '+display,palette.title);
  rect(MARGIN,106,width,2,palette.rule);
  text(card.route,MARGIN,210,'600 99px '+display,palette.title);
  text(card.service,MARGIN,265,'400 40px '+sans);
  const column=(width-44)/2;
  function plate(x:number,value:Card['before'],band:string){
    rect(x,303,column,11,band);
    text(value.interval,x,367,'600 36px '+sans);
    const observed=value.value!=='Unavailable';
    const font='600 '+(observed?88:58)+'px '+display;
    text(value.value,x,475,font,palette.title);
    if(observed){ctx!.font=font;text('mph',x+ctx!.measureText(value.value).width+12,474,'400 35px '+sans);}
  }
  plate(MARGIN,card.before,palette.lime);plate(MARGIN+column+44,card.after,palette.pink);
  // Insert the background before drawing text. Its final height depends on wrapping.
  const blockTop=514;let blockHeight=0;
  commands.push(()=>{ctx!.fillStyle=palette.inset;ctx!.fillRect(MARGIN,blockTop,width,blockHeight);});
  const inset=MARGIN+28;
  text(card.comparison,inset,580,'600 40px '+sans,palette.title);
  text(card.value,WIDTH-inset,580,'600 56px '+display,palette.title,'right');
  let y=paragraph(card.caveat,inset,639,width-56,39,47,400,palette.title);
  if(card.detail || card.reason) y=paragraph(card.detail||card.reason,inset,y+3,width-56,33,40);
  blockHeight=y-blockTop-9;
  y+=54;
  text('Camera register',MARGIN,y,'600 33px '+sans,palette.title);
  y=paragraph(card.basis,MARGIN,y+44,width,34,43);
  y+=30;
  text('Same months a year earlier · context, not a control',MARGIN,y,'600 33px '+sans,palette.title);
  y=paragraph(card.context,MARGIN,y+44,width,33,42);
  rect(MARGIN,y+2,width,2,palette.rule);
  y=paragraph(card.source,MARGIN,y+52,width,31,38,600);
  y=paragraph(card.freshness,MARGIN,y+4,width,31,38);
  if(card.shortURL && card.studyId){
    const link=new URL(card.shortURL);
    const reference=link.host+link.pathname+link.search;
    const refFont='400 31px '+sans;ctx.font=refFont;
    if(ctx.measureText(reference).width<=width) y=paragraph(reference,MARGIN,y+4,width,31,38);
    else {
      y=paragraph(link.host,MARGIN,y+4,width,31,38);
      y=paragraph(link.pathname+link.search,MARGIN,y,width,31,38);
    }
  }
  canvas.height=y+8;
  ctx.fillStyle=palette.paper;ctx.fillRect(0,0,WIDTH,canvas.height);commands.forEach(draw=>draw());
  const image=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('This browser could not create a PNG.')),'image/png'));
  return annotateCitationPNG(image,card.caption,card.manifest.studyURL??'',card.manifest);
}
