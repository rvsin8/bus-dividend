import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {withPreview,launchBrowser} from './qa-runtime.mjs';
const dir='docs/next-phase/coverage-phase/qa';
const engine=process.env.ENGINE||'chromium';
await mkdir(dir,{recursive:true});
await withPreview(async url=>{
 const browser=await launchBrowser(engine);
 try{
  const context=await browser.newContext({serviceWorkers:'block'});
  const page=await context.newPage();
  const workerURL=page.waitForEvent('worker').then(worker=>worker.url());
  await page.goto(url);await page.getByLabel('Select study route').selectOption('BX20');
  const actualWorker=await workerURL;
  // Inject a real transaction abort into the isolated worker. Only this browser
  // context sees the modified script, and only the writes inside its first save.
  await context.route(actualWorker,async route=>{
    const response=await route.fetch();
    assert.equal(response.status(),200);
    await route.fulfill({response,body:`const realPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args){const request=realPut.apply(this,args);this.transaction.abort();return request;};\n`+await response.text()});
  });
  await page.getByRole('button',{name:'Save audit',exact:true}).click();
  await page.getByLabel('Audit title',{exact:true}).fill('Isolated transaction proof');
  await page.getByLabel('Analyst note').fill('Keep these exact words.');
  const save=page.getByRole('button',{name:'Save audit on this device'});
  await save.click();
  await page.getByRole('dialog').getByRole('alert').waitFor();
  async function records(){return page.evaluate(()=>new Promise((resolve,reject)=>{
    const q=indexedDB.open('bus-dividend-notebook',1);q.onerror=()=>reject(q.error);
    q.onsuccess=()=>{const db=q.result,t=db.transaction('studies'),r=t.objectStore('studies').getAll();t.oncomplete=()=>{db.close();resolve(r.result.map(s=>({title:s.title,note:s.note,route:s.route})));};};
  }));}
  assert.deepEqual(await records(),[]);
  assert.equal(await page.getByLabel('Analyst note').inputValue(),'Keep these exact words.');
  await context.unroute(actualWorker);await save.click();await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.reload();await page.getByLabel('Select study route').waitFor();
  const expected=[{title:'Isolated transaction proof',note:'Keep these exact words.',route:'BX20'}];
  assert.deepEqual(await records(),expected);
  await page.getByRole('navigation').getByRole('button',{name:'Saved audits'}).click();
  await page.getByRole('button',{name:'Open audit'}).click();assert.equal(await page.getByLabel('Select study route').inputValue(),'BX20');
  await writeFile(dir+'/'+engine+'-save-transaction.json',JSON.stringify({engine,passed:true,afterAbort:0,afterRetryAndReload:1,worker:new URL(actualWorker).pathname,restored:expected[0]},null,2));
 }finally{await browser.close();}
});
