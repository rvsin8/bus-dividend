import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import {launchBrowser,withPreview} from './qa-runtime.mjs';
const engine=process.env.ENGINE||'chromium', widths=[360,390,430,768,1024,1440];
const dir='docs/next-phase/coverage-phase/qa/layout/'+engine;
await mkdir(dir,{recursive:true});
const results=[],errors=[];
await withPreview(async base=>{
 const browser=await launchBrowser(engine);
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base,{waitUntil:'networkidle'});await page.getByLabel('Select study route').selectOption('BX20');
  async function measure(screen){
   for(const width of widths){
    await page.setViewportSize({width,height:844});
    const row={screen,width};
    for(const scale of ['100%','200%']){
     await page.evaluate(async s=>{document.documentElement.style.fontSize=s;await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));},scale);
     row[scale]=await page.evaluate(()=>({width:innerWidth,content:document.documentElement.scrollWidth}));
     if(scale==='100%'){
      await page.screenshot({path:dir+'/'+width+'-'+screen+'.png',animations:'disabled'});
      row.targets=await page.evaluate(()=>[...document.querySelectorAll('a[href],button,select,summary,input:not([type=hidden]):not([type=file])')].filter(e=>{
       if(e.disabled||e.closest('[inert]'))return false;
       const r=(e.type==='checkbox'?e.closest('label'):e)?.getBoundingClientRect();
       return r&&r.width&&r.height&&(r.width<43.8||r.height<43.8);
      }).map(e=>e.getAttribute('aria-label')||e.textContent.trim().slice(0,70)));
     }
    }
    await page.evaluate(()=>document.documentElement.style.fontSize='');
    if([390,1440].includes(width)){
      const a=await new AxeBuilder({page}).setLegacyMode().withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
      row.violations=a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));
    }
    results.push(row);
    await writeFile(dir+'/results.json',JSON.stringify({engine,results,errors},null,2));
   }
  }
  for(const [label,screen] of [['Overview','overview'],['Routes','routes'],['Saved audits','saved'],['Sources','sources']]){
   await page.getByRole('navigation').getByRole('button',{name:label,exact:true}).click();await measure(screen);
  }
  await page.getByRole('navigation').getByRole('button',{name:'Overview',exact:true}).click();
  await page.getByRole('button',{name:'Export report',exact:true}).click();await measure('export');
  await page.keyboard.press('Escape');await page.goto(new URL('method/',base).href,{waitUntil:'networkidle'});await measure('method');
  assert.deepEqual(errors,[]);
  assert.equal(results.length,36);
  const problems=results.filter(r=>r['100%'].content>r.width||r['200%'].content>r.width||r.violations?.length||r.targets.length);
  assert.deepEqual(problems,[]);
 }finally{await browser.close();}
});
