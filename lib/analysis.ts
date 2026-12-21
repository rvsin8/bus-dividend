import {type SpeedRow,type Snapshot,type Config,type Monthly,type Result,COHORT,CONTROLS,SOURCE_IDS,studyRoutes,isRouteId} from './types';
export const normalizeRoute=(r:string)=>r.toUpperCase().replaceAll('SBS','+').replaceAll(' ','');
export const displayRoute=(r:string)=>r.replace('BX','Bx').replace('+',' SBS');
export function monthIndex(s:string){const [y,m]=s.slice(0,7).split('-').map(Number);return y*12+m-1;}
export function monthKey(index:number){return `${Math.floor(index/12)}-${String(index%12+1).padStart(2,'0')}`;}
const monthFormats = {
 short: new Intl.DateTimeFormat('en-US', {month:'short', year:'numeric', timeZone:'UTC'}),
 long: new Intl.DateTimeFormat('en-US', {month:'long', year:'numeric', timeZone:'UTC'})
};
export function monthLabel(s:string,short=false){
 return monthFormats[short ? 'short' : 'long'].format(new Date(`${s.slice(0,7)}-01T12:00:00Z`));
}
export function weighted(rows:Monthly[],month='combined'):Monthly|null{if(!rows.length)return null;const miles=rows.reduce((a,r)=>a+r.miles,0),hours=rows.reduce((a,r)=>a+r.hours,0);return hours>0?{month,speed:miles/hours,miles,hours,rows:rows.reduce((a,r)=>a+r.rows,0)}:null;}
// Each validated source array has its own index. Old snapshots can be collected on replacement.
const routeRows = new WeakMap<SpeedRow[],Map<string,SpeedRow[]>>();
export function observationsFor(data:Snapshot, route:string):SpeedRow[] {
 let index=routeRows.get(data.speed_rows);
 if(!index){
  index=new Map();
  for(const row of data.speed_rows){
   const key=normalizeRoute(row.route_id);
   const bucket=index.get(key);
   if(bucket) bucket.push(row); else index.set(key,[row]);
  }
  routeRows.set(data.speed_rows,index);
 }
 return index.get(route)??[];
}
const monthlySources=new WeakMap<SpeedRow[], Map<string,Monthly[]>>();
export function monthly(data:Snapshot,route:string,c:Config):Monthly[]{
 let cache=monthlySources.get(data.speed_rows);
 if(!cache){cache=new Map();monthlySources.set(data.speed_rows,cache);}
 const filterKey=[route,c.day,c.period].join('/');
 const saved=cache.get(filterKey);
 if(saved)return saved;
 const groups=new Map<string,Monthly[]>();
 for(const r of observationsFor(data,route)){if(r.day_type!==c.day||(c.period!=='All'&&r.period!==c.period))continue;const key=r.month.slice(0,7),hours=+r.total_operating_time,miles=+r.total_mileage;if(!Number.isFinite(hours)||hours<=0||!Number.isFinite(miles)||miles<0)continue;const a=groups.get(key)??[];a.push({month:key,miles,hours,speed:miles/hours,rows:1});groups.set(key,a);}
 const result=[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([key,rows])=>weighted(rows,key)!);
 cache.set(filterKey,result);return result;
}
export function analyze(data:Snapshot,route:string,c:Config):Result{
 const event=data.events.find(e=>normalizeRoute(e.route)===route&&e.program==='ACE')??null;
 const priorAble=data.events.some(e=>normalizeRoute(e.route)===route&&e.program==='ABLE'&&(!event||e.implementation_date<event.implementation_date));
 const series=monthly(data,route,c),borough=observationsFor(data,route)[0]?.borough??'Unknown';
 const base:Result={route,borough,event,priorAble,preMonths:[],postMonths:[],pre:null,post:null,delta:null,pct:null,netDelta:null,netPct:null,controlPre:null,controlPost:null,status:'No ACE launch date',valid:false,coverage:0,series};
 if(!event)return base;
 const launch=monthIndex(event.implementation_date),date=new Date(event.implementation_date.slice(0,10)+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+c.warningDays);const postStart=date.getUTCFullYear()*12+date.getUTCMonth()+1;
 const postMonths=Array.from({length:c.window},(_,i)=>monthKey(postStart+i));
 const preMonths=c.method==='year_matched'?postMonths.map(s=>monthKey(monthIndex(s)-12)):Array.from({length:c.window},(_,i)=>monthKey(launch-c.window+i));
 const before=series.filter(r=>preMonths.includes(r.month)),after=series.filter(r=>postMonths.includes(r.month));
 const pre=before.length===c.window?weighted(before):null,post=after.length===c.window?weighted(after):null,coverage=(before.length+after.length)/(2*c.window);
 Object.assign(base,{preMonths,postMonths,pre,post,coverage});
 if(preMonths.some(m=>monthIndex(m)>=launch)){base.pre=null;base.status='Year-matched baseline overlaps launch';return base;}
 if(before.length!==c.window||after.length!==c.window||!pre||!post||pre.speed<=0){base.status=`Incomplete panel · ${before.length}/${c.window} before, ${after.length}/${c.window} after`;return base;}
 base.delta=post.speed-pre.speed;base.pct=100*base.delta/pre.speed;base.valid=true;base.status='Complete monthly panel';
 if(c.method==='control'){
  if(c.control===route||data.events.some(e=>normalizeRoute(e.route)===c.control&&monthIndex(e.implementation_date)<=monthIndex(postMonths.at(-1)!))){base.valid=false;base.status='Comparison route has enforcement exposure';return base;}
  const control=monthly(data,c.control,c),cp=control.filter(r=>preMonths.includes(r.month)),ca=control.filter(r=>postMonths.includes(r.month)),p=weighted(cp),a=weighted(ca);
  if(cp.length!==c.window||ca.length!==c.window||!p||!a){base.valid=false;base.status='Comparison-route panel is incomplete';return base;}
  base.controlPre=p.speed;base.controlPost=a.speed;base.netDelta=base.delta-(a.speed-p.speed);base.netPct=base.netDelta/pre.speed*100;
 }
 return base;
}
export function cohortResults(data:Snapshot,c:Config){return studyRoutes(data).map(route=>analyze(data,route,c));}
export function value(r:Result,c:Config){return r.valid?(c.method==='control'?r.netPct:r.pct):null;}
export function median(v:number[]){if(!v.length)return null;const a=[...v].sort((a,b)=>a-b),i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;}
export function scenario(r:Result,cost:number){if(!r.valid||!r.pre||!r.post||!Number.isFinite(cost)||cost<=0||!r.postMonths.length||r.pre.speed<=0||r.post.speed<=0)return null;const annualMiles=r.post.miles*12/r.postMonths.length,hours=annualMiles*(1/r.pre.speed-1/r.post.speed);return {annualMiles,hours,hoursPer1000:hours/cost*1000,cost,assumption:'Annual miles = observed post-window miles × 12 / observed months. Holds mileage and speed constant. Raw speed change, not a causal estimate.'};}
// Socrata encodes measures as decimal strings. Blank/null is missing, even
// though Number() would coerce it to an apparently observed zero.
function observedNumber(value:unknown):boolean {
 return (typeof value === 'number' || (typeof value === 'string' && value.trim().length > 0))
   && Number.isFinite(Number(value));
}
export function validateSnapshot(input:unknown):Snapshot{
 if(!input||typeof input!=='object')throw new Error('Provide a Bus Dividend snapshot JSON object.');
 const d=input as Snapshot;if(d.schema!=='bus-dividend.snapshot/1.0'||!Array.isArray(d.speed_rows)||!d.speed_rows.length||d.speed_rows.length>50000||!Array.isArray(d.events)||d.events.length>1000||!Array.isArray(d.sources)||d.sources.length!==3||!Array.isArray(d.segments)||d.segments.length>20000||!d.segment_slice||!d.validation||!d.route_crosswalk)throw new Error('The snapshot schema or row limits are invalid.');
 for(const r of [...COHORT,...CONTROLS]){const mapped=d.route_crosswalk[r];if(typeof mapped!=='string'||mapped.length>30||!/^[A-Za-z0-9+]+$/.test(mapped)||normalizeRoute(mapped)!==r)throw new Error('The route crosswalk is invalid.');}
 if(typeof d.retrieved_at!=='string'||!Number.isFinite(Date.parse(d.retrieved_at)))throw new Error('A valid retrieval timestamp is required.');
 if(!Number.isInteger(d.segment_slice.year)||d.segment_slice.year<2025||d.segment_slice.year>2100||!Number.isInteger(d.segment_slice.month)||d.segment_slice.month<1||d.segment_slice.month>12||typeof d.segment_slice.day!=='string'||!['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].includes(d.segment_slice.day)||!Number.isInteger(d.segment_slice.hour)||d.segment_slice.hour<0||d.segment_slice.hour>23)throw new Error('The segment time slice is invalid.');
 if(!Number.isInteger(d.validation.duplicate_keys)||d.validation.duplicate_keys!==0||!Number.isInteger(d.validation.mileage_hour_ratio_verified)||d.validation.mileage_hour_ratio_verified!==d.speed_rows.length)throw new Error('Snapshot validation counts do not match the included rows.');
 if(!Array.isArray(d.notes)||d.notes.length>100||d.notes.some(note=>typeof note!=='string'||note.length>4000)||typeof d.geography_source!=='string'||d.geography_source.length>2000)throw new Error('Snapshot notes or geography metadata are invalid.');
 const keys=new Set<string>();for(const r of d.speed_rows){if(typeof r.route_id!=='string'||r.route_id.length>30||typeof r.month!=='string'||!Number.isFinite(Date.parse(r.month))||!/^\d{4}-(0[1-9]|1[0-2])-01T/.test(r.month)||!['1','2'].includes(r.day_type)||!['Peak','Off-Peak'].includes(r.period)||typeof r.borough!=='string'||typeof r.trip_type!=='string')throw new Error('A monthly speed row has invalid dimensions.');const t=Number(r.total_operating_time),m=Number(r.total_mileage),s=Number(r.average_speed);if(![r.total_operating_time,r.total_mileage,r.average_speed].every(observedNumber)||t<=0||m<0||s<=0||Math.abs(m/t-s)>1e-5)throw new Error('Mileage / hours must match reported speed.');const key=[r.month,r.route_id,r.day_type,r.period,r.trip_type].join('|');if(keys.has(key))throw new Error('Duplicate monthly strata would double-count the results.');keys.add(key);}
 const eventKeys=new Set<string>();for(const e of d.events){if(typeof e.route!=='string'||e.route.length>30||!['ACE','ABLE'].includes(e.program)||typeof e.implementation_date!=='string'||!Number.isFinite(Date.parse(e.implementation_date)))throw new Error('An intervention record is invalid.');const key=normalizeRoute(e.route)+'/'+e.program;if(eventKeys.has(key))throw new Error('Duplicate intervention records require reconciliation.');eventKeys.add(key);}
 if(d.study_routes!==undefined){
  if(!Array.isArray(d.study_routes)||!d.study_routes.length||d.study_routes.length>1000
    ||new Set(d.study_routes).size!==d.study_routes.length
    ||d.study_routes.some(route=>!isRouteId(route)||!eventKeys.has(route+'/ACE'))
    ||d.events.some(e=>e.program==='ACE'&&!d.study_routes!.includes(normalizeRoute(e.route))))throw new Error('The study route register does not match the camera source.');
 }
 for(const s of d.sources){if(!SOURCE_IDS.includes(s.id)||s.url!==`https://data.ny.gov/d/${s.id}`||typeof s.query_url!=='string'||!s.query_url.startsWith(`https://data.ny.gov/resource/${s.id}.json?`))throw new Error('Source URLs must identify the supported official MTA datasets.');if(typeof s.title!=='string'||s.title.length>500||!Number.isInteger(s.rows)||s.rows<0||!Number.isFinite(Date.parse(s.updated_at)))throw new Error('A source record has invalid metadata.');}
 if(new Set(d.sources.map(s=>s.id)).size!==3)throw new Error('All three official source records are required.');
 for(const s of d.segments){if(typeof s.route_id!=='string'||typeof s.timepoint_stop_name!=='string'||typeof s.next_timepoint_stop_name!=='string'||typeof s.direction!=='string'||[s.timepoint_stop_latitude,s.next_timepoint_stop_latitude].some(n=>!Number.isFinite(+n)||+n<40||+n>42)||[s.timepoint_stop_longitude,s.next_timepoint_stop_longitude].some(n=>!Number.isFinite(+n)||+n< -75||+n> -72)||[s.average_road_speed,s.average_travel_time,s.road_distance,s.bus_trip_count].some(n=>!observedNumber(n)||+n<0))throw new Error('A segment row has invalid coordinates or speed.');}
 return d;
}
export const METHOD_NAMES={before_after:'Before / after',year_matched:'Same months, year prior',control:'Comparison-route sensitivity'};
