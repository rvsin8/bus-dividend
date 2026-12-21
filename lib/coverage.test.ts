import {describe, expect, it} from 'vitest';
import {snapshot as source} from '../tests/fixtures/v12/source';
import {getRouteCoverage} from './coverage';
import {COHORT, type Snapshot} from './types';

const snapshot: Snapshot = source;
describe('coverage of the default weekday comparison', () => {
  it('accounts for every camera route and discovers the full supported set from its measurements', () => {
    const rows = getRouteCoverage(snapshot);
    const events = snapshot.events.filter(event => event.program === 'ACE');
    expect(rows.map(row=>row.route).sort()).toEqual(events.map(event=>event.route).sort());
    expect(rows.filter(row=>row.status==='available').map(row=>row.route).sort()).toEqual([...COHORT].sort());
    expect(rows.some(row=>row.route==='M1')).toBe(false);
  });

  it('distinguishes absent observations, short follow-up and unresolved service branches', () => {
    const rows = getRouteCoverage(snapshot);
    const categories = new Map(rows.map(row=>[row.route,row.status]));
    expect(categories.get('B25')).toBe('missing-observations');
    expect(categories.get('B1')).toBe('later-months');
    expect(categories.get('M14+')).toBe('unmatched');
    expect(rows.every(row=>row.throughMonth==='2026-09')).toBe(true);
  });

  it('can recognize a newly supported camera route without adding a name to a hardcoded list', () => {
    const original = snapshot.events.find(event=>event.program==='ACE' && event.route==='M15+')!;
    const extended: Snapshot = {...snapshot,
      speed_rows:snapshot.speed_rows.concat(snapshot.speed_rows.filter(row=>row.route_id==='M15+').map(row=>({...row,route_id:'TESTSBS'}))),
      events:[...snapshot.events,{...original,route:'TEST+'}]
    };
    expect(getRouteCoverage(extended).find(row=>row.route==='TEST+')?.status).toBe('available');
  });

  it('withholds a formerly eligible result when one required weekday month goes missing', () => {
    const altered = {...snapshot, speed_rows:snapshot.speed_rows.filter(row=>
      !(row.route_id==='M15+' && row.day_type==='1' && row.month.startsWith('2024-04'))
    )};
    expect(getRouteCoverage(altered).find(row=>row.route==='M15+')?.status).toBe('incomplete');
  });

  it('handles a source with no ACE launches', () => {
    expect(getRouteCoverage({...snapshot, events:snapshot.events.filter(row=>row.program==='ABLE')})).toEqual([]);
  });
});
