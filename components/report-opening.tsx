import {ChevronLeft,ChevronRight} from 'lucide-react';
import {COHORT} from '@/lib/types';
import {displayRoute} from '@/lib/analysis';
import type {RouteStory} from '@/lib/route-story';

type Props={routes?:string[];route:string; story?:RouteStory; pending?:boolean; onPick?:(route:string)=>void; onStep?:(step:number)=>void};
export function ReportOpening({route,routes=COHORT,story,pending,onPick,onStep}:Props) {
  return <section className={'report-opening'+(pending?' pending-opening':'')} aria-label="Route finding">
    <div className="route-finder"><label htmlFor="lead-route">Find your route</label>
      <div className="route-controls">
        <select id="lead-route" aria-label={pending?'Loading route choices':'Select study route'} disabled={pending}
          value={route} onChange={e=>onPick?.(e.target.value)}>
          {routes.map(id=><option key={id} value={id}>{displayRoute(id)}</option>)}
        </select>
        <button className="icon-button" aria-label="Previous study route" disabled={pending} onClick={()=>onStep?.(-1)}><ChevronLeft/></button>
        <button className="icon-button" aria-label="Next study route" disabled={pending} onClick={()=>onStep?.(1)}><ChevronRight/></button>
      </div>
    </div>
    {story&&<div className="report-story"><p className="lede">{story.statement}</p>
      <p className="interpretation">{story.launch} {story.adjusted&&story.adjusted+' '}{story.caveat}</p>
    </div>}
  </section>;
}
