import assert from 'node:assert/strict';
import { readCitationMetadata } from './citation-metadata.mjs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {withPreview,launchBrowser} from './qa-runtime.mjs';

const dir=process.env.CITATION_REVIEW_DIR||'docs/next-phase/coverage-phase/citation';
const route=process.env.CITATION_ROUTE||'BX20';
await mkdir(dir,{recursive:true});
const receipts=[];
await withPreview(async url=>{
  for(const engine of (process.env.ENGINES||'chromium,webkit').split(',')){
    const browser=await launchBrowser(engine);
    try{
      const page=await browser.newPage({acceptDownloads:true,viewport:{width:390,height:844},reducedMotion:'reduce'});
      await page.goto(url,{waitUntil:'networkidle'});
      const picker=page.getByLabel('Select study route');
      await picker.selectOption(route);await page.evaluate(()=>document.fonts.ready);
      await page.screenshot({path:dir+'/'+engine+'-entry-390.png'});
      await page.setViewportSize({width:1440,height:900});
      await page.screenshot({path:dir+'/'+engine+'-entry-1440.png'});
      const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download citation image'}).click()]);
      const raw=await readFile(await download.path());
      const fields=readCitationMetadata(raw);
      const m=JSON.parse(fields.CitationManifest);assert.equal(m.route,route);
      assert.equal(fields.Description,m.caption);assert.equal(fields.StudyURL,m.studyURL);
      assert.ok(m.caption.includes(m.caveat));assert.match(m.sourceSha256,/^[0-9a-f]{64}$/);
      assert.ok(m.before.sourceRowIndices.length && m.after.sourceRowIndices.length);
      await writeFile(dir+'/'+engine+'-'+route+'-download.png',raw);
      await writeFile(dir+'/'+engine+'-'+route+'-manifest.json',JSON.stringify(m,null,2)+'\n');
      const other=await browser.newPage();await other.goto(m.shortURL);
      assert.equal(await other.getByLabel('Select study route').inputValue(),route);
      await other.close();
      const trace=page.getByText('How this result was calculated',{exact:true});
      const archivePath='**/data/source-manifest.json';
      await page.route(archivePath,handler=>handler.abort('failed'));
      await trace.click();
      const rowToggle=page.locator('summary').filter({hasText:/Source observations/}).first();
      await rowToggle.click();
      await page.getByText('speed_rows['+m.before.sourceRowIndices[0]+']',{exact:false}).first().waitFor();
      const retry=page.getByRole('button',{name:'Retry archive index'});
      await retry.waitFor();await page.unroute(archivePath);await retry.click();
      await page.getByRole('link',{name:'Original monthly speed response (gzip)'}).waitFor();
      await page.setViewportSize({width:390,height:844});
      await trace.scrollIntoViewIfNeeded();
      await page.screenshot({path:dir+'/'+engine+'-provenance-390.png'});
      const zoomStyle=await page.addStyleTag({content:'html{font-size:200%!important}'});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Source evidence overflow at 200%');
      await picker.selectOption('M14+');
      await page.getByText('The camera register lists M14 SBS.',{exact:false}).waitFor();
      await picker.selectOption(route);await trace.click();
      await zoomStyle.evaluate(node=>node.remove());
      await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,
        value:{writeText:async()=>{throw new DOMException('Denied test clipboard','NotAllowedError');}}}));
      await page.getByRole('button',{name:'Copy caption'}).click();
      assert.equal(await page.getByLabel('Publication caption').inputValue(),m.caption+'\n'+m.studyURL);
      await page.setContent('<style>*{box-sizing:border-box}html,body{margin:0;background:#fdf8f1}img{display:block;max-width:100%;height:auto}</style><img id="citation">');
      await page.evaluate(async ({encoded,caption})=>{
        const img=document.getElementById('citation');img.alt=caption;img.src='data:image/png;base64,'+encoded;await img.decode();
      },{encoded:raw.toString('base64'),caption:m.caption});
      const image=page.locator('#citation');
      for(const width of [390,1440]){
        await page.setViewportSize({width,height:900});
        await image.screenshot({path:dir+'/'+engine+'-citation-'+width+'.png'});
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      }
      receipts.push({engine,version:browser.version(),route,study:m.studyId,bytes:raw.length,
        imageWidth:raw.readUInt32BE(16),imageHeight:raw.readUInt32BE(20),
        checks:['Downloaded PNG metadata and caption','Source row indices','Short reference opens the route in a fresh page',
          'Denied clipboard falls back to selectable caption','Raw source rows, M14 branch distinction and archive failure/retry','No horizontal overflow in provenance at 200% text','390px and 1440px card and entry captures']});
    }finally{await browser.close();}
  }
});
await writeFile(dir+'/checks.json',JSON.stringify(receipts,null,2)+'\n');
console.log(JSON.stringify(receipts));
