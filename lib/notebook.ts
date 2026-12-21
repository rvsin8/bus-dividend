import type {Study} from './types';
const DATABASE='bus-dividend-notebook',STORE='studies',CHANGED='bus-dividend-notebook-changed';
let connection:Promise<IDBDatabase>|null=null;
// A local commit already dispatches CHANGED. Ignore its cross-tab echo.
const sender = Math.random().toString(36).slice(2);
function db():Promise<IDBDatabase>{
 if(connection)return connection;
 connection=new Promise<IDBDatabase>((resolve,reject)=>{
  const q=indexedDB.open(DATABASE,1);let settled=false;
  q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains(STORE))q.result.createObjectStore(STORE,{keyPath:'id'});};
  q.onblocked=()=>{settled=true;reject(new Error('The notebook is blocked by another tab. Close older Bus Dividend tabs, then retry.'));};
  q.onerror=()=>{settled=true;reject(q.error??new Error('The local notebook could not be opened.'));};
  q.onsuccess=()=>{const d=q.result;if(settled){d.close();return;}d.onversionchange=()=>{d.close();connection=null;};d.onclose=()=>{connection=null;};settled=true;resolve(d);};
 }).catch(e=>{connection=null;throw e;});
 return connection;
}
async function run<T>(mode:IDBTransactionMode,fn:(s:IDBObjectStore)=>IDBRequest<T>,reopen=true):Promise<T>{
 const d=await db();let tx:IDBTransaction;
 try{tx=d.transaction(STORE,mode);}catch(e){if(reopen&&(e as DOMException).name==='InvalidStateError'){connection=null;return run(mode,fn,false);}throw e;}
 return new Promise<T>((resolve,reject)=>{
  let value:T;
  tx.oncomplete=()=>resolve(value);
  tx.onerror=()=>reject(new Error('The notebook operation failed. Existing audits are unchanged; check browser storage and retry.'));
  tx.onabort=()=>reject(tx.error??new Error('The notebook operation was cancelled. Existing audits are unchanged; retry when storage is available.'));
  try{const request=fn(tx.objectStore(STORE));request.onsuccess=()=>{value=request.result;};}catch(e){try{tx.abort();}catch{}reject(e);}
 });
}
export function announceNotebookChange(){
 if(typeof window==='undefined')return;
 window.dispatchEvent(new Event(CHANGED));
 try{if(typeof window.BroadcastChannel==='function'){const channel=new window.BroadcastChannel(CHANGED);channel.postMessage({kind:'committed',sender});channel.close();return;}}catch{}
 try{window.localStorage.setItem(CHANGED,`${Date.now()}-${Math.random()}`);}catch{/* Focus/explicit refresh still work when notification storage is denied. */}
}
/** Notifications carry invalidation only, never audit content. */
export function subscribeNotebook(onChange:()=>void,includeLocal=true):()=>void {
 if(typeof window==='undefined')return()=>{};
 const storage=(event:StorageEvent)=>{if(event.key===CHANGED)onChange();};
 let channel:BroadcastChannel|undefined;
 try{if(typeof window.BroadcastChannel==='function'){channel=new window.BroadcastChannel(CHANGED);channel.onmessage=event=>{if(event.data?.sender!==sender)onChange();};}}catch{}
 if(includeLocal)window.addEventListener(CHANGED,onChange);window.addEventListener('storage',storage);window.addEventListener('focus',onChange);
 return()=>{channel?.close();window.removeEventListener(CHANGED,onChange);window.removeEventListener('storage',storage);window.removeEventListener('focus',onChange);};
}
export const getStudies=()=>run<Study[]>('readonly',s=>s.getAll());
export const storeStudyRecord=(study:Study)=>run('readwrite',store=>store.put(study));
export async function saveStudy(s:Study){const key=await storeStudyRecord(s);announceNotebookChange();return key;}
export async function deleteStudy(id:string){const result=await run('readwrite',store=>store.delete(id));announceNotebookChange();return result;}
