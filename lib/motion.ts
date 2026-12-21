// Presentation only: unsupported/reduced-motion browsers update synchronously.
type Transition={skipTransition:()=>void;finished:Promise<unknown>};
let current:Transition|undefined;
export function evidenceTransition(update:()=>void){
 const doc=document as Document&{startViewTransition?:(callback:()=>void)=>Transition};
 if(!doc.startViewTransition||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){update();return;}
 current?.skipTransition();
 const next=doc.startViewTransition(update);current=next;
 void next.finished.catch(()=>{}).finally(()=>{if(current===next)current=undefined;});
}
// Underdamped impulse response, sampled once for compositor-only WAAPI playback.
export const SELECTION_SPRING={stiffness:320,damping:30,mass:1,duration:300};
export const selectionReleaseFrames:Keyframe[]=Array.from({length:19},(_,i)=>{
 const t=i/60,k=SELECTION_SPRING.stiffness,c=SELECTION_SPRING.damping,m=SELECTION_SPRING.mass;
 const decay=c/(2*m),frequency=Math.sqrt(k/m-decay*decay),displacement=22/frequency*Math.exp(-decay*t)*Math.sin(frequency*t);
 return {offset:i/18,transform:`scale(${1+displacement})`,opacity:Math.max(.2,.65-displacement*.7)};
});
