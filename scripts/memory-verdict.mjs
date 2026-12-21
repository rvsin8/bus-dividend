// Preserve the original 120-cycle result. Only the predeclared 200-cycle evidence
// can qualify a sustained 80–120 rise for an extended observation exception.
export function extendedSoakDecision(memory,rows,deltas,original,baselineObjectBytes){
  const checks=memory.soak.filter(x=>x.cycle>=160);
  const [a,b,c]=checks.map(x=>x.used);
  const latePlateau=c<=Math.max(a,b);
  const endObjectGrowth=rows.some(x=>x.totals.object.bytes>baselineObjectBytes);
  const positiveUserGroups=deltas.flatMap(d=>{
    const delta=d.intervals.at(-1).v8ShallowBytes;
    return d.appGroups.filter(k=>(delta[k]??0)>0).map(type=>({checkpoints:d.checkpoints,type,shallowBytes:delta[type]}));
  });
  const before=memory.soak.find(x=>x.cycle===80);
  const last=checks.at(-1);
  const domGrowth=last.dom.nodes>before.dom.nodes || last.dom.jsEventListeners>before.dom.jsEventListeners;
  const noOrphanedState=memory.remainingStudies===0&&!domGrowth&&memory.soak.every(x=>x.activeWorkers===0&&x.dom.documents===1);
  const old=deltas[0].intervals.at(-1);
  const oldCodeAndTiming=old.v8ShallowBytes.code+Object.entries(old.nativeBytes)
    .filter(([k])=>k!=='Other native'&&k!=='DOM elements').reduce((sum,[,bytes])=>sum+bytes,0);
  const explainedGrowth=!original.sustainedRise || (oldCodeAndTiming>0&&positiveUserGroups.length===0);
  const passed=latePlateau&&!endObjectGrowth&&noOrphanedState&&explainedGrowth&&positiveUserGroups.length===0;
  const status=passed?(original.passed?'passed':'verified extended-run exception'):'blocked';
  return {status,passed,original120CyclePass:original.passed,elapsedSeconds:checks.at(-1).ms/1000,
    retainedAt160_180_200:[a,b,c],objectBytes20To200:rows.map(x=>x.totals.object.bytes),endObjectGrowth,
    latePlateau,noOrphanedState,domAt80:before.dom,domAt200:last.dom,positiveUserGroups,remainingStudies:memory.remainingStudies,oldCodeAndTiming,
    note:'The endpoint must fall inside the observed late envelope. Any unresolved growth in user-bearing types requires ownership investigation. A finite 200-cycle lab cannot establish stability for unbounded use.'};
}
