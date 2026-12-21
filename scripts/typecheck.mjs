// Check both complete graphs sequentially, keeping Next and Vitest tooling apart.
import {spawnSync} from 'node:child_process';
for(const project of ['tsconfig.app.json','tsconfig.tests.json']){
 console.log(`Checking ${project}`);
 const checked=spawnSync(process.execPath,['--max-old-space-size=320','node_modules/typescript/bin/tsc','--noEmit','--incremental','false','--project',project],{stdio:'inherit'});
 if(checked.status!==0){process.exitCode=checked.status||1;break;}
}
