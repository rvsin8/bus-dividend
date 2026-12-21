import {describe,it,expect} from 'vitest';
import {validateStudy} from './study';
import {validateSnapshot} from './analysis';
import {checksum} from './export';
import {DEFAULT_CONFIG,type Study} from './types';
import {snapshot} from '../tests/fixtures/v12/source';
const make=async():Promise<Study>=>({id:'isolated-boundary',title:'Boundary verification',note:'Synthetic test record.',createdAt:'2026-11-10T00:00:00Z',config:{...DEFAULT_CONFIG},route:'M15+',borough:'All boroughs',costs:{},checksum:await checksum(snapshot),snapshot:structuredClone(snapshot)});
describe('Reliability trust boundaries',()=>{
 it('rejects numeric saved timestamps before notebook sorting can throw',async()=>{const s=await make();await expect(validateStudy({...s,createdAt:1})).rejects.toThrow(/date|timestamp/i);});
 it('rejects malformed source notes instead of storing an invalid typed snapshot',()=>{expect(()=>validateSnapshot({...snapshot,notes:{bad:'object'}})).toThrow(/note/i);});
 it('rejects a null cost map and array settings at the import boundary',async()=>{const s=await make();await expect(validateStudy({...s,costs:null})).rejects.toThrow();await expect(validateStudy({...s,config:[]})).rejects.toThrow();});
 it('keeps complete portable source/settings/costs/notes in a JSON round trip',async()=>{const s=await make();s.note='Line one\n“Quoted” evidence — no causal claim.';s.costs={'M15+':{annualCost:25000,note:'Synthetic assumption'}};expect(await validateStudy(JSON.parse(JSON.stringify(s)))).toEqual(s);});
});

describe('Missing measurements', () => {
 it.each(['', ' ', null, false])('rejects a missing segment measure (%j) rather than showing zero', missing => {
   const data = structuredClone(snapshot);
   Object.assign(data.segments[0], {average_road_speed: missing});
   expect(() => validateSnapshot(data)).toThrow(/segment/i);
 });
 it('preserves a genuinely reported zero trip count', () => {
   const data = structuredClone(snapshot);
   data.segments[0].bus_trip_count = '0';
   expect(validateSnapshot(data).segments[0].bus_trip_count).toBe('0');
 });
});
