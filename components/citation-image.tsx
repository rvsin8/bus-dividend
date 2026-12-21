'use client';

import {useRef,useState} from 'react';
import {Copy,Download} from 'lucide-react';
import {citationContent,renderCitationImage} from '@/lib/citation-image';
import {checksum,download} from '@/lib/export';
import type {Config,Result,Snapshot} from '@/lib/types';

type Props={result:Result;config:Config;snapshot:Snapshot;sourceHash?:string;className?:string};
export function CitationImageButton({result,config,snapshot,sourceHash,className='button outline'}:Props) {
  const work=useRef(false);
  const [drawing,setDrawing]=useState(false);
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const [manual,setManual]=useState('');
  async function card(){
    return citationContent(result,config,snapshot,{origin:window.location.origin,sourceHash:sourceHash||await checksum(snapshot)});
  }
  async function create(){
    if(work.current)return;
    work.current=true;setDrawing(true);setError('');setStatus('');
    try{
      const content=await card();
      download(await renderCitationImage(content),content.file);
      setStatus('Citation image downloaded.');
    }catch{setError('The image could not be created. Try again or copy the caption.');}
    finally{work.current=false;setDrawing(false);}
  }
  async function copyCaption(){
    setStatus('');setError('');
    try{
      const content=await card();
      const text=content.caption+'\n'+content.manifest.studyURL;
      try{await navigator.clipboard.writeText(text);setManual('');setStatus('Caption copied.');}
      catch{setManual(text);setStatus('Select and copy the caption below.');}
    }catch{setError('The caption could not be prepared. Please try again.');}
  }
  return <>
    <button type="button" aria-label="Download citation image" className={className} onClick={create} disabled={drawing}>
      <Download size={17} aria-hidden="true"/>{drawing?'Creating image…':'Citation image'}
    </button>
    <button type="button" className="button outline" onClick={copyCaption}><Copy size={17} aria-hidden="true"/>Copy caption</button>
    {manual && <label className="field">Publication caption<textarea readOnly value={manual} rows={5} onFocus={e=>e.currentTarget.select()}/></label>}
    <span role="status" className={status==='Citation image downloaded.' || !status?'sr-only':undefined}>{status}</span>
    {error && <span role="alert">{error}</span>}
  </>;
}
