import {studyForWorker} from './snapshot-transport';
import {saveStudy,announceNotebookChange} from './notebook';
import type {Study} from './types';
// One constructor site gives preparation and jobs the exact same built/cache URL.
function archiveWorker(){return new Worker(new URL('./archive.worker.ts',import.meta.url),{type:'module'});}
/** Load the worker's code while online; no study data is sent or retained. */
export function prepareArchive():()=>void{
 if(typeof Worker==='undefined')return()=>{};
 let worker:Worker;
 try{worker=archiveWorker();}catch{return()=>{};}
 let finished=false;
 const finish=()=>{if(finished)return;finished=true;clearTimeout(timer);worker.onmessage=null;worker.onerror=null;worker.terminate();};
 const timer=setTimeout(finish,10000);
 worker.onmessage=finish;
 worker.onerror=event=>{event.preventDefault();finish();};
 try{worker.postMessage({warmup:true});}catch{finish();}
 return finish;
}
export async function persistAudit(study:Study):Promise<void>{
 if(!study.snapshot.study_routes||typeof Worker==='undefined'){await saveStudy(study);return;}
 await workerTask(study,true);
 announceNotebookChange();
}
export function createArchive(study:Study):Promise<Blob>{return workerTask(study,false) as Promise<Blob>;}
function workerTask(study:Study,persist:boolean):Promise<Blob|void>{
 return new Promise((resolve,reject)=>{
  if(typeof Worker==='undefined'){reject(new Error('Archive generation is unavailable in this browser. Use CSV or source JSON, or retry in a browser with Web Workers.'));return;}
  let worker:Worker;
  try{worker=archiveWorker();}catch{reject(new Error('The archive worker could not start. Your work is unchanged; retry or use CSV/source JSON.'));return;}
  let settled=false;
  const finish=(error?:string,blob?:Blob)=>{if(settled)return;settled=true;clearTimeout(timer);worker.onmessage=null;worker.onerror=null;worker.onmessageerror=null;worker.terminate();if(error)reject(new Error(error));else resolve(blob);};
  const timer=setTimeout(()=>finish(persist?'Saving timed out. Check Saved before retrying. Your open comparison is still here.':'Archive generation timed out. Your work is unchanged; retry or use CSV/source JSON.'),30000);
  worker.onerror=(event)=>{event.preventDefault();finish('The archive worker could not load. Your work is unchanged; retry or use CSV/source JSON.');};
  worker.onmessageerror=()=>finish('The archive response could not be read. Your work is unchanged; retry.');
  worker.onmessage=(event:MessageEvent<{blob?:Blob;saved?:boolean;error?:string}>)=>{if(persist&&event.data.saved===true)finish();else if(event.data.blob instanceof Blob)finish(undefined,event.data.blob);else finish(event.data.error||'No archive was returned. Your work is unchanged; retry.');};
  try{worker.postMessage({study:studyForWorker(study),persist});}catch{finish('The audit could not be sent for export. Your work is unchanged; retry.');}
 });
}
