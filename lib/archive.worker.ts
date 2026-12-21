import {buildArchive} from './archive-job';
import {storeStudyRecord} from './notebook';
import {studyFromWorker,type studyForWorker} from './snapshot-transport';

type Task={study:ReturnType<typeof studyForWorker>;persist?:boolean;warmup?:boolean};
self.onmessage=async(event:MessageEvent<Task>)=>{
  if(event.data.warmup){self.postMessage({ready:true});return;}
  try{
    const study=await studyFromWorker(event.data.study);
    if(event.data.persist){
      await storeStudyRecord(study);
      self.postMessage({saved:true});
    }else{
      self.postMessage({blob:await buildArchive(study)});
    }
  }catch{
    self.postMessage({error:event.data.persist
      ? 'The audit could not be saved in this browser. Your open work is still available. Retry or export it.'
      : 'The audit archive could not be built. Your work is unchanged; check the source and retry.'});
  }
};
