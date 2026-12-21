import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {spawn,execFileSync} from 'node:child_process';
import {existsSync,readdirSync,openSync,closeSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {chromium,webkit,firefox} from 'playwright';
export function browserPath(engine){
 const explicit=engine==='webkit'?process.env.PLAYWRIGHT_WEBKIT_EXECUTABLE:engine==='firefox'?process.env.PLAYWRIGHT_FIREFOX_EXECUTABLE:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
 if(explicit)return explicit;
 const cache=path.join(homedir(),'.cache/ms-playwright');
 const dirs=existsSync(cache)?readdirSync(cache).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).reverse():[];
 if(engine==='firefox'){for(const dir of dirs.filter(x=>x.startsWith('firefox-'))){const f=path.join(cache,dir,'firefox/firefox');if(existsSync(f))return f;}return firefox.executablePath();}
 if(engine==='webkit'){for(const dir of dirs.filter(x=>x.startsWith('webkit-'))){const f=path.join(cache,dir,'pw_run.sh');if(existsSync(f))return f;}return webkit.executablePath();}
 for(const dir of dirs.filter(x=>x.startsWith('chromium_headless_shell-'))){for(const rel of ['chrome-linux/headless_shell','chrome-headless-shell-linux64/chrome-headless-shell']){const f=path.join(cache,dir,rel);if(existsSync(f))return f;}}
 return existsSync(chromium.executablePath())?chromium.executablePath():'/usr/bin/chromium';
}
export async function launchBrowser(engine){const driver=process.env.PLAYWRIGHT_DRIVER?await import(pathToFileURL(process.env.PLAYWRIGHT_DRIVER).href):{chromium,webkit,firefox};return driver[engine].launch({executablePath:browserPath(engine),headless:true,timeout:10000,...(engine==='chromium'?{args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--renderer-process-limit=1','--no-zygote','--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{})});}
export async function withPreview(action){
 if(process.env.BASE_URL)return action(process.env.BASE_URL);
 const port=process.env.QA_PORT||'3037',url=`http://127.0.0.1:${port}/`;
 const dev=process.env.QA_MODE==='dev';
 const logFd=openSync(process.env.QA_PREVIEW_LOG || 'docs/next-phase/preview-server.txt','w');
 const server=spawn(dev?'npm':'python3',dev?['run','dev','--','--hostname','127.0.0.1','--port',port]:['-m','http.server',port,'--bind','127.0.0.1','--directory',process.env.QA_DIRECTORY||'out'],{stdio:['ignore',logFd,logFd],env:{...process.env,NODE_OPTIONS:`--max-old-space-size=${process.env.QA_NODE_HEAP||(dev?'384':'256')}`}});
 try{let ready=false;for(let i=0;i<30;i++){await new Promise(r=>setTimeout(r,150));try{const status=execFileSync('curl',['-fsS','--max-time','4','-o','/dev/null','-w','%{http_code}',url],{stdio:['ignore','pipe','ignore']}).toString();if(status==='200'){ready=true;break;}}catch{}}
 if(!ready)throw new Error('Production preview did not answer curl with HTTP 200. Build out/ first.');return await action(url,{stop:async()=>{const exited=once(server,'exit');server.kill();await exited;}});
 }finally{server.kill();closeSync(logFd);}
}
