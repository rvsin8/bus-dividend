import {describe,it,expect}from'vitest';

import {readFileSync}from'node:fs';
import {createHash}from'node:crypto';
import {unzipSync,strFromU8}from'fflate';
import {analyze,weighted,monthKey,monthIndex,validateSnapshot,median,scenario,cohortResults,monthly}from'./analysis';
import {makeCSV,makeHTML,reportZip,csvCell}from'./export';
import {DEFAULT_CONFIG,type Study}from'./types';
import {snapshot as data} from '../tests/fixtures/v12/source';
function study():Study{return {id:'test-audit',title:'Audit <script>alert(1)</script>',note:'<img src=x onerror=alert(1)>',createdAt:'2026-11-08T17:00:00Z',config:DEFAULT_CONFIG,route:'M15+',borough:'All boroughs',costs:{},checksum:'test',snapshot:data};}
describe('Data and numerical integrity',()=>{
 it('validates the complete official snapshot',()=>{expect(validateSnapshot(data).speed_rows.length).toBeGreaterThan(2000);expect(data.events).toHaveLength(99);expect(data.segments.length).toBeGreaterThan(100);});
 it('uses operating time to weight speed rather than averaging speeds',()=>{const r=weighted([{month:'a',miles:100,hours:10,speed:10,rows:1},{month:'b',miles:20,hours:10,speed:2,rows:1}]);expect(r?.speed).toBe(6);expect(r?.miles).toBe(120);expect(r?.hours).toBe(20);});
 it('round-trips month arithmetic across year boundaries',()=>{expect(monthKey(monthIndex('2024-01')-1)).toBe('2023-12');expect(monthKey(monthIndex('2024-12')+1)).toBe('2025-01');});
 it('rejects duplicate strata and source ratio corruption',()=>{const d=structuredClone(data);d.speed_rows.push(d.speed_rows[0]);d.validation.mileage_hour_ratio_verified=d.speed_rows.length;expect(()=>validateSnapshot(d)).toThrow('Duplicate');const d2=structuredClone(data);d2.speed_rows[0].average_speed='10000';expect(()=>validateSnapshot(d2)).toThrow('Mileage');});
 it('rejects invalid source URLs and non-finite coordinates',()=>{const d=structuredClone(data);d.sources[0].query_url='https://example.com/steal';expect(()=>validateSnapshot(d)).toThrow('Source');const v=structuredClone(data);v.segments[0].timepoint_stop_latitude='NaN';expect(()=>validateSnapshot(v)).toThrow('coordinates');});
 it('bundled fingerprint hashes the exact exportable JSON bytes',()=>{const file=readFileSync('public/data/snapshot.json','utf8');const expected=readFileSync('public/data/snapshot.sha256','utf8').trim();expect(createHash('sha256').update(JSON.stringify(JSON.parse(file))).digest('hex')).toBe(expected);});
});
describe('Comparison semantics',()=>{
 it('excludes launch and warning months from both windows',()=>{const r=analyze(data,'M15+',DEFAULT_CONFIG);expect(r.preMonths).toEqual(['2024-03','2024-04','2024-05']);expect(r.postMonths).toEqual(['2024-09','2024-10','2024-11']);expect(r.valid).toBe(true);expect(r.priorAble).toBe(true);});
 it('supports a distinct launch-only sensitivity rule',()=>{const r=analyze(data,'M15+',{...DEFAULT_CONFIG,warningDays:0});expect(r.postMonths[0]).toBe('2024-07');});
 it('same-month-prior-year compares identical calendar months',()=>{const r=analyze(data,'M15+',{...DEFAULT_CONFIG,method:'year_matched'});expect(r.preMonths).toEqual(['2023-09','2023-10','2023-11']);expect(r.valid).toBe(true);});
 it('does not permit a year-matched baseline overlapping treatment',()=>{const r=analyze(data,'M15+',{...DEFAULT_CONFIG,method:'year_matched',window:12});expect(r.valid).toBe(false);expect(r.status).toContain('overlaps');});
 it('withholds rankings when a month is missing instead of imputing it',()=>{const d=structuredClone(data);d.speed_rows=d.speed_rows.filter(r=>!(r.route_id==='M15+'&&r.month.startsWith('2024-09')));const r=analyze(d,'M15+',DEFAULT_CONFIG);expect(r.valid).toBe(false);expect(r.pct).toBeNull();expect(r.coverage).toBeLessThan(1);});
 it('computes control sensitivity in mph before normalizing to treated baseline',()=>{const c={...DEFAULT_CONFIG,method:'control' as const};const r=analyze(data,'M15+',c);expect(r.valid).toBe(true);expect(r.netDelta).toBeCloseTo((r.post!.speed-r.pre!.speed)-(r.controlPost!-r.controlPre!),10);expect(r.netPct).toBeCloseTo(100*r.netDelta!/r.pre!.speed,10);});
 it('rejects an enforcement-exposed control',()=>{const d=structuredClone(data);d.events.push({route:'M1',program:'ABLE',implementation_date:'2023-01-01T00:00:00.000'});expect(analyze(d,'M15+',{...DEFAULT_CONFIG,method:'control'}).valid).toBe(false);});
 it('responds to weekday and service-period selections',()=>{expect(monthly(data,'M15+',DEFAULT_CONFIG)[0].speed).not.toBe(monthly(data,'M15+',{...DEFAULT_CONFIG,day:'2'})[0].speed);expect(monthly(data,'M15+',{...DEFAULT_CONFIG,period:'Peak'})[0].speed).not.toBe(monthly(data,'M15+',{...DEFAULT_CONFIG,period:'Off-Peak'})[0].speed);});
 it('preserves negative observed changes and scenario hours',()=>{const r=analyze(data,'M15+',DEFAULT_CONFIG);r.post={...r.post!,speed:r.pre!.speed/2};const s=scenario(r,10000)!;expect(s.hours).toBeLessThan(0);expect(s.hoursPer1000).toBeLessThan(0);expect(scenario(r,0)).toBeNull();expect(scenario({...r,valid:false},1000)).toBeNull();});
 it('produces deterministic cohort results and correct median',()=>{expect(cohortResults(data,DEFAULT_CONFIG)).toEqual(cohortResults(data,DEFAULT_CONFIG));expect(median([])).toBeNull();expect(median([4,1,3,2])).toBe(2.5);});
});
describe('Shareable evidence',()=>{
 it('exports meaningful CSV settings and explicit eligibility',()=>{const csv=makeCSV(study());expect(csv).toContain('snapshot_sha256');expect(csv).toContain('warning_window_days');expect(csv.split('\r\n')).toHaveLength(11);expect(csv).toContain('2024-09;2024-10;2024-11');});
 it('escapes analyst text and never inserts scripts into offline HTML',()=>{const html=makeHTML(study());expect(html).not.toContain('<script>');expect(html).not.toContain('<img src=x');expect(html).toContain('&lt;script&gt;');expect(html).toContain('No causal attribution');});
 it('prevents spreadsheet formula injection in string cells',()=>{expect(csvCell('=SUM(A1)')).toContain("'=SUM");expect(csvCell(-3.5)).toBe('"-3.5"');});
 it('exports a complete network-independent archive',async()=>{const bytes=new Uint8Array(await reportZip(study()).arrayBuffer()),files=unzipSync(bytes);expect(Object.keys(files).sort()).toEqual(['report.html','route-comparisons.csv','snapshot.json','study.json']);expect(JSON.parse(strFromU8(files['snapshot.json'])).speed_rows.length).toBe(data.speed_rows.length);expect(strFromU8(files['report.html'])).not.toContain('<script');});
});
