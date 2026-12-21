import {validateSnapshot} from './analysis';
import type {Snapshot} from './types';
import {rememberPinnedSource} from './snapshot-transport';

/** The static HTML carries a build-time digest of the already-validated snapshot.
 * Only an exact byte match may take the published-data path. Imported data is
 * always validated record by record.
 */
export async function decodeSnapshotBytes(bytes:Uint8Array,expectedSHA?:string){
 const input=new Blob([new Uint8Array(bytes)]);
 const compressed=bytes[0]===0x1f&&bytes[1]===0x8b;
 const file=compressed?await new Response(input.stream().pipeThrough(new DecompressionStream('gzip'))).blob():input;
 if(!expectedSHA)return validateSnapshot(JSON.parse(await file.text()));
 const buffer=await file.arrayBuffer();
 const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),v=>v.toString(16).padStart(2,'0')).join('');
 if(actual!==expectedSHA)throw new Error('The downloaded source differs from the published edition. Reload to fetch the matching snapshot.');
 const snapshot=JSON.parse(new TextDecoder().decode(buffer)) as Snapshot;
 rememberPinnedSource(snapshot,file,actual);
 return snapshot;
}
export async function loadBundledSnapshot(expectedSHA?:string){
 if(typeof window!=='undefined'&&typeof window.DecompressionStream==='function'){
  try{const response=await fetch('/data/snapshot.json.gz');if(response.ok)return await decodeSnapshotBytes(new Uint8Array(await response.arrayBuffer()),expectedSHA);}catch{/* Try plain JSON when compression or cached asset validation fails. */}
 }
 const response=await fetch('/data/snapshot.json');
 if(!response.ok)throw new Error('The bundled source snapshot could not be loaded.');
 if(expectedSHA)return decodeSnapshotBytes(new Uint8Array(await response.arrayBuffer()),expectedSHA);
 return validateSnapshot(await response.json());
}
