'use client';
import {useState} from 'react';
import {ArrowRight,ChevronDown} from 'lucide-react';
import {displayRoute,monthLabel,value,METHOD_NAMES} from '@/lib/analysis';
import type {Config,Result} from '@/lib/types';
const speed=(n:number|undefined)=>n===undefined?'—':n.toFixed(2);
const percent=(n:number|null)=>n===null?'Unavailable':`${n>0?'+':''}${n.toFixed(1)}%`;
const span=(months:string[])=>months.length?`${monthLabel(months[0],true)} – ${monthLabel(months.at(-1)!,true)}`:'No complete window';

export function WindowComparison({result:r,config}:{result:Result;config:Config}){
 const v=value(r,config);
 return <section className="window-comparison" aria-label="Selected route comparison">
  <div className="comparison-values"><div className="window-value before"><span>Before</span><strong><span className="measured-number" data-value={r.pre?.speed}>{speed(r.pre?.speed)}</span><small>mph</small></strong><p>{span(r.preMonths)}</p></div><ArrowRight className="window-arrow" size={22} aria-hidden="true"/><div className="window-value after"><span>After</span><strong><span className="measured-number" data-value={r.post?.speed}>{speed(r.post?.speed)}</span><small>mph</small></strong><p>{span(r.postMonths)}</p></div><div className={`window-change ${v===null?'unavailable':v<0?'negative':''}`}><span>{config.method==='control'?'Net change':'Observed change'}</span><strong data-value={v??undefined}>{percent(v)}</strong><p>{r.valid?'Descriptive comparison':'Check coverage'}</p></div></div>
  <p className="finding-sentence">{v===null?'This comparison needs a complete eligible panel.':v<0?'Slower across these windows.':v>0?'Faster across these windows.':'No observed speed change.'} <span>{config.method==='control'?`${METHOD_NAMES.control}; raw speeds shown above.`:'The change does not isolate the camera effect.'}</span></p>
 </section>;
}
export function RouteIndex({rows,selected,config,compact,onRoute}:{rows:Result[];selected:string;config:Config;compact:boolean;onRoute:(route:string)=>void}){
 const [expanded,setExpanded]=useState(false);
 const [showAll,setShowAll]=useState(false);
 const sorted=[...rows].sort((a,b)=>(value(b,config)??-Infinity)-(value(a,config)??-Infinity));
 const shown=showAll?sorted:sorted.filter((row,i)=>i<10||row.route===selected);
 const magnitude=Math.max(...rows.map(r=>Math.abs(value(r,config)??0)),1);
 return <aside className="route-index" aria-label="Study route index">{compact?<button className="route-index-heading" aria-expanded={expanded} onClick={()=>setExpanded(e=>!e)}><span>Study routes <small>{rows.length}</small></span><ChevronDown size={18}/></button>:<h2 className="route-index-heading"><span>Study routes <small>{rows.length}</small></span></h2>}{(!compact||expanded)&&<><p className="index-caption">{config.method==='control'?'Net descriptive change':'Observed change'}<br/>Selected comparison windows</p><div className="index-register">{shown.map(r=>{const v=value(r,config);return <button key={r.route} aria-pressed={selected===r.route} onClick={()=>{onRoute(r.route);setExpanded(false);}}><span className="index-route">{displayRoute(r.route)}</span><span className={v!==null&&v<0?'negative':''}>{percent(v)}</span><i aria-hidden="true" style={{transform:`scaleX(${Math.abs(v??0)/magnitude})`,background:v!==null&&v<0?'var(--pink)':'var(--lime)'}}/></button>;})}</div>{rows.length>10&&<button className="text-button" aria-expanded={showAll} onClick={()=>setShowAll(v=>!v)}>{showAll?'Show fewer routes':'Show all '+rows.length+' routes'}</button>}<p className="index-foot">{rows.length} routes in this snapshot.<br/>Not a causal ranking.</p></>}</aside>;
}
