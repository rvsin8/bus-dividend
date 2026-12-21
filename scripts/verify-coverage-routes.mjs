// Verify bytes downloaded by the browser using the independent official-source Python oracle.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {inflateSync} from 'node:zlib';
import {strFromU8,unzipSync} from 'fflate';
import {launchBrowser,withPreview} from './qa-runtime.mjs';

const dir=process.env.COVERAGE_QA_DIR || 'docs/next-phase/coverage-phase/oracle';
const engine=process.env.ENGINE || 'chromium';
const oracle=JSON.parse(await readFile(process.env.ORACLE_FILE || path.join(dir,'source-oracle.json'),'utf8'));
const routes=process.env.ORACLE_ROUTES ? process.env.ORACLE_ROUTES.split(',') : Object.keys(oracle.routes).sort();
const outcome={engine,sourceSha256:oracle.snapshotSha256,allRouteCount:oracle.comparable.length,routes:{},unavailable:{},passed:false};
const hash=data=>createHash('sha256').update(data).digest('hex');
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const routePicker=p=>p.getByLabel('Select study route');
const nav=(p,name)=>btn(p.getByRole('navigation',{name:'Main navigation'}),name).click();
const numberAttr=value=>value===null || value===''?null:Number(value);
const sign=n=>n===null?'Unavailable':(n>0?'+':'')+n.toFixed(1)+'%';
const overview=p=>nav(p,'Overview');
const expectedFile=path.join(dir,engine+'-routes.json');
const failures=[];
let officialRows;
function indexRows(snapshot) {
  const byMonth=new Map();
  for(const [i,row] of snapshot.speed_rows.entries()) {
    if(row.day_type!=='1')continue;
    const route=row.route_id.toUpperCase().replace(/[- ]/g,'').replace('SBS','+');
    const key=route+'|'+row.month.slice(0,7);
    const indices=byMonth.get(key) || [];
    indices.push(i);byMonth.set(key,indices);
  }
  return byMonth;
}
await mkdir(dir,{recursive:true});
async function checkpoint(){await writeFile(expectedFile,JSON.stringify(outcome,null,2)+'\n');}
async function settings(p) {
  const panel=p.locator('details.settings-panel');
  if(await panel.count() && !(await panel.evaluate(n=>n.open)))await panel.locator('summary').click();
}
async function openPage(context,url) {
  const p=await context.newPage();
  // Observe the actual argument while preserving the browser's native success/permission behavior.
  // WebKit permits the user-initiated write and denies a programmatic read without a paste gesture.
  await p.addInitScript(()=>{
    if(!navigator.clipboard?.writeText)return;
    const original=navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText=async text=>{const result=await original(text);window.__verifiedNativeWrite=text;return result;};
  });
  p.setDefaultTimeout(20000);
  p.on('pageerror',error=>failures.push(error.message));
  const res=await p.goto(url,{waitUntil:'domcontentloaded',timeout:60000});
  assert.equal(res.status(),200);
  const asset=(await res.text()).match(/\/_next\/static\/chunks\/app\/page-[\da-f]+\.js/)?.[0];
  assert.ok(asset,'production page asset');
  if(outcome.asset)assert.equal(asset,outcome.asset);else outcome.asset=asset;
  await routePicker(p).waitFor({timeout:60000});
  return p;
}
async function download(p,action) {
  const [event]=await Promise.all([p.waitForEvent('download',{timeout:65000}),action()]);
  assert.equal(await event.failure(),null,event.suggestedFilename());
  return readFile(await event.path());
}
function pngFields(data) {
  assert.equal(data.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  const fields={};
  for(let start=8;start<data.length;){
    const length=data.readUInt32BE(start),type=data.toString('ascii',start+4,start+8);
    const b=data.subarray(start+8,start+8+length);
    if(type==='IHDR'){assert.equal(b.readUInt32BE(0),1200);assert.ok(b.readUInt32BE(4)>600);}
    if(type==='iTXt'){
      const k=b.indexOf(0),lang=b.indexOf(0,k+3),translated=b.indexOf(0,lang+1);
      assert.ok(k>0 && translated>=lang && lang>=k+3);
      const bytes=b.subarray(translated+1);
      fields[b.toString('ascii',0,k)]=(b[k+1]?inflateSync(bytes):bytes).toString('utf8');
    }
    start+=length+12;
  }
  return fields;
}
function checkWindow(actual,wanted,name,route,rows) {
  assert.deepEqual(actual.months,wanted.months,name+' calendar');
  for(const key of ['speed','miles','hours','rows']){
    const expected=key==='rows' && wanted.speed===null?null:wanted[key];
    assert.equal(actual[key],expected,name+' '+key);
  }
  const indices=wanted.months.flatMap(month=>rows.get(route+'|'+month) || []);
  assert.equal(indices.length,wanted.rows,name+' independent row count');
  assert.deepEqual(actual.sourceRowIndices,indices,name+' exact original source row indices');
}
function checkPNG(bytes,route,method,expected,metadata,source=oracle.snapshotSha256,rows=officialRows){
  const fields=pngFields(bytes),m=JSON.parse(fields.CitationManifest);
  assert.equal(fields.Description,m.caption);
  assert.equal(fields.StudyURL,m.studyURL);
  assert.equal(m.route,route);
  assert.equal(m.method,method);
  assert.equal(m.sourceSha256,source);
  assert.equal(m.event.date,metadata.launch);
  assert.equal(m.event.earlierBusLaneDate,metadata.earlierBusLaneDate);
  assert.equal(m.rawChangePct,expected.rawChangePct);
  assert.equal(m.adjustedChangePct,null);
  assert.equal(m.eligible,expected.rawChangePct!==null);
  for(const key of ['before','after'])checkWindow(m[key],expected[key],route+' '+method+' '+key,route,rows);
  const previous=metadata.previousCalendarContext[method];
  for(const key of ['before','after'])checkWindow(m.sameMonthsLastYear[key],previous[key],route+' previous '+key,route,rows);
  assert.equal(m.sameMonthsLastYear.rawChangePct,previous.rawChangePct);
  const params=new URL(m.studyURL).searchParams;
  for(const [key,wanted] of Object.entries({route,method,months:'3',day:'1',period:'All',warning:'60',source}))assert.equal(params.get(key),wanted,key);
  for(const win of [expected.before,expected.after])if(win.speed!==null && expected.rawChangePct!==null)assert.ok(m.caption.includes(win.speed.toFixed(2)),m.caption);
  assert.match(m.caption,/caus|descriptive|attribut/i);
  assert.ok(m.caption.includes(m.caveat));
  assert.ok(m.throughMonth && m.retrievedAt);
  assert.deepEqual(m.source.map(s=>s.id).sort(),['cudb-vcni','ki2b-sg5y']);
  return m;
}
function verifyCsv(bytes,route,method,expected,sha=oracle.snapshotSha256) {
  const [first,...rest]=bytes.toString('utf8').replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/);
  const cells=line=>[...line.matchAll(/(?:^|,)"((?:[^"]|"")*)"/g)].map(m=>m[1].replaceAll('""','"'));
  const headers=cells(first),values=rest.map(cells).find(row=>row[0]===route);
  assert.ok(values,route+' CSV missing');assert.equal(headers.length,values.length);
  const row=Object.fromEntries(headers.map((k,i)=>[k,values[i]]));
  for(const [key,value] of Object.entries({pre_mph:expected.before.speed,post_mph:expected.after.speed,
    raw_change_pct:expected.rawChangePct,comparison_net_change_pct:null})){
    assert.equal(row[key],value===null?'':String(value),route+' '+method+' CSV '+key);
  }
  assert.equal(row.pre_months,expected.before.months.join(';'));
  assert.equal(row.post_months,expected.after.months.join(';'));
  assert.equal(row.snapshot_sha256,sha);
  return row;
}
async function verifyDOM(p,expected) {
  const panel=p.getByRole('region',{name:'Selected route comparison'});
  const measured=panel.locator('.measured-number');
  assert.deepEqual(await measured.allTextContents(),[expected.before,expected.after].map(w=>w.speed===null?'—':w.speed.toFixed(2)));
  for(const [i,w] of [expected.before,expected.after].entries())assert.equal(numberAttr(await measured.nth(i).getAttribute('data-value')),w.speed);
  const change=panel.locator('.window-change strong');
  assert.equal(await change.innerText(),sign(expected.rawChangePct));
  assert.equal(numberAttr(await change.getAttribute('data-value')),expected.rawChangePct);
}
async function verifyProvenance(p,manifest) {
  const summary=p.locator('summary').filter({hasText:'How this result was calculated'});
  await summary.click();
  const trace=summary.locator('..');
  try {
    await trace.getByRole('heading',{name:'Source edition'}).waitFor();
    const year=trace.locator('summary').filter({hasText:'Same months a year earlier'});
    await year.click();
    const windows=[manifest.before,manifest.after,manifest.sameMonthsLastYear.before,manifest.sameMonthsLastYear.after];
    const rowGroups=trace.locator('summary').filter({hasText:'Source observations'});
    const withRows=windows.filter(w=>w.sourceRowIndices.length);
    assert.equal(await rowGroups.count(),withRows.length);
    for(const [index,w] of withRows.entries()){
      const rows=rowGroups.nth(index);await rows.click();
      const values=await rows.locator('..').locator('ol li').allTextContents();
      assert.equal(values.length,w.sourceRowIndices.length);
      values.forEach((value,i)=>assert.ok(value.includes('speed_rows['+w.sourceRowIndices[i]+']'),value));
    }
    const content=await trace.innerText();
    for(const w of windows)if(w.speed!==null)assert.ok(content.includes(String(w.speed)+' mph'), String(w.speed));
    assert.ok(content.includes(manifest.sourceSha256));
    for(const index of manifest.event.sourceRowIndices)assert.ok(content.includes('events['+index+']'));
    await trace.getByRole('link',{name:'Source files, original queries and checksums'}).waitFor();
  }finally{await summary.click();}
}
async function oneComparison(p,route,method,config) {
  await settings(p);await p.getByLabel('Comparison method').selectOption(method);
  const expected=config[method];
  await verifyDOM(p,expected);
  const bytes=await download(p,()=>btn(p,'Download citation image').click());
  const manifest=checkPNG(bytes,route,method,expected,config);
  await verifyProvenance(p,manifest);
  await btn(p,'Copy caption').click();
  const manual=p.getByLabel('Publication caption');
  const status=p.getByText('Caption copied.',{exact:true});
  await Promise.race([manual.waitFor(),status.waitFor()]);
  const copied=await manual.isVisible()?await manual.inputValue():await p.evaluate(()=>window.__verifiedNativeWrite);
  assert.equal(copied,manifest.caption+'\n'+manifest.studyURL);
  await btn(p,'Export report').click();
  const csv=await download(p,()=>p.getByRole('button',{name:/Route comparison CSV/}).click());
  verifyCsv(csv,route,method,expected);
  await btn(p,'Copy view link').click();
  assert.equal(p.url(),manifest.studyURL);
  assert.ok(manifest.shortURL,'Printable study reference URL missing');
  return {
    receipt:{csvSha256:hash(csv),pngSha256:hash(bytes),captionSha256:hash(manifest.caption),exact:true},
    links:{full:p.url(),printed:manifest.shortURL,story:await p.locator('.report-story').innerText()}
  };
}
async function verifyLinks(makeContext,route,method,expected,links) {
  // The source, full recipient, and printed-link recipient have independent
  // browser storage. Verify them sequentially so an inactive WebKit renderer
  // need not keep the source snapshot and active chart resident while idle.
  for(const url of [links.full,links.printed]){
    const context=await makeContext();
    try{
      const page=await openPage(context,url);
      assert.equal(await routePicker(page).inputValue(),route);
      assert.equal(await page.getByLabel('Comparison method').inputValue(),method);
      await verifyDOM(page,expected);
      assert.equal(await page.locator('.report-story').innerText(),links.story);
    }finally{await context.close();}
  }
}
async function archive(p) {
  const bytes=await download(p,()=>btn(p,'Export').click());
  const files=unzipSync(bytes);
  assert.deepEqual(Object.keys(files).sort(),['report.html','route-comparisons.csv','snapshot.json','study.json']);
  return files;
}
async function importFile(input,name,bytes,confirmed) {
  const temp=await mkdtemp(path.join(tmpdir(),'bus-dividend-proof-'));
  try{
    const file=path.join(temp,name);await writeFile(file,bytes);
    await input.setInputFiles(file);
    // Browser File objects may read their contents after the input event.
    // Preserve the selected file until the app has acknowledged its import.
    await confirmed.waitFor({timeout:65000});
  }finally{await rm(temp,{recursive:true,force:true});}
}
async function recovery(makeContext,p,url,route,config) {
  const title='Isolated release check '+route,note='Weekday comparison, “source rows” checked.';
  await btn(p,'Save audit').click();await p.getByLabel('Audit title').fill(title);await p.getByLabel('Analyst note').fill(note);
  await btn(p,'Save audit on this device').click();await p.getByRole('dialog').waitFor({state:'hidden'});
  await p.reload({waitUntil:'domcontentloaded'});await routePicker(p).waitFor();await nav(p,'Saved audits');
  const original=await archive(p),study=JSON.parse(strFromU8(original['study.json']));
  assert.equal(study.route,route);assert.equal(study.note,note);assert.equal(study.title,title);
  assert.equal(study.config.method,'before_after');assert.equal(study.checksum,oracle.snapshotSha256);
  assert.equal(hash(original['snapshot.json']),oracle.snapshotSha256);
  verifyCsv(Buffer.from(original['route-comparisons.csv']),route,study.config.method,config.before_after);
  await p.context().close();
  const context=await makeContext();
  try{
    const fresh=await openPage(context,url);await nav(fresh,'Saved audits');assert.equal(await fresh.locator('.study-card').count(),0);
    await importFile(fresh.getByLabel('Import complete audit JSON'),'study.json',original['study.json'],
      fresh.getByRole('heading',{name:title,exact:true}));
    const copy=await archive(fresh);
    const restored=JSON.parse(strFromU8(copy['study.json']));
    assert.notEqual(restored.id,study.id);restored.id=study.id;assert.deepEqual(restored,study);
    for(const file of ['report.html','route-comparisons.csv','snapshot.json'])assert.equal(hash(copy[file]),hash(original[file]),file);
    await btn(fresh,'Open audit').click();assert.equal(await routePicker(fresh).inputValue(),route);await verifyDOM(fresh,config.before_after);
    await nav(fresh,'Saved audits');await btn(fresh,'Delete '+title).click();await btn(fresh,'Keep this audit').click();
    assert.equal(await fresh.locator('.study-card').count(),1);
    await btn(fresh,'Delete '+title).click();await btn(fresh,'Delete saved audit').click();await fresh.locator('.study-card').waitFor({state:'hidden'});
  }finally{await context.close();}
  return {reportSha256:hash(original['report.html']),csvSha256:hash(original['route-comparisons.csv']),snapshotSha256:hash(original['snapshot.json']),verified:true};
}
async function controls(p,route,config) {
  await btn(p,'Next study route').click();assert.notEqual(await routePicker(p).inputValue(),route);
  await btn(p,'Previous study route').click();assert.equal(await routePicker(p).inputValue(),route);
  await settings(p);
  await p.getByLabel('Comparison method').selectOption('control');
  await p.getByLabel('Comparison route',{exact:true}).selectOption('M5');
  await p.getByLabel('Warning-window rule').selectOption('0');
  await btn(p,'Weekend').click();await p.getByLabel('Service period').selectOption('Peak');
  assert.equal(await btn(p,'Weekend').getAttribute('aria-pressed'),'true');
  assert.match(await p.locator('.report-story').innerText(),/weekend|no publishable speed comparison/i);
  await p.getByLabel('Service period').selectOption('Off-Peak');
  await p.getByLabel('Months per window').selectOption('6');
  await btn(p,'Weekday').click();await p.getByLabel('Service period').selectOption('All');
  await p.getByLabel('Months per window').selectOption('12');await p.getByLabel('Comparison method').selectOption('year_matched');
  await p.getByLabel('Months per window').selectOption('3');await p.getByLabel('Warning-window rule').selectOption('60');
  await p.getByLabel('Comparison method').selectOption('control');await p.getByLabel('Comparison route',{exact:true}).selectOption('M1');
  await p.getByLabel('Comparison method').selectOption('before_after');await verifyDOM(p,config.before_after);
  await btn(p,'Study windows').click();await p.getByLabel('Start at zero').check();await p.getByLabel('Start at zero').uncheck();
  await btn(p,'All months').click();const slider=p.getByRole('slider',{name:'Inspect chart month'});await slider.focus();await p.keyboard.press('Home');
  await p.keyboard.press('ArrowRight');assert.equal(await slider.inputValue(),'1');
  await btn(p,'Release selection').click();
  await btn(p,'Expand route map').click();const dialog=p.getByRole('dialog');
  await btn(dialog,'Selected route').click();assert.equal(await btn(dialog,'Selected route').getAttribute('aria-pressed'),'true');
  await btn(dialog,'All links').click();await btn(dialog,'Zoom map in').click();await btn(dialog,'Zoom map out').click();await btn(dialog,'Reset map zoom').click();
  await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  const search=p.getByRole('textbox',{name:'Search routes'});
  await search.fill('No route by this name');await p.getByRole('heading',{name:'No matching routes'}).waitFor();await search.fill('');
  for(const name of ['Route','After','Change'])await btn(p.locator('.ranking-table'),name).click();
  await nav(p,'Routes');
  await btn(p,'Add cost assumption').click();await p.getByLabel('Assumed annual enforcement cost (USD)').fill('0');
  await btn(p,'Save scenario assumption').click();await dialog.getByRole('alert').waitFor();
  await p.getByLabel('Assumed annual enforcement cost (USD)').fill('100000');await p.getByLabel('Assumption note',{exact:true}).fill('Isolated QA assumption');
  await btn(p,'Save scenario assumption').click();await dialog.waitFor({state:'hidden'});await btn(p,'Edit cost assumption').click();
  assert.equal(await p.getByLabel('Assumed annual enforcement cost (USD)').inputValue(),'100000');
  await p.keyboard.press('Escape');await btn(p,'Clear cost assumption').click();await btn(p,'Add cost assumption').waitFor();
  await overview(p);await verifyDOM(p,config.before_after);
}
async function checkCoverage(makeContext,url) {
  const c=await makeContext();
  try{
    const p=await openPage(c,url);
    assert.deepEqual(await routePicker(p).locator('option').evaluateAll(nodes=>nodes.map(n=>n.value).sort()),Object.keys(oracle.routes).sort());
    const served=await p.request.get(new URL('/data/snapshot.json',url).href);
    assert.equal(served.status(),200);const bytes=await served.body();assert.equal(hash(bytes),oracle.snapshotSha256);officialRows=indexRows(JSON.parse(bytes));
    await nav(p,'Sources');await p.locator('[data-coverage-route]').first().waitFor({state:'attached'});
    const rows=await p.locator('[data-coverage-route]').evaluateAll(nodes=>nodes.map(n=>({route:n.dataset.coverageRoute,status:n.dataset.status,through:n.dataset.requiredThrough})));
    assert.equal(rows.length,Object.keys(oracle.routes).length);
    for(const row of rows){const expected=oracle.routes[row.route];assert.equal(row.status,expected.coverage,row.route);assert.equal(row.through,expected.requiredThrough,row.route);}
    outcome.coverage=rows;
  }finally{await c.close();}
}
async function partialCase(makeContext,url) {
  const context=await makeContext();
  try{
    const p=await openPage(context,url),route='M15+',meta=oracle.routes[route],target=meta.before_after.after.months.at(-1);
    const snapshot=await (await p.request.get(new URL('/data/snapshot.json',url).href)).json();
    const original=snapshot.speed_rows.length;
    snapshot.speed_rows=snapshot.speed_rows.filter(row=>!(row.route_id===snapshot.route_crosswalk[route] && row.day_type==='1' && row.month.startsWith(target)));
    const removed=original-snapshot.speed_rows.length;assert.ok(removed>0);
    snapshot.validation.mileage_hour_ratio_verified=snapshot.speed_rows.length;snapshot.sources.find(s=>s.id==='cudb-vcni').rows=snapshot.speed_rows.length;
    const bytes=Buffer.from(JSON.stringify(snapshot));
    await nav(p,'Sources');await importFile(p.locator('input[type=file]').first(),'isolated-partial.json',bytes,
      p.getByText(/Snapshot imported. Source data/));
    await overview(p);assert.equal(await routePicker(p).inputValue(),route);
    const expected=structuredClone(meta.before_after);
    Object.assign(expected.after,{rows:expected.after.rows-removed,speed:null,miles:null,hours:null});
    expected.rawChangePct=null;await verifyDOM(p,expected);
    const png=await download(p,()=>btn(p,'Download citation image').click());checkPNG(png,route,'before_after',expected,meta,hash(bytes),indexRows(snapshot));
    await btn(p,'Export report').click();const csv=await download(p,()=>p.getByRole('button',{name:/Route comparison CSV/}).click());
    verifyCsv(csv,route,'before_after',expected,hash(bytes));
    return {route,unavailableMonth:target,removedRows:removed,displayExportAndPNGVerified:true};
  }finally{await context.close();}
}
async function run(url) {
  const staticHash=()=>execFileSync('python3',['scripts/static-fingerprint.py',process.env.QA_DIRECTORY || 'out'],{encoding:'utf8'}).trim();
  if(!process.env.BASE_URL)outcome.staticSHA256=staticHash();
  const batchSize=Number(process.env.ORACLE_BATCH_SIZE || routes.length);
  assert.ok(Number.isInteger(batchSize) && batchSize>0,'Set a positive batch size');
  let completedInProcess=0;
  let browser=await launchBrowser(engine);
  outcome.browserVersion=browser.version();
  const makeContext=()=>browser.newContext({acceptDownloads:true,viewport:{width:1280,height:850},reducedMotion:'reduce',
    ...(engine==='chromium'?{permissions:['clipboard-read','clipboard-write']}: {})});
  try{
    await checkCoverage(makeContext,url);
    if(!process.env.ORACLE_NO_PARTIAL)outcome.partialWindow=await partialCase(makeContext,url);
    if(process.env.ORACLE_RESUME && outcome.staticSHA256) {
      const previous=JSON.parse(await readFile(expectedFile,'utf8'));
      assert.equal(previous.staticSHA256,outcome.staticSHA256,'Resume requires the identical complete static export');
      assert.equal(previous.sourceSha256,outcome.sourceSha256);
      assert.equal(previous.engine,outcome.engine);assert.equal(previous.browserVersion,outcome.browserVersion);
      assert.deepEqual(previous.pageErrors || [],[]);
      for(const group of ['routes','unavailable'])for(const [route,record] of Object.entries(previous[group] || {})){
        if(record.passed)outcome[group][route]=record;
      }
      outcome.previousAttempts=previous.previousAttempts || [];
      if(previous.error)outcome.previousAttempts.push(previous.error.split('\n')[0]);
    }
    await browser.close();
    for(const route of routes){
      if(outcome.routes[route]?.passed || outcome.unavailable[route]?.passed)continue;
      if(completedInProcess>=batchSize)break;
      browser=await launchBrowser(engine);
      const comparison=oracle.routes[route];
      assert.ok(comparison,route+' not in official register');
      const supported=comparison.coverage==='available';
      const store=supported?outcome.routes:outcome.unavailable;
      const c=await makeContext(),record=store[route]={};
      try{
        const p=await openPage(c,url);await routePicker(p).selectOption(route);
        const recipients={};
        for(const method of ['before_after','year_matched']){
          const {receipt,links}=await oneComparison(p,route,method,comparison);
          record[method]=receipt;
          recipients[method]=links;
        }
        if(supported){
          await controls(p,route,comparison);record.controls=true;
          record.recovery=await recovery(makeContext,p,url,route,comparison);
        }else{
          assert.match(await p.locator('.report-story').innerText(),/no publishable speed comparison/i);
          record.reason=comparison.coverage;
        }
        await c.close();
        for(const [method,links] of Object.entries(recipients)){
          await verifyLinks(makeContext,route,method,comparison[method],links);
        }
        assert.deepEqual(failures,[]);record.passed=true;completedInProcess++;
        console.log(engine,route,'verified',(Object.keys(outcome.routes).length+Object.keys(outcome.unavailable).length)+'/'+routes.length);
      }catch(error){record.error=error.stack;throw error;}finally{await c.close();await browser.close();await checkpoint();}
    }
    assert.deepEqual(failures,[]);
    if(outcome.staticSHA256)assert.equal(staticHash(),outcome.staticSHA256,'Static files changed during this run');
    outcome.passed=Object.keys(oracle.routes).every(route=>outcome.routes[route]?.passed || outcome.unavailable[route]?.passed);
  }finally{await browser.close();}
}
try{await withPreview(run);}catch(error){outcome.error=error.stack;console.error(error);process.exitCode=1;}
finally{outcome.pageErrors=failures;await checkpoint();}
