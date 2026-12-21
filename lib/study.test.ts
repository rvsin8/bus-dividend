import {describe,it,expect} from 'vitest';
import {validateStudy} from './study';
import {checksum} from './export';
import {DEFAULT_CONFIG,type Study} from './types';
import {snapshot} from '../tests/fixtures/v12/source';
async function study():Promise<Study>{return {id:'source-audit',title:'Queens corridor review',note:'Observed change only.\nCheck the warning rule.',createdAt:'2026-11-08T16:00:00Z',config:{...DEFAULT_CONFIG,window:6},route:'Q44+',borough:'Queens',costs:{'Q44+':{annualCost:100000,note:'Explicit user assumption.'}},checksum:await checksum(snapshot),snapshot:structuredClone(snapshot)};}
describe('Complete study handoff',()=>{
 it('retains exact source, interpretation and settings after JSON round trip',async()=>{const original=await study(),imported=await validateStudy(JSON.parse(JSON.stringify(original)));expect(imported).toEqual(original);expect(imported.snapshot.speed_rows).toHaveLength(2668);});
 it('rejects a changed snapshot even when its data schema is valid',async()=>{const altered=await study();altered.snapshot.retrieved_at='2026-11-07T16:00:00Z';await expect(validateStudy(altered)).rejects.toThrow(/fingerprint/);});
 it('rejects unknown settings, routes and excessive notes',async()=>{const original=await study();for(const patch of [{route:'invented'},{config:{...DEFAULT_CONFIG,method:'causal'}},{note:'x'.repeat(4001)}])await expect(validateStudy({...original,...patch})).rejects.toThrow(/invalid/);});
 it('rejects non-finite or unsupported cost assumptions',async()=>{const original=await study();await expect(validateStudy({...original,costs:{M15:{annualCost:Infinity,note:'bad'}}})).rejects.toThrow(/cost/);});
 it('rejects a source snapshot presented as a complete study',async()=>{await expect(validateStudy(snapshot)).rejects.toThrow();});
});
