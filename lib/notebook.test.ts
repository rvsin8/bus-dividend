import {IDBFactory,IDBObjectStore} from 'fake-indexeddb';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import type {Study} from './types';
const record=(id:string,note='Synthetic QA record')=>({id,note} as Study);
beforeEach(()=>{vi.restoreAllMocks();vi.resetModules();vi.stubGlobal('indexedDB',new IDBFactory());});
describe('Transactional notebook lifecycle',()=>{
 it('creates, edits and reads the v1 store across module reloads',async()=>{let n=await import('./notebook');await n.saveStudy(record('a'));await n.saveStudy(record('a','Edited'));vi.resetModules();n=await import('./notebook');expect(await n.getStudies()).toEqual([record('a','Edited')]);});
 it('keeps independent concurrent writes without replacing other IDs',async()=>{const n=await import('./notebook');await Promise.all([n.saveStudy(record('a')),n.saveStudy(record('b'))]);expect((await n.getStudies()).map(r=>r.id)).toEqual(['a','b']);});
 it('retries a transient failed open without caching rejection forever',async()=>{const q={error:new DOMException('Transient open failure','UnknownError'),onerror:null as null|(()=>void)};const spy=vi.spyOn(indexedDB,'open').mockImplementationOnce(()=>{queueMicrotask(()=>q.onerror?.());return q as unknown as IDBOpenDBRequest;});const n=await import('./notebook');await expect(n.getStudies()).rejects.toThrow();spy.mockRestore();await n.saveStudy(record('retry'));expect(await n.getStudies()).toHaveLength(1);});
 it('recovers from a blocked open and closes any late abandoned handle',async()=>{const close=vi.fn(),q={onblocked:null as null|(()=>void),onsuccess:null as null|(()=>void),result:{close}};const spy=vi.spyOn(indexedDB,'open').mockImplementationOnce(()=>{queueMicrotask(()=>q.onblocked?.());return q as unknown as IDBOpenDBRequest;});const n=await import('./notebook');await expect(n.getStudies()).rejects.toThrow(/blocked/);q.onsuccess?.();expect(close).toHaveBeenCalledOnce();spy.mockRestore();await n.saveStudy(record('after-block'));expect(await n.getStudies()).toHaveLength(1);});
 it('recovers a closed connection before starting a transaction',async()=>{let connection:IDBDatabase;const original=indexedDB.open.bind(indexedDB);vi.spyOn(indexedDB,'open').mockImplementation((...args:Parameters<IDBFactory['open']>)=>{const q=original(...args);q.addEventListener('success',()=>{connection=q.result;});return q;});const n=await import('./notebook');await n.getStudies();connection!.close();await n.saveStudy(record('closed-retry'));expect(await n.getStudies()).toHaveLength(1);});
 it('rejects aborted writes, retains existing data and retries without duplication',async()=>{const n=await import('./notebook');await n.saveStudy(record('keep'));const original=IDBObjectStore.prototype.put;const spy=vi.spyOn(IDBObjectStore.prototype,'put').mockImplementationOnce(function(this:IDBObjectStore,value:unknown,key?:IDBValidKey){const q=original.call(this,value,key);queueMicrotask(()=>this.transaction.abort());return q;});await expect(n.saveStudy(record('new'))).rejects.toThrow();spy.mockRestore();expect(await n.getStudies()).toEqual([record('keep')]);await n.saveStudy(record('new'));expect((await n.getStudies()).map(r=>r.id)).toEqual(['keep','new']);});
});

describe('Notebook invalidation', () => {
 it('notifies the writing tab once and also receives independent and older-tab commits', async () => {
   const target = new EventTarget();
   vi.stubGlobal('window', Object.assign(target, {BroadcastChannel}));
   let unsubscribe: (() => void) | undefined;
   const peer = new BroadcastChannel('bus-dividend-notebook-changed');
   try {
     const {subscribeNotebook, saveStudy} = await import('./notebook');
     const changed = vi.fn();
     unsubscribe = subscribeNotebook(changed);
     const sent = new Promise<MessageEvent>(resolve => { peer.onmessage = resolve; });
     await saveStudy(record('single-notification'));
     const {data} = await sent;
     expect(Object.keys(data).sort()).toEqual(['kind','sender']);
     peer.postMessage('committed');
     peer.postMessage({kind:'committed',sender:'another-tab'});
     await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(3));
     unsubscribe();
     unsubscribe = undefined;
     peer.postMessage('committed');
     await new Promise(resolve => setTimeout(resolve, 20));
     expect(changed).toHaveBeenCalledTimes(3);
   } finally {
     unsubscribe?.();
     peer.close();
     vi.unstubAllGlobals();
   }
 });
});

it('commits a worker-originated record with no window notification side effect',async()=>{
  const notebook=await import('./notebook');
  const dispatchEvent=vi.fn(()=>{throw Error('No window in a database worker');});
  vi.stubGlobal('window',{dispatchEvent});
  try{
    await notebook.storeStudyRecord(record('worker-only'));
    expect(dispatchEvent).not.toHaveBeenCalled();
    expect((await notebook.getStudies()).some(s=>s.id==='worker-only')).toBe(true);
  }finally{vi.unstubAllGlobals();}
});
