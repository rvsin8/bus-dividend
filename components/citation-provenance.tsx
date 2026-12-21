'use client';

import {useEffect,useMemo,useState} from 'react';
import {displayRoute} from '@/lib/analysis';
import {citationContent} from '@/lib/citation-image';
import {windowName} from '@/lib/route-story';
import type {Config,Result,Snapshot} from '@/lib/types';
import styles from './citation-provenance.module.css';

type Props={result:Result;config:Config;snapshot:Snapshot;sourceHash:string};
type Manifest=ReturnType<typeof citationContent>['manifest'];
type WindowEvidence=Manifest['before'];
type Archive={snapshotSHA256:string;branchContext?:{route:string;referenceRoute:string}[];
  pulls:{label:string;sha256:string;file:string}[]};

function EvidenceWindow({label,observation,snapshot}:{label:string;observation:WindowEvidence;snapshot:Snapshot}){
  return <section className={styles.window}>
    <h4>{label} · {observation.months.length ? windowName(observation.months) : 'Dates unavailable'}</h4>
    {observation.speed===null ? <p>No complete figure. {observation.observedMonths.length} of {observation.months.length} required months observed.</p>
      : <p>{observation.miles} miles ÷ {observation.hours} operating hours = <strong>{observation.speed} mph</strong>.</p>}
    {observation.sourceRowIndices.length>0 && <details className={styles.rows}>
      <summary>Source observations ({observation.sourceRowIndices.length})</summary>
      <ol className={styles.observations}>{observation.sourceRowIndices.map(i=>{
        const row=snapshot.speed_rows[i];
        return <li key={i}><strong>{row.route_id} · {row.month.slice(0,7)} · {row.period}</strong>
          <span>{row.trip_type} · day_type {row.day_type} · speed_rows[{i}]</span>
          <span>{row.total_mileage} miles / {row.total_operating_time} operating hours</span></li>;
      })}</ol>
    </details>}
  </section>;
}

function SourceArchive({sourceHash,route,snapshot}:{sourceHash:string;route:string;snapshot:Snapshot}){
  const [archive,setArchive]=useState<Archive|null>(null);
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    if(!snapshot.study_routes || !sourceHash) return;
    const controller=new AbortController();
    fetch('/data/source-manifest.json',{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw new Error('Source archive unavailable');
      const value=await response.json() as Archive;
      if(!value || !/^[a-f0-9]{64}$/.test(value.snapshotSHA256) || !Array.isArray(value.pulls)
        || !['monthly-speeds','camera-register'].every(label=>value.pulls.some(p=>p?.label===label && /^[a-f0-9]{64}$/.test(p.sha256)))
        || (value.branchContext!==undefined && (!Array.isArray(value.branchContext)
          || value.branchContext.some(b=>!b || typeof b.route!=='string' || typeof b.referenceRoute!=='string'))))
        throw new Error('Invalid archive');
      if(!controller.signal.aborted)setArchive(value);
    }).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[attempt,sourceHash,snapshot.study_routes]);
  if(!snapshot.study_routes)return <p>Use the bundled observations to reproduce this saved result. This snapshot’s format does not specify an edition of the raw archive.</p>;
  if(!sourceHash)return <p>The snapshot checksum is unavailable. The observations above remain available for inspection.</p>;
  if(failed)return <p>The archive index could not be opened. The observations above come from the loaded snapshot. <button className="text-button" onClick={()=>{setFailed(false);setAttempt(i=>i+1);}}>Retry archive index</button></p>;
  if(!archive)return <p role="status">Checking the archive for this snapshot…</p>;
  if(archive.snapshotSHA256!==sourceHash)return <p>The current archive belongs to a different snapshot. Use the bundled observations above to reproduce this saved result.</p>;
  const branches=archive.branchContext?.filter(b=>b.referenceRoute===route)??[];
  return <>
    {branches.length>0 && <p>The camera register lists {displayRoute(route)}. The monthly catalog lists {branches.map(b=>displayRoute(b.route)).join(' and ')} separately. The register does not establish each branch’s date, so the combined speed is withheld.</p>}
    <p><a href="/data/source-manifest.json">Source files, original queries and checksums</a></p>
    <ul className={styles.downloads}>{archive.pulls.filter(p=>p && ['monthly-speeds','camera-register'].includes(p.label)).map(p=>
      <li key={p.label}><a href={p.label==='monthly-speeds'?'/data/raw/monthly-speeds.json.gz':'/data/raw/camera-register.json.gz'}>{p.label==='monthly-speeds'?'Original monthly speed response':'Original camera register response'} (gzip)</a><span>SHA-256 · {p.sha256}</span></li>)}</ul>
  </>;
}

