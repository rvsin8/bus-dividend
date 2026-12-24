// Generate authentic ZIP exports from the existing TypeScript implementation,
// then run an independent Python verifier against the generated files. Node 24,
// Python 3.10+, and the lockfile-installed app dependencies are required.
import {registerHooks} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

registerHooks({resolve(specifier,context,next){
  if(specifier.startsWith('./') && context.parentURL?.endsWith('.ts') && !specifier.endsWith('.ts')) {
    return next(specifier+'.ts',context);
  }
  return next(specifier,context);
}});
const {reportZip,checksum}=await import('../lib/export.ts');
const {unzipSync,zipSync,strFromU8,strToU8}=await import('fflate');
const {validateStudy}=await import('../lib/study.ts');
const {DEFAULT_CONFIG,studyRoutes}=await import('../lib/types.ts');
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const snapshot=JSON.parse(readFileSync(process.argv[2]??join(root,'public/data/snapshot.json'),'utf8'));
const routes=studyRoutes(snapshot);
const route=routes.includes('M15+')?'M15+':routes[0];
const digest=await checksum(snapshot);
const base={id:'parity-fixture',title:'Independent export parity check',note:'Generated verification study, not a new research finding.',
  createdAt:'2026-12-24T00:00:00Z',snapshot,checksum:digest,route,borough:'All boroughs',
  costs:{[route]:{annualCost:100000,note:'Synthetic cost assumption for parity testing'}}};
const folder=mkdtempSync(join(tmpdir(),'bus-archive-parity-'));
let archives=0,rows=0,tamperedRejected=0;
try {
  for(const config of [
    DEFAULT_CONFIG,
    {...DEFAULT_CONFIG,method:'year_matched',window:12},
    {...DEFAULT_CONFIG,method:'control',control:'M1'},
    {...DEFAULT_CONFIG,method:'control',control:'B48',period:'Peak',warningDays:0},
    {...DEFAULT_CONFIG,method:'before_after',day:'2',period:'Off-Peak',window:6},
  ]){
    const study=await validateStudy({...base,config});
    const path=join(folder,archives+'.zip');
    writeFileSync(path,Buffer.from(await (await reportZip(study)).arrayBuffer()));
    const run=spawnSync('python3',[join(root,'scripts/verify-study-archive.py'),path],{encoding:'utf8'});
    if(run.status!==0)throw Error(run.stderr||run.error?.message||'Verifier failed');
    const result=JSON.parse(run.stdout);
    archives++;rows+=result.routes_checked;
    if(archives===1){
      const members=unzipSync(readFileSync(path));
      const csv=strFromU8(members['route-comparisons.csv']);
      if(!csv.includes(digest))throw Error('No fingerprint to mutate');
      members['route-comparisons.csv']=strToU8(csv.replace(digest,'0'.repeat(64)));
      const altered=join(folder,'tampered.zip');
      writeFileSync(altered,zipSync(members));
      const refusal=spawnSync('python3',[join(root,'scripts/verify-study-archive.py'),altered],{encoding:'utf8'});
      if(refusal.status!==1||!refusal.stderr.includes('snapshot_sha256')) throw Error('Tampered export was not rejected');
      tamperedRejected++;
    }
  }
  const borough=snapshot.speed_rows.find(row=>row.route_id.replaceAll(' ','').toUpperCase().replaceAll('SBS','+')===route)?.borough;
  if(borough){
    const study=await validateStudy({...base,borough,config:DEFAULT_CONFIG});
    const path=join(folder,'filtered.zip');
    writeFileSync(path,Buffer.from(await (await reportZip(study)).arrayBuffer()));
    const run=spawnSync('python3',[join(root,'scripts/verify-study-archive.py'),path],{encoding:'utf8'});
    if(run.status!==0)throw Error(run.stderr||'Filtered verifier failed');
    const result=JSON.parse(run.stdout);
    if(!(result.routes_checked>0&&result.routes_checked<routes.length))throw Error('Borough filter not exercised');
    archives++;rows+=result.routes_checked;
  }
  console.log(JSON.stringify({archives,rows,tamperedRejected,snapshotSHA256:digest}));
} finally {rmSync(folder,{recursive:true,force:true})}
