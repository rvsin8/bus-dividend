import {analyze, normalizeRoute} from './analysis';
import {DEFAULT_CONFIG, type Snapshot, type SpeedRow} from './types';

export type CoverageStatus = 'available' | 'missing-observations' | 'later-months' | 'unmatched' | 'incomplete';

export interface RouteCoverage {
  route: string;
  status: CoverageStatus;
  throughMonth: string | null;
  requiredThrough: string;
}

const routeOrder = new Intl.Collator('en', {numeric:true});

/** Classify the default weekday comparison against observations in this specific snapshot. */
export function getRouteCoverage(snapshot: Snapshot): RouteCoverage[] {
  const speeds = new Map<string, SpeedRow[]>();
  let throughMonth: string | null = null;
  for (const row of snapshot.speed_rows) {
    const key = normalizeRoute(row.route_id);
    const existing = speeds.get(key);
    if (existing) existing.push(row);
    else speeds.set(key, [row]);
    const month = row.month.slice(0, 7);
    if (throughMonth === null || month > throughMonth) throughMonth = month;
  }

  return snapshot.events.filter(event => event.program === 'ACE').map(event => {
    const route = normalizeRoute(event.route);
    const observations = speeds.get(route) ?? [];
    // The default coverage calculation needs this launch and this route’s observations.
    // ABLE history is used for interpretation elsewhere and does not change window eligibility.
    const result = analyze(snapshot,route,DEFAULT_CONFIG);
    const requiredThrough = result.postMonths[result.postMonths.length - 1];
    let status: CoverageStatus = 'available';
    if (!result.valid) {
      const catalogId = snapshot.route_crosswalk[route];
      if (!observations.length && (!catalogId || normalizeRoute(catalogId) !== route)) status = 'unmatched';
      else if (throughMonth && requiredThrough > throughMonth) status = 'later-months';
      else status = observations.length ? 'incomplete' : 'missing-observations';
    }
    return {route, status, requiredThrough, throughMonth};
  }).sort((a,b) => routeOrder.compare(a.route,b.route));
}
