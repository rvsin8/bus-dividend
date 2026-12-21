import {describe,it,expect} from 'vitest';
import {snapshot} from '../tests/fixtures/v12/source';
import {analyze} from './analysis';
import {routeStory} from './route-story';
import {citationContent} from './citation-image';
import {DEFAULT_CONFIG} from './types';
describe('published route finding',()=>{
 it('names the raw windows, correct camera programme and noncausal interpretation',()=>{
  const result=analyze(snapshot,'M15+',DEFAULT_CONFIG);
  const finding=routeStory(result,DEFAULT_CONFIG);
  expect(finding.statement).toBe('M15 SBS weekday buses averaged 7.63 mph in Mar–May 2024 and 7.43 mph in Sep–Nov 2024 (down 2.5%).');
  expect(finding.launch).toContain('Expanded camera enforcement started June 20, 2024');
  expect(finding.caveat).toContain('doesn’t show that cameras caused');
 });
 it('keeps the image portable, dated, and separate from the adjusted result',()=>{
  const config={...DEFAULT_CONFIG,method:'control' as const};const r=analyze(snapshot,'M15+',config);
  const card=citationContent(r,config,snapshot);expect(card.comparison).toContain('M1');
  expect(card.details.join(' ')).toContain('own speed changed');expect(card.freshness).toContain('Sep 2026');expect(card.source).toContain('cudb-vcni');
  expect(routeStory(r,config).statement).toContain('down 2.5%');
 });
 it('withholds missing findings on the page and in the PNG',()=>{
  const r=analyze(snapshot,'M15+',DEFAULT_CONFIG);const partial={...r,post:null,pct:null,valid:false,status:'Incomplete panel · 3/3 before, 0/3 after'};
  expect(routeStory(partial,DEFAULT_CONFIG).statement).toContain('no publishable');expect(citationContent(partial,DEFAULT_CONFIG,snapshot).after.value).toBe('Unavailable');
 });
});
