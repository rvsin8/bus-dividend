import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {extendedSoakDecision} from './memory-verdict.mjs';

const [label,option,...extra]=process.argv.slice(2);
if(!label || !/^[a-zA-Z0-9_-]+$/.test(label) || extra.length || (option && option!=='--200')){
  throw new Error('Usage: node scripts/release-soak.mjs <new release label> [--200]');
}
const endCycle=option==='--200'?200:120;
const dir=path.join('docs/next-phase/reliability',label);
mkdirSync(dir,{recursive:true});
if(existsSync(path.join(dir,'memory.json')))throw new Error('This release already has a soak receipt.');
if(endCycle===200){
  writeFileSync(path.join(dir,'memory-start.json'),JSON.stringify({startedAt:new Date().toISOString(),endCycle},null,2)+'\n',{flag:'wx'});
}
const env={...process.env,LAB_MODE:'memory',LAB_LABEL:label,LAB_EXTEND:'1',LAB_SOAK:'1',LAB_SNAPSHOTS:'1',LAB_SOAK_END:String(endCycle)};
const measured=spawnSync(process.execPath,['scripts/reliability-lab.mjs'],{env,stdio:'inherit'});
if(measured.error || ![0,1].includes(measured.status))throw new Error('The lab could not finish.');
const load=name=>JSON.parse(readFileSync(path.join(dir,name)));
const save=(name,data)=>writeFileSync(path.join(dir,name),JSON.stringify(data,null,2)+'\n');
const memory=load('memory.json');
if(memory.errors.length||memory.failures.length||memory.soak?.length!==(endCycle-40)/20){
  throw new Error('Incomplete soak; no leak verdict.');
}
const summary=spawnSync(process.execPath,['scripts/compare-workload-heaps.mjs',dir],{stdio:'inherit'});
if(summary.status!==0)throw new Error('Heap snapshots could not be compared.');
const rows=load('heap-series.json').summary.filter(x=>x.cycle>=20);
if(rows.length!==endCycle/20||rows.some((r,i)=>r.cycle!==(i+1)*20)){
  throw new Error('Missing settled heap checkpoint.');
}
const objectBytes=rows.filter(x=>x.cycle<=120).map(x=>x.totals.object.bytes);
const retained=memory.soak.filter(x=>x.cycle>=80&&x.cycle<=120).map(x=>x.used);
const objectGrowth=objectBytes.slice(1).some(bytes=>bytes>objectBytes[0]);
const sustainedRise=retained[1]>retained[0]&&retained[2]>retained[1];
const original={objectBytes,retainedAt80_100_120:retained,objectGrowth,sustainedRise,passed:!objectGrowth&&!sustainedRise};
save('release-soak.json',original);
console.log(JSON.stringify(original));
if(endCycle===120){
  if(!original.passed)process.exitCode=1;
}else{
  const deltas=[];
  for(const points of [[80,100,120],[160,180,200]]){
    const filename='memory-diff-'+points[0]+'-'+points[2]+'.json';
    const comparison=spawnSync('python3',['scripts/heap-checkpoint-diff.py',dir,...points.map(String),'--output',path.join(dir,filename)],{stdio:'inherit'});
    if(comparison.status!==0)throw new Error('No category evidence for '+filename);
    deltas.push(load(filename));
  }
  const result=extendedSoakDecision(memory,rows,deltas,original,objectBytes[0]);
  save('release-200.json',result);
  console.log(JSON.stringify(result));
  if(!result.passed)process.exitCode=1;
}
