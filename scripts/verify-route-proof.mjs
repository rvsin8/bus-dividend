// Independent oracle. No imports from the production analysis, export or formatting modules.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';
import { withPreview, launchBrowser } from './qa-runtime.mjs';

const engine = process.env.ENGINE || 'chromium';
const output = process.env.ROUTE_PROOF_DIR || 'docs/next-phase/reliability/continuation';
const source = JSON.parse(await readFile('public/data/snapshot.json', 'utf8'));
const route = 'M15+';
const event = source.events.find(row => row.route === route && row.program === 'ACE');
const launch = new Date(event.implementation_date.slice(0,10) + 'T12:00Z');
const warningEnd = new Date(launch);
warningEnd.setUTCDate(warningEnd.getUTCDate() + 60);
function windowMonths(anchor, offset) {
  return Array.from({length:3}, (_,i) =>
    new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth()+offset+i, 1)).toISOString().slice(0,7));
}
function fromObservations(months) {
  const totals = {miles:0, hours:0, strata:0};
  for (const month of months) {
    const rows = source.speed_rows.filter(row => row.route_id === source.route_crosswalk[route]
      && row.day_type === '1' && row.month.startsWith(month+'-'));
    assert.ok(rows.length);
    totals.miles += rows.reduce((sum, row) => sum + Number(row.total_mileage), 0);
    totals.hours += rows.reduce((sum, row) => sum + Number(row.total_operating_time), 0);
    totals.strata += rows.length;
  }
  return {...totals, months, mph:totals.miles / totals.hours};
}
const before = fromObservations(windowMonths(launch,-3));
const after = fromObservations(windowMonths(warningEnd,1));
const change = 100 * (after.mph - before.mph) / before.mph;
const checksum = createHash('sha256').update(JSON.stringify(source)).digest('hex');
const result = {engine, route, checksum, before, after, change, passed:false};
const signed = n => (n > 0 ? '+' : '') + n.toFixed(1) + '%';
const nav = (page,name) => page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
async function currentArchive(page) {
  await page.getByRole('button',{name:'Export report',exact:true}).click();
  const [download] = await Promise.all([
    page.waitForEvent('download',{timeout:65000}),
    page.getByRole('button',{name:/Complete audit archive/}).click()
  ]);
  const files = unzipSync(await readFile(await download.path()));
  const csv = strFromU8(files['route-comparisons.csv']).split('\r\n');
  // Read the fixed comparison schema, including quoted fields and escaped double quotes.
  const fields = line => [...line.matchAll(/(?:^|,)"((?:[^"]|"")*)"/g)].map(m=>m[1].replaceAll('""','"'));
  const headers = fields(csv[0]);
  const cells = csv.slice(1).map(fields).find(row => row[0] === route);
  assert.equal(cells.length, headers.length);
  return {csv:Object.fromEntries(headers.map((k,i)=>[k,cells[i]])), html:strFromU8(files['report.html'])};
}
await mkdir(output,{recursive:true});
try {
  await withPreview(async url => {
    const browser = await launchBrowser(engine);
    try {
      const page = await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce',acceptDownloads:true});
      await page.goto(url);
      await page.getByLabel('Select study route').waitFor();
      const panel = page.getByRole('region',{name:'Selected route comparison'});
      assert.equal(await page.getByLabel('Select study route').inputValue(),route);
      assert.deepEqual(await panel.locator('.measured-number').allTextContents(),[before.mph.toFixed(2),after.mph.toFixed(2)]);
      assert.equal(await panel.locator('.window-change strong').innerText(),signed(change));
      const latest = source.speed_rows.map(row=>row.month.slice(0,7)).sort().at(-1);
      const label = new Intl.DateTimeFormat('en-US',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(latest+'-01T12:00Z'));
      assert.ok((await page.locator('.chart-caption').innerText()).includes('Data through '+label));
      const retrieval = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(source.retrieved_at));
      await page.getByText('Snapshot retrieved '+retrieval,{exact:true}).waitFor();
      const archive = await currentArchive(page);
      for (const [key, expected] of Object.entries({pre_mph:before.mph, post_mph:after.mph,
        raw_change_pct:change, pre_months:before.months.join(';'), post_months:after.months.join(';'), snapshot_sha256:checksum})) {
        assert.equal(archive.csv[key], String(expected),key);
      }
      const report = await page.evaluate(html => {
        const doc = new DOMParser().parseFromString(html,'text/html');
        return [...doc.querySelectorAll('.comparison strong')].map(node=>node.textContent);
      },archive.html);
      assert.deepEqual(report,[before.mph.toFixed(2)+' mph',after.mph.toFixed(2)+' mph',change.toFixed(2)+'%']);
      assert.match(archive.html,/No causal attribution/);
      assert.match(archive.html,/do not rank verified return on public spending/);
      const incomplete = structuredClone(source);
      incomplete.speed_rows = incomplete.speed_rows.filter(row=>!(row.route_id===source.route_crosswalk[route]
        && row.day_type==='1' && after.months.includes(row.month.slice(0,7))));
      incomplete.validation.mileage_hour_ratio_verified=incomplete.speed_rows.length;
      incomplete.sources.find(s=>s.id==='cudb-vcni').rows=incomplete.speed_rows.length;
      await nav(page,'Sources');
      await page.locator('input[type=file]').first().setInputFiles({name:'missing-window.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(incomplete))});
      await page.getByText(/Snapshot imported. Source data/).waitFor();
      await nav(page,'Routes');
      assert.equal(await panel.locator('.after .measured-number').innerText(),'—');
      assert.equal(await panel.locator('.window-change strong').innerText(),'Unavailable');
      assert.equal(await page.locator('.window-pair p').last().innerText(),'Mileage and operating hours unavailable.');
      const missing = await currentArchive(page);
      assert.equal(missing.csv.post_mph,'');
      assert.equal(missing.csv.raw_change_pct,'');
      assert.equal(missing.csv.modeled_hours_per_1000_usd,'');
      assert.match(missing.html,/after <strong>— mph/);
      result.displayed=[before.mph.toFixed(2),after.mph.toFixed(2),signed(change)];
      result.snapshotRetrieved=source.retrieved_at;
      result.through=latest;
      result.passed=true;
    } finally { await browser.close(); }
  });
} catch(e) { result.error=e.message; process.exitCode=1; }
await writeFile(output+'/'+engine+'-route-proof.json',JSON.stringify(result,null,2)+'\n');
console.log(result);
