import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import {withPreview,launchBrowser} from './qa-runtime.mjs';
const engine=process.env.ENGINE||'chromium';
const dir='docs/next-phase/product';
const result={engine,checks:[],errors:[],axe:[],passed:false};
await mkdir(dir+'/review',{recursive:true});
await withPreview(async base=>{
 const browser=await launchBrowser(engine);
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true,reducedMotion:'reduce'});
  const page=await context.newPage();page.on('pageerror',e=>result.errors.push(e.message));
  await page.goto(base);
  const picker=page.getByLabel('Select study route');
  await picker.waitFor();await page.evaluate(()=>document.fonts.ready);
  await picker.screenshot({path:dir+'/review/'+engine+'-route-picker.png'});
  await picker.selectOption('Q44+');
  await page.locator('.settings-panel>summary').click();
  await page.getByLabel('Months per window').selectOption('6');
  const story=await page.locator('.report-story').innerText();
  assert.match(story,/Q44 SBS weekday buses averaged/);
  await page.getByRole('button',{name:'Copy view link'}).click();
  const link=page.url();
  assert.equal(new URL(link).searchParams.get('months'),'6');
  const other=await browser.newContext({reducedMotion:'reduce'});
  const reader=await other.newPage();await reader.goto(link);
  assert.equal(await reader.getByLabel('Select study route').inputValue(),'Q44+');
  assert.equal(await reader.getByLabel('Months per window').inputValue(),'6');
  assert.equal(await reader.locator('.report-story').innerText(),story);
  const mismatch=new URL(link);mismatch.searchParams.set('source','f'.repeat(64));await reader.goto(mismatch.toString());
  await reader.getByText('This link cited a different data snapshot.',{exact:false}).waitFor();
  await other.close();
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download citation image'}).click()]);
  const png=await readFile(await download.path());assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png.readUInt32BE(16),1200);
  // The actual downloaded card must show its source line and its bottom margin.
  const tail=await page.evaluate(async encoded=>{
    const image=new Image();image.src='data:image/png;base64,'+encoded;await image.decode();
    const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
    const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
    const {data}=ctx.getImageData(64,canvas.height-100,canvas.width-128,100);
    let lastInk=-1;
    for(let row=0;row<100;row++)for(let x=0;x<canvas.width-128;x++){
      if(data[(row*(canvas.width-128)+x)*4]<150){lastInk=row;break;}
    }
    return 99-lastInk;
  },png.toString('base64'));
  assert.ok(tail>=32&&tail<=58,'Source credit must remain fully visible above the bottom margin.');
  await writeFile(dir+'/review/'+engine+'-q44-citation.png',png);
  result.checks.push('Q44 SBS six-month private link round trip in fresh storage','Changed source version warning','Real 1200px route-specific PNG');
  await page.getByRole('link',{name:'How to cite'}).click();await page.getByRole('heading',{name:'How to cite a result'}).waitFor();
  for(const width of [360,390,1440]){
   await page.setViewportSize({width,height:844});await page.goto(new URL('/method/',base).href,{waitUntil:'networkidle'});
   await page.evaluate(()=>document.fonts.ready);
   await page.screenshot({path:dir+'/review/'+engine+'-method-'+width+'.png'});
   const aa=(await new AxeBuilder({page}).analyze()).violations;
   result.axe.push({width,violations:aa.map(v=>v.id)});assert.equal(aa.length,0);
   await page.evaluate(()=>document.documentElement.style.fontSize='200%');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Method reflow at '+width);
   await page.evaluate(()=>document.documentElement.style.fontSize='');
  }
  assert.equal(await page.getByRole('link',{name:'Feedback',exact:true}).count(),0);
  assert.ok(await page.getByRole('link',{name:/source register, queries and checksums/}).isVisible());
  result.checks.push('Method citation, source manifest and feedback hidden until a destination exists','360/390/1440 Method 200% reflow, axe and screenshots');
  await context.close();assert.equal(result.errors.length,0);result.passed=true;
 }catch(e){ result.failure=String(e);process.exitCode=1;}finally{await browser.close();await writeFile(dir+'/'+engine+'-journey.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));}
});