function Trace({result,config,snapshot,sourceHash}:Props){
  const m=useMemo(()=>citationContent(result,config,snapshot,{origin:window.location.origin,sourceHash}).manifest,[result,config,snapshot,sourceHash]);
  return <div className={styles.trace}>
    <p>{displayRoute(result.route)} · {config.day==='1'?'Weekday':'Weekend'} (day_type {config.day}) · {config.period==='All'?'Peak and Off-Peak':config.period} · all trip types. The monthly feed does not separate morning and evening peaks.</p>
    <p>Each period uses summed mileage divided by summed operating time. Percent change is 100 × (after mph − before mph) ÷ before mph. Displayed speeds are rounded after calculation.</p>
    <EvidenceWindow label="Before" observation={m.before} snapshot={snapshot}/>
    <EvidenceWindow label="After" observation={m.after} snapshot={snapshot}/>
    {m.rawChangePct!==null && <p><strong>Observed change</strong> · {m.rawChangePct}%.</p>}
    {m.control && <section><h4>Comparison route · {displayRoute(m.control.route)}</h4>
      <EvidenceWindow label="Before" observation={m.control.before} snapshot={snapshot}/>
      <EvidenceWindow label="After" observation={m.control.after} snapshot={snapshot}/>
      <p>Relative change uses the difference between the two routes’ speed changes, divided by the selected route’s before speed.
      {m.adjustedChangePct!==null && ' Adjusted change: '+m.adjustedChangePct+'%.'}</p></section>}
    <details className={styles.rows}><summary>Same months a year earlier</summary>
      <p>Seasonal context for the selected route. Both windows move back twelve months.</p>
      <EvidenceWindow label="Before" observation={m.sameMonthsLastYear.before} snapshot={snapshot}/>
      <EvidenceWindow label="After" observation={m.sameMonthsLastYear.after} snapshot={snapshot}/>
    </details>
    <section><h4>Camera register</h4>
      <p>The comparison uses the ACE register’s implementation_date. The selected warning allowance is {config.warningDays} days. The first full month after that allowance begins the after window.</p>
      {m.event.announcement && <p>The register dates this expansion to {m.event.date}. The <a href={m.event.announcement.url}>NYC DOT announcement index</a> records {m.event.announcement.date}. An <a href={m.event.announcement.scopeURL}>MTA-attributed account of the expansion</a> describes the additional bus-stop and double-parking violations. Sources accessed {m.event.announcement.accessed}.</p>}
      {m.event.sourceRowIndices.map(i=>{const e=snapshot.events[i];return <p key={i}>{e.route} · {e.program} · {e.implementation_date.slice(0,10)} · events[{i}]</p>;})}
    </section>
    <section><h4>Source edition</h4>
      <p>Retrieved {m.retrievedAt}. Snapshot SHA-256 · <span>{sourceHash}</span>. Row numbers start at zero.</p>
      <ul className={styles.downloads}>{m.source.map(s=><li key={s.id}><a href={s.query}>{s.id} · {s.id==='cudb-vcni'?'Monthly speed query':'Camera register query'}</a></li>)}</ul>
      <SourceArchive key={sourceHash} sourceHash={sourceHash} route={result.route} snapshot={snapshot}/>
    </section>
  </div>;
}

export function CitationProvenance(props:Props){
  const [open,setOpen]=useState(false);
  return <details className={styles.provenance} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>How this result was calculated</summary>
    {open && <Trace {...props}/>}
  </details>;
}
