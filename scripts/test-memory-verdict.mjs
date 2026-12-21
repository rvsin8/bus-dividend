import test from 'node:test';
import assert from 'node:assert/strict';
import {extendedSoakDecision} from './memory-verdict.mjs';

function example(){
  const checkpoints=[60,80,100,120,140,160,180,200];
  const settled=[95,100,105,110,115,115,116,115];
  const memory={remainingStudies:0,soak:checkpoints.map((cycle,i)=>({
    cycle,used:settled[i],ms:cycle*100,activeWorkers:0,dom:{documents:1,nodes:30,jsEventListeners:4}
  }))};
  const rows=[20,40,...checkpoints].map(cycle=>({cycle,totals:{object:{bytes:42}}}));
  const deltas=[[80,100,120],[160,180,200]].map(checkpoints=>({
    checkpoints,appGroups:['object','array','string','closure'],
    intervals:[{v8ShallowBytes:{code:8,object:0,array:0,string:0,closure:0},nativeBytes:{PerformanceResourceTiming:2}}]
  }));
  return {memory,rows,deltas,original:{sustainedRise:true,passed:false}};
}
function check(change){
  const data=example();
  change(data);
  return extendedSoakDecision(data.memory,data.rows,data.deltas,data.original,42);
}

test('preserves a missed 120-cycle result when the longer evidence supports an exception',()=>{
  const result=check(()=>{});
  assert.equal(result.passed,true);
  assert.equal(result.status,'verified extended-run exception');
  assert.equal(result.original120CyclePass,false);
});
test('a further rise at 200 fails even if the first window was a plateau',()=>{
  const result=check(d=>{d.memory.soak.at(-1).used=117;d.original={sustainedRise:false,passed:true};});
  assert.equal(result.passed,false);
});
test('closures and earlier growth above the cycle-20 object baseline reopen attribution',()=>{
  assert.equal(check(d=>{d.deltas[1].intervals[0].v8ShallowBytes.closure=1;}).passed,false);
  assert.equal(check(d=>{d.rows.find(r=>r.cycle===100).totals.object.bytes++;}).passed,false);
});
test('surviving study, worker, growing DOM, or unaccounted earlier heap rise stays blocked',()=>{
  for(const change of [
    d=>{d.memory.remainingStudies=1;},
    d=>{d.memory.soak.at(-1).activeWorkers=1;},
    d=>{d.memory.soak.at(-1).dom.nodes++;},
    d=>{d.deltas[0].intervals[0].v8ShallowBytes.code=0;d.deltas[0].intervals[0].nativeBytes={};}
  ])assert.equal(check(change).passed,false);
});
