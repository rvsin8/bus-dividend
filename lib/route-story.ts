import {displayRoute,monthLabel,normalizeRoute} from './analysis';
import type {Config,Result,Snapshot} from './types';

const launchDate = new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
export const comparisonCaveat = 'This compares two periods. It doesn’t show that cameras caused the change.';

export function windowName(months:string[]) {
  const first=months[0], last=months.at(-1);
  if (!first || !last) return 'an unavailable period';
  if (first === last) return monthLabel(first,true);
  const start=monthLabel(first,true);
  return (first.slice(0,4)===last.slice(0,4)?start.split(' ')[0]:start)+'–'+monthLabel(last,true);
}
// The June expansion release names these existing bus-lane camera routes.
const juneExpansion=new Set(['B44+','B46+','B62','BX12+','BX19','BX36','BX41+','M14+','M15+','M23+','M34+','Q44+','Q54','Q58']);
export function cameraRegister(r:Result,snapshot?:Snapshot) {
  const eventDate=r.event?.implementation_date.slice(0,10) ?? null;
  const earlier=snapshot?.events.find(e=>e.program==='ABLE' && normalizeRoute(e.route)===r.route &&
    (!eventDate || e.implementation_date.slice(0,10)<eventDate))?.implementation_date.slice(0,10) ?? null;
  const announcement=eventDate==='2024-06-20' && juneExpansion.has(r.route) ? {
    date:'2024-06-17',source:'NYC DOT press archive',url:'https://www.nyc.gov/html/dot/html/pr2024/prindex-2024.shtml',
    scopeURL:'https://www.masstransitmag.com/safety-security/press-release/55089548/metropolitan-transportation-authority-ny-mta-mta-activates-automated-camera-enforcement-on-14-bus-routes-across-new-york',
    accessed:'2026-11-10'
  }:null;
  return {date:eventDate,earlierBusLaneDate:earlier,announcement,dataset:'ki2b-sg5y',field:'implementation_date'};
}
export function routeStory(r:Result,c:Config,snapshot?:Snapshot) {
  const route=displayRoute(r.route);
  const service=(c.day==='1'?'weekday':'weekend')+(c.period==='All'?'':' '+c.period.toLowerCase());
  const change=r.pct;
  const complete=r.valid && r.pre && r.post && change!==null;
  const magnitude=change===null?'':Math.abs(change).toFixed(1);
  const movement=change===0?'no change':Number(magnitude)===0?'a change of less than 0.1%':(change!>0?'up ':'down ')+magnitude+'%';
  const statement=complete ? route+' '+service+' buses averaged '+r.pre!.speed.toFixed(2)+' mph in '+windowName(r.preMonths)+' and '+r.post!.speed.toFixed(2)+' mph in '+windowName(r.postMonths)+' ('+movement+').'
    : route+' has no publishable speed comparison for these settings. '+r.status.replace('Incomplete panel','Available months')+'.';
  const register=cameraRegister(r,snapshot);
  const printedDate=(value:string)=>launchDate.format(new Date(value+'T12:00Z'));
  const launch=register.date
    ? (r.priorAble?'Expanded camera enforcement started ':'Camera enforcement started ')+printedDate(register.date)+' (MTA camera register).'+
      (register.announcement?' NYC DOT dates the expansion announcement to '+printedDate(register.announcement.date)+'.':'')+
      (register.earlierBusLaneDate?' The register dates bus-lane enforcement to '+printedDate(register.earlierBusLaneDate)+'.':'')
    : 'The MTA register has no camera launch date.';
  const adjusted=complete && c.method==='control' && r.netPct!==null ? 'Relative to '+displayRoute(c.control)+', the adjusted change was '+(r.netPct>0?'+':'')+r.netPct.toFixed(1)+'%.' : '';
  return {statement,launch,adjusted,caveat:comparisonCaveat};
}
export type RouteStory=ReturnType<typeof routeStory>;
