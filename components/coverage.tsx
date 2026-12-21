import {analyze,displayRoute,monthLabel,monthly,weighted} from '@/lib/analysis';
import {getRouteCoverage, type CoverageStatus} from '@/lib/coverage';
import {DEFAULT_CONFIG,type Snapshot} from '@/lib/types';
import styles from './coverage.module.css';

const headings: Record<CoverageStatus, string> = {
  available:'Ready to compare',
  'missing-observations':'Monthly speeds needed',
  'later-months':'Later months needed',
  unmatched:'Route names to reconcile',
  incomplete:'Incomplete monthly records'
};

function M14Branches({snapshot}:{snapshot:Snapshot}){
  const parent=analyze(snapshot,'M14+',DEFAULT_CONFIG);
  return <div><p>The camera register lists M14 SBS. The monthly speed source reports M14A SBS and M14D SBS separately. The M14 register date sets the calendars below. Exposure dates for each branch still need confirmation.</p>
    {['M14A+','M14D+'].map(id=>{
      const rows=monthly(snapshot,id,DEFAULT_CONFIG);
      const speed=(months:string[])=>{
        const selected=rows.filter(row=>months.includes(row.month));
        return months.length&&selected.length===months.length?weighted(selected)?.speed.toFixed(2):null;
      };
      const pre=speed(parent.preMonths), post=speed(parent.postMonths);
      return <p key={id}><strong>{displayRoute(id)}</strong> · {pre&&post?pre+' mph in '+monthLabel(parent.preMonths[0],true)+' – '+monthLabel(parent.preMonths.at(-1)!,true)+', '+post+' mph in '+monthLabel(parent.postMonths[0],true)+' – '+monthLabel(parent.postMonths.at(-1)!,true):'Branch speed observations unavailable in this snapshot.'}</p>;
    })}
    <p>A combined comparison would require documented coverage of both branches. The source manifest lists the separate mileage and time totals.</p></div>;
}

export function Coverage({snapshot}: {snapshot: Snapshot}) {
  const rows = getRouteCoverage(snapshot);
  const through = rows[0]?.throughMonth;
  const ready = rows.filter(row => row.status === 'available').length;
  const descriptions: Record<CoverageStatus, string> = {
    available:'These routes have observed weekday speeds in all six comparison months.',
    'missing-observations':'The launch dates and route names match. This snapshot omits the monthly speed records for these routes.',
    'later-months':`These comparisons need observations beyond ${through ? monthLabel(through) : 'the end of this snapshot'}. Include the route’s monthly records when those months become available.`,
    unmatched:'The camera record has no matching monthly speed route name. A source check is needed before combining any services.',
    incomplete:'These routes have speed observations, but at least one comparison window lacks enough usable weekday records.'
  };
  return <section id="coverage" aria-labelledby="coverage-heading" className={styles.coverage}>
    <h2 id="coverage-heading">Which camera routes can I compare?</h2>
    {rows.length ? <>
      <p><strong>{ready} of {rows.length} camera routes</strong> have enough data for the standard weekday comparison. It uses three months before launch and three months after the 60-day warning period.</p>
      {(Object.keys(headings) as CoverageStatus[]).map(status => {
        const group = rows.filter(row => row.status === status);
        if (!group.length) return null;
        return <details className={styles.group} key={status}>
          <summary><span>{headings[status]}</span><span className={styles.count}>{group.length} {group.length === 1 ? 'route' : 'routes'}</span></summary>
          <p>{descriptions[status]}</p>
          <ul aria-label={headings[status]} className={styles.routes}>{group.map(row =>
            <li key={row.route} data-coverage-route={row.route} data-status={row.status} data-required-through={row.requiredThrough}>{displayRoute(row.route)}{row.status==='later-months' && ' · needs data through '+monthLabel(row.requiredThrough,true)}</li>
          )}</ul>
          {status === 'unmatched' && group.some(row => row.route === 'M14+')
            && snapshot.route_crosswalk['M14A+'] && snapshot.route_crosswalk['M14D+']
            && <M14Branches snapshot={snapshot}/>}
        </details>;
      })}
      {ready !== rows.length && <p className={styles.next}><strong>Proposed data update.</strong> {snapshot.study_routes?'Refresh the monthly source as each closing month becomes available. A combined M14 finding also needs a documented branch match.':'Request monthly miles and hours for the missing routes, verify route names, and check both time windows before publishing another result.'}</p>}
    </> : <p>This snapshot contains no camera launch records under the ACE program.</p>}
  </section>;
}
