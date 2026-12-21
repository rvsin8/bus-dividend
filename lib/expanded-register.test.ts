import {expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {analyze,cohortResults,validateSnapshot} from './analysis';
import {getRouteCoverage} from './coverage';
import {readSettings,settingsURL,sharedSource} from './share';
import {citationID} from './citation-reference';
import {DEFAULT_CONFIG,studyRoutes} from './types';
import {snapshot as oldEdition} from '../tests/fixtures/v12/source';

const snapshot=validateSnapshot(JSON.parse(readFileSync('public/data/snapshot.json','utf8')));
const source=readFileSync('public/data/snapshot.sha256','utf8').trim();
it('retains archived ten-route reports and uses every launch in a full-register edition',()=>{
  expect(cohortResults(oldEdition,DEFAULT_CONFIG)).toHaveLength(10);
  expect(studyRoutes(snapshot).length).toBe(snapshot.events.filter(e=>e.program==='ACE').length);
  expect(()=>validateSnapshot({...snapshot,study_routes:['M15+']})).toThrow(/register/);
});
it('resolves canonical and printed citations for the expanded register and binds their snapshot',()=>{
  for(const r of studyRoutes(snapshot)){
    for(const q of [new URL(settingsURL('https://example.org/',DEFAULT_CONFIG,r,source)).search,'?c='+citationID(r,DEFAULT_CONFIG,source)]){
      expect(readSettings(q)).toEqual({route:r,config:DEFAULT_CONFIG});
      expect(source.startsWith(sharedSource(q)!)).toBe(true);
    }
  }
});
it('retains exact published figures, reasons and source identity in the build ledger',()=>{
  const book=JSON.parse(gunzipSync(readFileSync('public/data/published-comparisons.json.gz')).toString());
  expect(book.sourceSHA256).toBe(source);
  expect(Object.keys(book.comparisons)).toHaveLength(216);
  for(const [i,r] of studyRoutes(snapshot).entries()){
    const a=analyze(snapshot,r,DEFAULT_CONFIG);
    expect(book.comparisons['1/All/3/60/before_after'][i].slice(0,6)).toEqual([a.valid,a.status,a.pre?.speed??null,a.post?.speed??null,a.pct,a.netPct]);
  }
});
it('withholds combined M14 and incomplete after windows and identifies the exact closing month',()=>{
  const rows=getRouteCoverage(snapshot);
  expect(rows.find(r=>r.route==='M14+')?.status).toBe('unmatched');
  for(const row of rows.filter(r=>r.status==='later-months')){
    const result=analyze(snapshot,row.route,DEFAULT_CONFIG);
    expect(result.post).toBeNull();expect(result.pct).toBeNull();
    expect(row.requiredThrough).toBe(result.postMonths.at(-1));
  }
});
