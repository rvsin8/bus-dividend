import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {withPreview,launchBrowser} from './qa-runtime.mjs';
import {unzipSync,strFromU8} from 'fflate';
import {gzipSync} from 'node:zlib';
const mode=process.env.LAB_MODE||'memory',label=process.env.LAB_LABEL||'baseline',dir=`docs/next-phase/reliability/${label}`;await mkdir(dir,{recursive:true});
let dataset={source:'external preview'};
if(!process.env.BASE_URL){
  const directory=process.env.QA_MODE==='dev'?'public':process.env.QA_DIRECTORY||'out';
  const bundled=await readFile(path.resolve(directory,'data','snapshot.json'));
  dataset={monthlyRows:JSON.parse(bundled).speed_rows.length,sha256:createHash('sha256').update(bundled).digest('hex')};
}
const soakEnd=Number(process.env.LAB_SOAK_END || 120);
if(![120,200].includes(soakEnd))throw new Error('Use a 120- or 200-cycle workload.');
const result={label,mode,lab:true,startedAt:new Date().toISOString(),profile:{viewport:[390,844],dataset,browser:'Chromium headless',cpu:['interaction','attribution'].includes(mode)?4:1},samples:[],errors:[],failures:[]};
const nav=(p,n)=>p.getByRole('navigation').getByRole('button',{name:n,exact:true}).click();
async function open(p,url){await p.goto(url,{waitUntil:'networkidle'});await p.getByLabel('Select study route').waitFor();await p.evaluate(()=>document.fonts.ready);}
async function cycle(p,i,downloads=true){await nav(p,'Overview');await p.getByLabel('Select study route').selectOption(i%2?'Q44+':'M15+');await p.getByRole('slider',{name:'Inspect chart month'}).focus();await p.keyboard.press('Home');await p.keyboard.press('ArrowRight');await nav(p,'Routes');await nav(p,'Overview');await p.getByRole('button',{name:'Save audit',exact:true}).click();await p.getByLabel('Audit title',{exact:true}).fill(`Isolated lab ${i}`);await p.getByLabel('Analyst note').fill('Synthetic QA record; no personal data.');await p.getByRole('button',{name:'Save audit on this device'}).click();await p.getByRole('dialog').waitFor({state:'hidden'});await nav(p,'Saved audits');if(downloads){const download=p.waitForEvent('download');await p.getByRole('button',{name:'Export',exact:true}).click();const d=await download;const z=unzipSync(await readFile(await d.path()));const study=JSON.parse(strFromU8(z['study.json']));assert.equal(study.title,`Isolated lab ${i}`);}await p.getByRole('button',{name:`Delete Isolated lab ${i}`,exact:true}).click();await p.getByRole('button',{name:'Delete saved audit',exact:true}).last().click();await p.getByRole('dialog').waitFor({state:'hidden'});await nav(p,'Overview');}
await withPreview(async url=>{const browser=await launchBrowser('chromium');result.profile.browserVersion=browser.version();try{const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',acceptDownloads:true});if(process.env.DISABLE_BROADCAST==='1')await context.addInitScript(()=>Object.defineProperty(window,'BroadcastChannel',{value:undefined}));const p=await context.newPage();p.on('pageerror',e=>result.errors.push(e.message));let activeWorkers=0;p.on('worker',w=>{activeWorkers++;w.on('close',()=>activeWorkers--);});
if(mode==='memory'){await open(p,url);await cycle(p,-1);const cdp=await context.newCDPSession(p);await cdp.send('HeapProfiler.enable');const sample=async cycle=>{await cdp.send('HeapProfiler.collectGarbage');await p.waitForTimeout(80);const h=await cdp.send('Runtime.getHeapUsage'),dom=await cdp.send('Memory.getDOMCounters');return {cycle,ms:performance.now()-start,used:h.usedSize,total:h.totalSize,activeWorkers,dom};};const heap=async name=>{const chunks=[];const collect=e=>chunks.push(e.chunk);cdp.on('HeapProfiler.addHeapSnapshotChunk',collect);await cdp.send('HeapProfiler.takeHeapSnapshot',{reportProgress:false});cdp.off('HeapProfiler.addHeapSnapshotChunk',collect);await writeFile(`${dir}/${name}.heapsnapshot.gz`,gzipSync(chunks.join('')));
  // Keep the GC sample accompanying this snapshot even if the runner is interrupted.
  if(process.env.LAB_PERSIST_CHECKPOINTS==='1'){
    const checkpoint=result.soak?.at(-1) ?? result.extension?.samples.at(-1) ?? result.samples.at(-1);
    await writeFile(`${dir}/${name}-checkpoint.json`,JSON.stringify({profile:result.profile,checkpoint},null,2)+'\n');
  }
};const start=performance.now();result.samples.push(await sample(0));if(process.env.LAB_SNAPSHOTS==='1')await heap('start');for(let i=1;i<=20;i++){await cycle(p,i);result.samples.push(await sample(i));}await p.waitForTimeout(31000);result.samples.push(await sample('settled'));if(process.env.LAB_SNAPSHOTS==='1')await heap('end');const a=result.samples[0].used,b=result.samples.at(-1).used;result.retainedGrowth=(b-a)/a;result.observationMs=performance.now()-start;result.passed=result.retainedGrowth<.1&&result.errors.length===0;if(process.env.LAB_EXTEND==='1'){const extraStart=performance.now(),base=result.samples.at(-1).used;result.extension={cycles:20,samples:[]};for(let i=21;i<=40;i++){await cycle(p,i);result.extension.samples.push(await sample(i));}await p.waitForTimeout(31000);result.extension.samples.push(await sample('settled-40'));result.extension.retainedGrowth=(result.extension.samples.at(-1).used-base)/base;result.extension.observationMs=performance.now()-extraStart;if(process.env.LAB_SNAPSHOTS==='1')await heap('late');
  // Optional diagnostic after the unchanged 20- and 40-cycle gates.
  if (process.env.LAB_SOAK === '1') {
    result.soak = [];
    for (let end=60;end<=soakEnd;end+=20) {
      for (let i = end - 19; i <= end; i++) {
        await cycle(p, i);
        await sample(i);
      }
      await p.waitForTimeout(31000);
      result.soak.push(await sample(end));
      if (process.env.LAB_SNAPSHOTS === '1') await heap('cycle-' + end);
    }
    if(soakEnd===200){
      // Read storage only after the final GC measurement and heap snapshot.
      result.remainingStudies=await p.evaluate(()=>new Promise((resolve,reject)=>{
        const connection=indexedDB.open('bus-dividend-notebook');
        connection.onerror=()=>reject(connection.error);
        connection.onsuccess=()=>{
          const db=connection.result;
          const transaction=db.transaction('studies','readonly');
          const count=transaction.objectStore('studies').count();
          transaction.oncomplete=()=>{db.close();resolve(count.result);};
          transaction.onabort=()=>{db.close();reject(transaction.error);};
        };
      }));
    }
  }
}if(!result.passed&&process.env.LAB_SNAPSHOTS!=='1'){const chunks=[];cdp.on('HeapProfiler.addHeapSnapshotChunk',e=>chunks.push(e.chunk));await cdp.send('HeapProfiler.takeHeapSnapshot',{reportProgress:false});await writeFile(`${dir}/retained.heapsnapshot.gz`,gzipSync(chunks.join('')));}}
if(mode==='interaction'||mode==='attribution'){
if(mode==='attribution'){
  await p.addInitScript(()=>{
    const known=new Set(['Overview','Routes','Saved audits','Sources','Save audit','Save audit on this device','Export','Delete saved audit','Select study route','Inspect chart month','Audit title','Analyst note']);
    const events=[];
    const captures=['click','pointerdown','pointerup','keydown','keyup'];
    for(const event of captures){
      addEventListener(event,e=>{
        const control=e.target?.closest?.('button,input,textarea,select');
        if(!control)return;
        const label=control.getAttribute('aria-label')||control.labels?.[0]?.textContent?.trim()||control.textContent?.trim()||'';
        const name=known.has(label)?label:label.startsWith('Delete Isolated lab')?'Delete study':control.tagName;
        events.push({type:e.type,at:e.timeStamp,name});
        if(events.length>300)events.shift();
      },{capture:true,passive:true});
    }
    window.__labTrace=[];
    const observer=new PerformanceObserver(list=>{
      for(const entry of list.getEntries()){
        if(!entry.interactionId)continue;
        const hit=events.findLast(e=>e.type===entry.name&&Math.abs(e.at-entry.startTime)<2.5);
        window.__labTrace.push({at:entry.startTime,name:entry.name,action:hit?.name||'unresolved',duration:entry.duration,processing:entry.processingEnd-entry.processingStart,inputDelay:entry.processingStart-entry.startTime});
      }
    });
    observer.observe({type:'event',buffered:true,durationThreshold:16});
    window.__labFrames=[];
    const frames=new PerformanceObserver(list=>{
      for(const frame of list.getEntries())window.__labFrames.push({
        at:frame.startTime,duration:frame.duration,firstUIEvent:frame.firstUIEventTimestamp,layoutAt:frame.styleAndLayoutStart,
        scripts:frame.scripts.map(script=>({at:script.startTime,duration:script.duration,layout:script.forcedStyleAndLayoutDuration,
          file:script.sourceURL.split('/').at(-1)?.split('?')[0],name:script.sourceFunctionName,invoker:script.invokerType}))
      });
    });
    frames.observe({type:'long-animation-frame',buffered:true});
  });
}
await p.addInitScript({content:await readFile('scripts/vendor/web-vitals.iife.js','utf8')+';window.__labVitals={};const record=m=>window.__labVitals[m.name]=m.value;webVitals.onINP(m=>{record(m);window.__labVitals.events=m.entries.map(e=>({name:e.name,duration:e.duration,processing:e.processingEnd-e.processingStart,tag:e.target?.tagName,class:e.target?.className,control:e.target?.closest("nav")?e.target.textContent?.trim():e.target?.getAttribute("aria-label")}));},{reportAllChanges:true});webVitals.onLCP(record,{reportAllChanges:true});webVitals.onCLS(record,{reportAllChanges:true});'});const cdp=await context.newCDPSession(p);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});for(let i=0;i<(mode==='attribution'?1:5);i++){await open(p,url);await cycle(p,i);await p.waitForTimeout(300);await nav(p,'Sources');await nav(p,'Overview');await p.waitForTimeout(300);result.samples.push({run:i+1,...await p.evaluate(()=>window.__labVitals),...(mode==='attribution'?{actions:await p.evaluate(()=>window.__labTrace),frames:await p.evaluate(()=>window.__labFrames)}:{})});}const v=result.samples.map(s=>s.INP).sort((a,b)=>a-b);if(mode==='attribution'){
  result.note='One instrumented journey to identify expensive interactions. The release INP gate requires five uninstrumented journeys.';
  result.passed=v.length===1&&Number.isFinite(v[0])&&result.errors.length===0;
}else{
  result.medianINP=v[2];result.worstINP=v.at(-1);result.passed=v.length===5&&v.every(x=>Number.isFinite(x)&&x<200)&&result.errors.length===0;
}}
if(mode==='storage'){await p.addInitScript(()=>{const original=indexedDB.open.bind(indexedDB);let fail=true;indexedDB.open=function(...args){if(fail&&args[0]==='bus-dividend-notebook'){fail=false;throw new DOMException('Injected transient open failure','UnknownError');}return original(...args);};});await open(p,url);await nav(p,'Saved audits');await p.getByText(/The local notebook is unavailable/).waitFor();await p.screenshot({path:`${dir}/notebook-unavailable.png`});await p.getByRole('button',{name:'Refresh saved audits'}).click();await p.getByText(/The local notebook is unavailable/).waitFor({state:'hidden'});await p.evaluate(()=>{const original=IDBObjectStore.prototype.put;let fail=true;IDBObjectStore.prototype.put=function(...args){if(fail){fail=false;throw new DOMException('Injected storage quota failure','QuotaExceededError');}return original.apply(this,args);};});await p.getByRole('button',{name:'Save current audit'}).click();await p.getByLabel('Audit title',{exact:true}).fill('Isolated retry audit');await p.getByLabel('Analyst note').fill('Synthetic retry fixture.');await p.getByRole('button',{name:'Save audit on this device'}).click();await p.getByRole('dialog').getByRole('alert').waitFor();await p.screenshot({path:`${dir}/save-failure.png`});assert.equal(await p.getByLabel('Analyst note').inputValue(),'Synthetic retry fixture.');await p.getByRole('button',{name:'Save audit on this device'}).click();await p.getByRole('dialog').waitFor({state:'hidden'});await p.getByRole('heading',{name:'Isolated retry audit',exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:'Open audit',exact:true}).count(),1);const b=await context.newPage();await open(b,url);await nav(b,'Saved audits');await b.getByRole('heading',{name:'Isolated retry audit',exact:true}).waitFor();await p.getByRole('button',{name:'Delete Isolated retry audit',exact:true}).click();await p.getByRole('button',{name:'Delete saved audit',exact:true}).click();await p.getByRole('dialog').waitFor({state:'hidden'});await b.getByRole('heading',{name:'Isolated retry audit',exact:true}).waitFor({state:'hidden'});result.passed=true;result.checks=['Transient open error and real retry','Quota failure retains dialog writing; retry creates one audit','Committed delete propagates to another tab'];}
if(mode==='cold'){await open(p,url);await p.screenshot({path:`${dir}/390-entry.png`});const b=await context.newPage();await open(b,url);for(const [tab,months,cost]of [[p,'6','100000'],[b,'12','200000']]){await tab.locator('.settings-panel>summary').click();await tab.getByLabel('Months per window').selectOption(months);await nav(tab,'Routes');await tab.getByRole('button',{name:'Add cost assumption'}).click();await tab.getByLabel('Assumed annual enforcement cost (USD)').fill(cost);await tab.getByRole('button',{name:'Save scenario assumption'}).click();await nav(tab,'Overview');}await p.getByRole('button',{name:'Save audit',exact:true}).click();await p.getByLabel('Analyst note').fill('Tab A independent draft');await b.getByRole('button',{name:'Save audit',exact:true}).click();await b.getByLabel('Analyst note').fill('Tab B independent draft');await p.reload({waitUntil:'networkidle'});await p.getByRole('button',{name:'Save audit',exact:true}).click();result.draftAAfterReload=await p.getByLabel('Analyst note').inputValue();result.monthsAAfterReload=await p.getByLabel('Months per window').inputValue();result.costAAfterReload=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('bus-dividend-prefs')||localStorage.getItem('bus-dividend-prefs')).costs['M15+'].annualCost);await p.getByRole('button',{name:'Close dialog'}).click();await b.getByLabel('Audit title',{exact:true}).fill('Saved in tab B');await b.getByRole('button',{name:'Save audit on this device'}).click();await b.getByRole('dialog').waitFor({state:'hidden'});await nav(p,'Saved audits');await p.waitForTimeout(1000);result.crossTabRecordVisible=await p.getByRole('heading',{name:'Saved in tab B',exact:true}).count()===1;await p.screenshot({path:`${dir}/390-cross-tab.png`});const desktop=await context.newPage({viewport:{width:1440,height:900}}).catch(()=>null);if(desktop){await desktop.setViewportSize({width:1440,height:900});await open(desktop,url);await desktop.screenshot({path:`${dir}/1440-entry.png`});}result.r1Passed=result.draftAAfterReload==='Tab A independent draft'&&result.monthsAAfterReload==='6'&&result.costAAfterReload===100000;result.passed=result.r1Passed&&result.crossTabRecordVisible;}
await context.close();}catch(e){result.failures.push(e.stack||String(e));result.passed=false;for(const [i,page]of browser.contexts().flatMap(c=>c.pages()).entries())await page.screenshot({path:`${dir}/${mode}-failure-${i}.png`}).catch(()=>{});}finally{await browser.close();}});
result.finishedAt=new Date().toISOString();await writeFile(`${dir}/${mode}.json`,JSON.stringify(result,null,2));console.log(JSON.stringify(result));if(!result.passed)process.exitCode=1;
