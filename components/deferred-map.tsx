'use client';
import {memo,useEffect,useRef,useState} from 'react';
import {RouteMap} from './charts';
const MemoMap=memo(RouteMap);
export function DeferredMap({onNeedGeo,...props}:React.ComponentProps<typeof RouteMap>&{onNeedGeo?:()=>void}){
 const anchor=useRef<HTMLDivElement>(null),[ready,setReady]=useState(()=>typeof IntersectionObserver==='undefined');
 useEffect(()=>{if(ready||!anchor.current||typeof IntersectionObserver==='undefined')return;const observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){setReady(true);observer.disconnect();}},{rootMargin:'250px'});observer.observe(anchor.current);return()=>observer.disconnect();},[ready]);
 useEffect(()=>{if(ready)onNeedGeo?.();},[ready,onNeedGeo]);
 return <div ref={anchor} className="deferred-map">{ready?<MemoMap {...props}/>:<div className="map-placeholder"><p>Street context</p><p>Official timepoint links load when this section comes into view.</p></div>}</div>;
}
