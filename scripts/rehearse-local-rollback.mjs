// Exercise two real static exports under one origin, isolated from production.
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { withPreview, launchBrowser } from './qa-runtime.mjs';

if (!process.argv[2] || process.env.BASE_URL) throw new Error('Supply the prior static export and use a local origin.');
const previous = path.resolve(process.argv[2]), candidate = path.resolve('out');
const root = await mkdtemp(path.join(os.tmpdir(),'bus-rollback-'));
const served = path.join(root,'served');
const report = {environment:'local, isolated storage', stages:[], passed:false};
function asset(html) {
  const match = html.match(/\/_next\/static\/chunks\/app\/page-[a-f0-9]+\.js/);
  assert.ok(match, 'Expected the compiled page asset in the HTML');
  return match[0];
}
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
try {
  const oldAsset = asset(await readFile(path.join(previous,'index.html'),'utf8'));
  const newAsset = asset(await readFile(path.join(candidate,'index.html'),'utf8'));
  assert.notEqual(oldAsset,newAsset);
  await symlink(candidate,served);
  process.env.QA_DIRECTORY=served;
  await withPreview(async url=>{
    const browser=await launchBrowser('chromium');
    try {
      const context=await browser.newContext({acceptDownloads:true,reducedMotion:'reduce', viewport:{width:390,height:844}});
      await context.route('**/*',r=>r.continue()); // Fresh network documents at every swap.
      const page=await context.newPage();
      let original;
      for(const [stage, build, expected] of [['candidate',candidate,newAsset],['rollback',previous,oldAsset],['forward',candidate,newAsset]]){
        if(stage!=='candidate'){
          const swap=path.join(root,'incoming');
          await symlink(build,swap);
          await rename(swap,served);
        }
        const document=await page.goto(url);
        assert.equal(asset(await document.text()),expected);
        await page.getByLabel('Select study route').waitFor();
        if(stage==='candidate'){
          await page.getByLabel('Select study route').selectOption('Q44+');
          await page.getByRole('button',{name:'Save audit',exact:true}).click();
          await page.getByLabel('Audit title',{exact:true}).fill('Isolated rollback check');
          await page.getByLabel('Analyst note').fill('Observed route speeds from the retained source.');
          await page.getByRole('button',{name:'Save audit on this device'}).click();
          await page.getByRole('dialog').waitFor({state:'hidden'});
        }
        await page.getByRole('navigation').getByRole('button',{name:'Saved audits'}).click();
        await page.getByRole('heading',{name:'Isolated rollback check'}).waitFor();
        const [download] = await Promise.all([page.waitForEvent('download',{timeout:65000}),page.getByRole('button',{name:'Export',exact:true}).click()]);
        const files = unzipSync(await readFile(await download.path()));
        const hashes=Object.fromEntries(Object.entries(files).map(([name,bytes])=>[name,digest(bytes)]));
        assert.deepEqual(Object.keys(hashes).sort(),['report.html','route-comparisons.csv','snapshot.json','study.json']);
        if(original) assert.deepEqual(hashes,original); else original=hashes;
        report.stages.push({stage,asset:expected,hashes});
      }
      report.passed=true;
    } finally {await browser.close();}
  });
} catch(e) {report.error=e.message;process.exitCode=1;}
finally {await rm(root,{recursive:true,force:true});}
await writeFile('docs/next-phase/reliability/continuation/local-rollback.json',JSON.stringify(report,null,2)+'\n');
console.log(report);
