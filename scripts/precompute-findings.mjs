import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import ts from 'typescript';

// Run the same pure calculation as the reader UI over every publishable setting.
// Compilation here uses the project's dev compiler and adds no browser dependency.
const directory=await mkdtemp(path.join(tmpdir(),'bus-findings-'));
try{
  for(const file of ['analysis','types']){
    const source=await readFile('lib/'+file+'.ts','utf8');
    const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
    await writeFile(path.join(directory,file+'.js'),outputText);
  }
  const require=createRequire(path.join(directory,'index.cjs'));
  const {analyze,validateSnapshot}=require('./analysis.js');
  const {studyRoutes,CONTROLS}=require('./types.js');
  const bytes=await readFile('public/data/snapshot.json');
  const sourceSHA256=createHash('sha256').update(bytes).digest('hex');
  if(sourceSHA256!==(await readFile('public/data/snapshot.sha256','utf8')).trim())throw Error('The source bytes differ from the published fingerprint.');
  const snapshot=validateSnapshot(JSON.parse(bytes));
  const routes=studyRoutes(snapshot);
  const comparisons={};
  for(const day of ['1','2'])for(const period of ['All','Peak','Off-Peak'])for(const window of [3,6,12])for(const warningDays of [0,60]){
    for(const option of ['before_after','year_matched',...CONTROLS]){
      const method=CONTROLS.includes(option)?'control':option;
      const control=method==='control'?option:CONTROLS[0];
      const key=[day,period,window,warningDays,option].join('/');
      comparisons[key]=routes.map(route=>{
        const r=analyze(snapshot,route,{day,period,window,warningDays,method,control});
        return [r.valid,r.status,r.pre?.speed??null,r.post?.speed??null,r.pct,r.netPct,r.pre?.miles??null,r.pre?.hours??null,r.post?.miles??null,r.post?.hours??null,r.preMonths[0],r.postMonths[0]];
      });
    }
  }
  const ledger={schema:'nyc.bus-comparisons/1',sourceSHA256,routes,keyFields:['day','period','months','warningDays','methodOrControlRoute'],columns:['eligible','reason','beforeMph','afterMph','rawPercent','netPercent','beforeMiles','beforeHours','afterMiles','afterHours','firstBeforeMonth','firstAfterMonth'],comparisons};
  await writeFile('public/data/published-comparisons.json.gz',gzipSync(JSON.stringify(ledger),{level:9}));
  console.log('Pinned '+routes.length+' routes across '+Object.keys(comparisons).length+' comparison settings.');
}finally{await rm(directory,{recursive:true,force:true});}
