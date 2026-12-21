import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const dir=process.env.TEST_EVIDENCE_DIR||'docs/next-phase/type-run/bounded-tests';await mkdir(dir,{recursive:true});
const files=execFileSync('rg',['--files','lib','components','-g','*test.ts','-g','*test.tsx'],{encoding:'utf8'}).trim().split('\n').sort(),results=[];
for(let i=0;i<files.length;i++){const out=`${dir}/${i}.json`;execFileSync(process.execPath,['--max-old-space-size=256','node_modules/vitest/vitest.mjs','run',files[i],'--reporter=json',`--outputFile=${out}`],{stdio:['ignore','pipe','pipe'],env:{...process.env,NODE_OPTIONS:'--max-old-space-size=256'}});const r=JSON.parse(await readFile(out,'utf8'));results.push({file:files[i],passed:r.numPassedTests,failed:r.numFailedTests,pending:r.numPendingTests,success:r.success});await writeFile(`${dir}/summary.json`,JSON.stringify(results,null,2));if(!r.success||r.numPendingTests)throw new Error('Incomplete check: '+files[i]);}
console.log(JSON.stringify({files:results.length,passed:results.reduce((a,r)=>a+r.passed,0),failed:results.reduce((a,r)=>a+r.failed,0),pending:results.reduce((a,r)=>a+r.pending,0)}));
