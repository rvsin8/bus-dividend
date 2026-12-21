import type {Snapshot,Study} from './types';

type PortableStudy=Omit<Study,'snapshot'> & {snapshotFile:Blob};
const files=new WeakMap<Snapshot,Blob>();
const fingerprints=new WeakMap<Snapshot,string>();
export function rememberPinnedSource(snapshot:Snapshot,file:Blob,sha:string){
 files.set(snapshot,file);fingerprints.set(snapshot,sha);
}
export const pinnedFingerprint=(snapshot:Snapshot)=>fingerprints.get(snapshot);

// A structured clone of 14,000 row objects can block a tap. Blob copies share
// their immutable backing bytes across workers and preserve the exact source.
export function pinSnapshotBytes(snapshot:Snapshot) {
  let file=files.get(snapshot);
  if(!file){
    file=new Blob([JSON.stringify(snapshot)],{type:'application/json'});
    files.set(snapshot,file);
  }
  return file;
}
export function studyForWorker(study:Study):Study|PortableStudy{
  if(!study.snapshot.study_routes)return study;
  const {snapshot,...metadata}=study;
  return {...metadata,snapshotFile:pinSnapshotBytes(snapshot)};
}
export async function studyFromWorker(input:Study|PortableStudy):Promise<Study>{
  if(!('snapshotFile' in input))return input;
  const {snapshotFile,...metadata}=input;
  return {...metadata,snapshot:JSON.parse(await snapshotFile.text()) as Snapshot};
}
