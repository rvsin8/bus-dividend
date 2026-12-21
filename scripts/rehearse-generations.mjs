// Rehearse an upgrade, rollback and forward on the same synthetic browser storage.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rename,rm,symlink,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {unzipSync} from 'fflate';
import {withPreview,launchBrowser} from './qa-runtime.mjs';

if (!process.argv[2] || process.env.BASE_URL) throw new Error('Supply the prior export. Only an isolated local origin is supported.');
const prior=path.resolve(process.argv[2]), next=path.resolve(process.argv[3]||'out');
const temp=await mkdtemp(path.join(os.tmpdir(),'bus-generations-'));
const served=path.join(temp,'served');
const proof={environment:'isolated browser, same local origin',stages:[],passed:false};
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const asset=html=>html.match(/\/_next\/static\/chunks\/app\/page-[a-f0-9]+\.js/)?.[0];
const legacy='Legacy Queens comparison', expanded='Full-register Bronx comparison';
try{
  await symlink(prior,served);
  process.env.QA_DIRECTORY=served;
  await withPreview(async url=>{
    const browser=await launchBrowser('chromium');
    try{
      const context=await browser.newContext({acceptDownloads:true,reducedMotion:'reduce'});
      await context.route('**/*',request=>request.continue());
      let page;
      async function show(build,stage){
        if(page) await page.close();
        page=await context.newPage();
        const swap=path.join(temp,'incoming');
        await symlink(build,swap);await rename(swap,served);
        const result=await page.goto(url,{waitUntil:'domcontentloaded'});
        const expected=asset(await readFile(path.join(build,'index.html'),'utf8'));
        assert.ok(expected);assert.equal(asset(await result.text()),expected);
        await page.getByLabel('Select study route').waitFor();
        proof.stages.push({stage,asset:expected});
      }
      const nav=name=>page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
      async function save(route,title){
        await page.getByLabel('Select study route').selectOption(route);
        await page.getByRole('button',{name:'Save audit',exact:true}).click();
        await page.getByLabel('Audit title',{exact:true}).fill(title);
        await page.getByLabel('Analyst note').fill('Isolated note for '+route+'.');
        await page.getByRole('button',{name:'Save audit on this device'}).click();
        await page.getByRole('dialog').waitFor({state:'hidden'});
      }
      async function archive(title){
        const card=page.locator('.study-card').filter({has:page.getByRole('heading',{name:title,exact:true})});
        const download=page.waitForEvent('download',{timeout:65000});
        await card.getByRole('button',{name:'Export',exact:true}).click();
        const files=unzipSync(await readFile(await (await download).path()));
        assert.deepEqual(Object.keys(files).sort(),['report.html','route-comparisons.csv','snapshot.json','study.json']);
        return Object.fromEntries(Object.entries(files).map(([name,bytes])=>[name,digest(bytes)]));
      }
      async function raw(){
        return page.evaluate(async()=>new Promise((resolve,reject)=>{
          const r=indexedDB.open('bus-dividend-notebook',1);
          r.onerror=()=>reject(r.error);
          r.onsuccess=()=>{
            const db=r.result,t=db.transaction('studies'),q=t.objectStore('studies').getAll();
            t.oncomplete=async()=>{
              db.close();
              const rows=await Promise.all(q.result.map(async s=>{
                const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(s)));
                return [s.id,[...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('')];
              }));
              resolve(Object.fromEntries(rows));
            };
          };
        }));
      }
      await show(prior,'v11');
      await save('Q44+',legacy);await nav('Saved audits');
      const old=await archive(legacy), one=await raw();
      assert.equal(Object.keys(one).length,1);
      await show(next,'candidate');
      await nav('Saved audits');
      const upgraded=await archive(legacy);
      assert.equal(upgraded['study.json'],old['study.json']);assert.equal(upgraded['snapshot.json'],old['snapshot.json']);
      assert.deepEqual(await raw(),one);
      await nav('Overview');await save('BX20',expanded);await nav('Saved audits');
      const full=await archive(expanded), two=await raw();
      assert.equal(Object.keys(two).length,2);
      await show(prior,'rollback to v11');await nav('Saved audits');
      assert.deepEqual(await archive(legacy),old);assert.deepEqual(await raw(),two);
      await show(next,'forward to candidate');await nav('Saved audits');
      assert.deepEqual(await archive(legacy),upgraded);assert.deepEqual(await archive(expanded),full);
      assert.deepEqual(await raw(),two);
      Object.assign(proof,{legacyV11:old,legacyCandidate:upgraded,expandedCandidate:full,savedRecordHashes:two,passed:true});
    }finally{await browser.close();}
  });
}catch(error){proof.error=error.message;process.exitCode=1;}
finally{await rm(temp,{recursive:true,force:true});}
await writeFile('docs/next-phase/coverage-phase/qa/rollback.json',JSON.stringify(proof,null,2)+'\n');
console.log(JSON.stringify(proof));
