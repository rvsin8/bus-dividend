// Adapt the managed preview's host/port arguments to the official Next.js CLI.
import {spawn} from 'node:child_process';
const input=process.argv.slice(2),args=['node_modules/next/dist/bin/next','dev','--webpack'];
for(let i=0;i<input.length;i++){if(input[i]==='--strictPort')continue;args.push(input[i]==='--host'?'--hostname':input[i]);}
const child=spawn(process.execPath,args,{stdio:'inherit'});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
child.on('exit',code=>process.exit(code??1));
