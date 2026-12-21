'use client';
import {useState} from 'react';
export function FeedbackNote(){
  const [note,setNote]=useState('');
  const [status,setStatus]=useState('');
  const body='Bus Dividend feedback\n\n'+note.trim();
  async function copy(){
    try{await navigator.clipboard.writeText(body);setStatus('Copied. Paste it into your conversation with the person who shared the site.');}
    catch{setStatus('Select and copy your note from the text box.');}
  }
  async function share(){
    if(!navigator.share){await copy();return;}
    try{await navigator.share({title:'Bus Dividend feedback',text:body});setStatus('Returned from the share sheet.');}
    catch(e){if(e instanceof Error && e.name==='AbortError')setStatus('Share cancelled. Your note is still here.');else setStatus('Sharing is unavailable. You can copy your note.');}
  }
  return <section id="feedback"><h2>Feedback</h2>
    <p>Found a missing route or a number that looks wrong? Send the route, the two date ranges and what you noticed to the person who shared this private site.</p>
    <label className="field">Your feedback<textarea rows={3} value={note} maxLength={4000} onChange={e=>{setNote(e.target.value);setStatus('')}}/></label>
    <div className="feedback-actions"><button className="button primary" disabled={!note.trim()} onClick={share}>Share feedback</button><button className="button outline" disabled={!note.trim()} onClick={copy}>Copy note</button></div>
    <p role="status">{status}</p></section>;
}
