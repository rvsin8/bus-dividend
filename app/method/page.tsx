import type {Metadata} from 'next';
import Link from 'next/link';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {Coverage} from '@/components/coverage';
import {validateSnapshot,monthLabel} from '@/lib/analysis';
export const metadata:Metadata={title:'About and method · Bus Dividend'};
export default async function Method(){
  const data=validateSnapshot(JSON.parse(await readFile(path.join(process.cwd(),'public/data/snapshot.json'),'utf8')));
  const through=data.speed_rows.reduce((a,b)=>b.month>a?b.month:a,'').slice(0,7);
  return <div className="method-sheet"><header className="site-header"><Link prefetch={false} href="/" className="wordmark">Bus Dividend</Link><Link prefetch={false} className="method-link" href="/">Compare a route</Link></header>
    <main><h1>About and method</h1><p className="method-deck">What changed on a bus route around the start of camera enforcement?</p>
    <nav aria-label="On this page"><a href="#calculation">The calculation</a><a href="#coverage">Route coverage</a><a href="#cite">Citing a result</a></nav>
    <section id="calculation"><h2>How we calculate speed</h2><p>We add up the operating miles and hours reported by the MTA for the selected route, days and service periods. Miles divided by hours gives the speed for each window. A bus route with more service contributes more miles and hours.</p>
    <p>The default uses three full months before the recorded launch of Automated Camera Enforcement (ACE). It skips the launch month and the first 60 days, then starts the after window with the next full month. Each required month must have usable observations.</p>
    <h2>What the dates can tell you</h2><p>Traffic, service changes, seasons, bus lanes and signal timing can all affect speed. These comparisons cannot tell how much came from cameras. Some routes already had bus-lane cameras before ACE expanded enforcement. The launch date can differ from the first fine.</p><p>The year-matched option compares the same calendar months a year apart. The comparison-route option subtracts another route’s change in mph before dividing by the selected route’s starting speed. Cost scenarios use the reader’s assumptions. Verified enforcement costs are unavailable.</p></section>
    <section><h2>Which camera date do we use?</h2><p>The camera register’s <code>implementation_date</code> determines the comparison windows. For the June 2024 group, the register gives June 20. NYC DOT lists the MTA announcement on June 17. These dates fall in the same comparison windows. Earlier bus-lane enforcement dates come from the register’s ABLE entries.</p><p><a href="https://www.nyc.gov/html/dot/html/pr2024/prindex-2024.shtml">NYC DOT’s 2024 press archive</a> · <a href="https://www.mta.info/press-release/mta-announces-bus-lane-camera-enforcement-expanded-include-new-violations">MTA expansion announcement</a> · checked November 10, 2026.</p></section>
    <Coverage snapshot={data}/>
    <section id="cite"><h2>How to cite a result</h2><p>Include the route, day type, both windows and both speeds. Name MTA Open Data as the source and keep the caveat with the number. Download the citation image to preserve the result and data date. A copied link reopens the settings using the bundled snapshot available at the time it is opened.</p>
    <p>Only people who have access to this private site can open its links. If you imported your own snapshot, include the exported source or the complete report so someone else can reproduce it.</p>
    <h2>Sources</h2><p>The bundled monthly observations run through {monthLabel(through)}. We retrieved this snapshot on {new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(data.retrieved_at))}.</p>
    <ul>{data.sources.map(source=><li key={source.id}><a href={source.url}>{source.title}</a></li>)}</ul>{data.study_routes&&<p><a href="/data/source-manifest.json">Download the source register, queries and checksums</a>. <a href="/data/published-comparisons.json.gz">Download every published comparison with its miles and hours (gzip JSON)</a>.</p>}</section>
    <section><h2>Your saved work</h2><p>Saved comparisons, notes and cost assumptions stay in this browser. Copying a comparison link shares its route and settings. Export a full report to keep a backup or move your work to another browser. Clearing site data can remove saved work.</p></section>
    <Link prefetch={false} className="method-link" href="/">Return to the route comparison</Link></main></div>;
}
