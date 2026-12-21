import {expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {DEFAULT_CONFIG,type Snapshot,type Study} from './types';
import {snapshot as legacy} from '../tests/fixtures/v12/source';
import {pinSnapshotBytes,studyForWorker,studyFromWorker} from './snapshot-transport';
const current:Snapshot=JSON.parse(readFileSync('public/data/snapshot.json','utf8'));
function study(snapshot:Snapshot):Study{return {id:'synthetic',snapshot,config:DEFAULT_CONFIG,route:'M15+',borough:'All boroughs',checksum:'fixture',costs:{},createdAt:'2026-11-10T20:00:00Z',title:'Transport test',note:'Isolated'};}
it('uses the same immutable bytes across repeated exports and reconstructs the complete saved record',async()=>{
 const s=study(current);const first=studyForWorker(s);expect('snapshotFile' in first).toBe(true);
 if(!('snapshotFile' in first))throw Error('Expected blob transport');
 expect(first.snapshotFile).toBe(pinSnapshotBytes(current));expect('snapshot' in first).toBe(false);
 const reopened=await studyFromWorker(first);expect(JSON.stringify(reopened.snapshot)).toBe(JSON.stringify(s.snapshot));expect(reopened.note).toBe(s.note);
});
it('retains the existing worker contract for older saved reports',()=>{const s=study(legacy);expect(studyForWorker(s)).toBe(s);});
