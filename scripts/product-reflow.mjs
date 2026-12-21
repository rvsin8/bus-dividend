import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {withPreview,launchBrowser} from './qa-runtime.mjs';

const checks=[];
await withPreview(async url=>{
  for(const engine of ['chromium','webkit']){
    const browser=await launchBrowser(engine);
    try{
      const page=await browser.newPage({reducedMotion:'reduce'});
      async function inspect(screen){
        for(const width of [360,390,430,768,1024,1440]){
          await page.setViewportSize({width,height:844});
          const extent=await page.evaluate(async ()=>{
            await document.fonts.ready;
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            return document.documentElement.scrollWidth;
          });
          checks.push({engine,width,screen,extent});
          if(screen==='Sources'&&[360,390].includes(width))
            await page.screenshot({path:'docs/next-phase/product/review/'+engine+'-'+width+'-sources-200.png'});
        }
      }
      await page.goto(url,{waitUntil:'networkidle'});
      await page.getByLabel('Select study route').waitFor();
      await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
      const nav=page.getByRole('navigation',{name:'Main navigation'});
      for(const name of ['Overview','Routes','Saved audits','Sources']){
        await nav.getByRole('button',{name,exact:true}).click();
        await inspect(name);
      }
      await nav.getByRole('button',{name:'Overview',exact:true}).click();
      await page.getByRole('button',{name:'Export report',exact:true}).click();
      await inspect('Export');
      await page.goto(new URL('/method/',url).href,{waitUntil:'networkidle'});
      await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
      await inspect('Method');
    }finally{await browser.close();}
  }
});
const overflow=checks.filter(row=>row.extent>row.width);
await writeFile('docs/next-phase/product/reflow.json',JSON.stringify({checks,overflow},null,2)+'\n');
assert.equal(overflow.length,0,JSON.stringify(overflow));
console.log(checks.length+' screen/width/engine combinations held at 200% text.');
