import assert from 'node:assert/strict';
import { readCitationMetadata } from './citation-metadata.mjs';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { chromium } from 'playwright';
import { unzipSync, strFromU8 } from 'fflate';
import { browserPath, launchBrowser, withPreview } from './qa-runtime.mjs';

const remote = process.argv.includes('--deployed');
const engine = process.env.ENGINE || 'chromium';
const result = { mode: remote ? 'deployed service access' : 'local production build', engine, rounds: [], passed: false };
const dir = process.env.RECOVERY_EVIDENCE_DIR || 'docs/next-phase/reliability/continuation';
const transferDir = await mkdtemp(path.join(os.tmpdir(), 'bus-recovery-inputs-'));
await mkdir(dir, { recursive: true });
const snapshot = JSON.parse(await readFile('public/data/snapshot.json', 'utf8'));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const nav = (p, name) => p.getByRole('navigation').getByRole('button', { name, exact: true }).click();

async function records(page, damaged) {
  // Avoid expanding a multi-megabyte observation array into browser-protocol
  // property descriptors. The complete record still travels and is compared.
  const serialized = await page.evaluate(bad => new Promise((resolve, reject) => {
    const opening = indexedDB.open('bus-dividend-notebook', 1);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction('studies', bad ? 'readwrite' : 'readonly');
      const store = tx.objectStore('studies');
      if (bad) store.put(bad);
      const request = store.getAll();
      tx.oncomplete = () => { db.close(); resolve(JSON.stringify(request.result)); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), damaged);
  return JSON.parse(serialized);
}

async function transfer(p, study) {
  const file = path.join(transferDir, 'study.json');
  await writeFile(file, JSON.stringify(study));
  await p.getByLabel('Import complete audit JSON').setInputFiles(file);
}
async function archive(p) {
  const download = p.waitForEvent('download', { timeout: 65000 });
  await p.getByRole('button', { name: 'Export', exact: true }).click();
  // Observe the application's actual failure before the longer transport timeout.
  const event = await Promise.race([
    download,
    p.locator('#page-error').waitFor({ timeout: 65000 }).then(async () => {
      throw new Error(await p.locator('#page-error').innerText());
    })
  ]);
  const files = unzipSync(await readFile(await event.path()));
  assert.deepEqual(Object.keys(files).sort(), ['report.html','route-comparisons.csv','snapshot.json','study.json']);
  return files;
}
async function run(url, settings) {
  const origin = new URL(url).origin;
  const proxyURL = remote && process.env.HTTPS_PROXY ? new URL(process.env.HTTPS_PROXY) : null;
  const proxy = proxyURL ? { server: proxyURL.protocol + '//' + proxyURL.host, ...(proxyURL.username ? {
    username: decodeURIComponent(proxyURL.username), password: decodeURIComponent(proxyURL.password)
  } : {}) } : undefined;
  const browser = remote ? await chromium.launch({ executablePath: browserPath('chromium'), proxy,
    args: ['--no-sandbox', '--disable-dev-shm-usage'] }) : await launchBrowser(engine);
  result.browserVersion = browser.version();
  async function emptyNotebook() {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', acceptDownloads: true });
    if (remote) await context.route('**/*', async route => {
      if (new URL(route.request().url()).origin !== origin) return route.abort();
      try {
        const response = await route.fetch({ headers: { ...route.request().headers(), 'OAI-Sites-Authorization': 'Bearer ' + settings.token }, maxRedirects: 0, timeout: 45000 });
        if (response.status() >= 300 && response.status() < 400) return await route.abort();
        await route.fulfill({ response });
      } catch { await route.abort().catch(() => {}); }
    });
    const page = await context.newPage();
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 65000 });
    assert.equal(response.status(), 200);
    const asset = (await response.text()).match(/\/_next\/static\/chunks\/app\/page-[\da-f]+\.js/)?.[0];
    assert.ok(asset);
    if (remote) assert.equal(asset, settings.asset);
    result.pageAsset = asset;
    await page.getByLabel('Select study route').waitFor({ timeout: 60000 });
    await nav(page, 'Saved audits');
    assert.equal((await records(page)).length, 0);
    return { context, page };
  }
  try {
    for (let round = 1; round <= 2; round++) {
      const evidence = { round, steps: [] };
      result.rounds.push(evidence);
      const source = await emptyNotebook();
      const route = round === 1 && snapshot.study_routes?.includes('BX20') ? 'BX20' : 'Q44+';
      evidence.route = route;
      const fixture = { id: 'fixture', title: 'Recovery check ' + round, note: 'Synthetic observation.\nSecond line, “quoted”.',
        createdAt: '2026-11-10T12:00:00Z', route, borough: route === 'BX20' ? 'Bronx' : 'Queens',
        config: { window: 6, day: '1', period: 'Peak', method: 'control', control: 'M1', warningDays: 60 },
        costs: { [route]: { annualCost: 38500, note: 'Synthetic assumption for archive parity' } },
        checksum: digest(JSON.stringify(snapshot)), snapshot };
      await transfer(source.page, fixture);
      await source.page.getByRole('heading', { name: fixture.title, exact: true }).waitFor();
      await source.page.reload({ waitUntil: 'domcontentloaded' });
      await source.page.getByLabel('Select study route').waitFor({ timeout: 60000 });
      await nav(source.page, 'Saved audits');
      const first = await archive(source.page);
      const original = JSON.parse(strFromU8(first['study.json']));
      assert.deepEqual({ ...original, id: fixture.id }, fixture);
      assert.equal(digest(first['snapshot.json']), original.checksum);
      evidence.steps.push('Reloaded export; all fields match the fixture');
      await source.context.close();
      const restored = await emptyNotebook();
      await transfer(restored.page, original);
      await restored.page.getByRole('heading', { name: fixture.title, exact: true }).waitFor();
      const [copy] = await records(restored.page);
      assert.notEqual(copy.id, original.id);
      assert.deepEqual({ ...copy, id: original.id }, original);
      await restored.page.getByRole('button', { name: 'Open audit' }).click();
      assert.equal(await restored.page.getByLabel('Select study route').inputValue(), fixture.route);
      assert.equal(await restored.page.getByLabel('Months per window').inputValue(), '6');
      await nav(restored.page, 'Saved audits');
      const again = await archive(restored.page);
      assert.deepEqual(JSON.parse(strFromU8(again['study.json'])), copy);
      evidence.outputSha256 = {};
      for (const name of ['report.html','route-comparisons.csv','snapshot.json']) {
        assert.deepEqual(again[name], first[name]);
        evidence.outputSha256[name] = digest(again[name]);
      }
      await transfer(restored.page, { ...copy, checksum: '0'.repeat(64) });
      await restored.page.getByText(/source fingerprint does not match/i).waitFor();
      assert.deepEqual(await records(restored.page), [copy]);
      await records(restored.page, { id: 'damaged', createdAt: 1 });
      await restored.page.reload();
      await restored.page.getByLabel('Select study route').waitFor();
      await nav(restored.page, 'Saved audits');
      await restored.page.getByText(/1 saved audit could not be verified/).waitFor();
      assert.equal((await records(restored.page)).length, 2);
      assert.equal(await restored.page.locator('.study-card').count(), 1);
      evidence.steps.push('Fresh context restore, fresh ID, exact fields and three byte-identical outputs',
        'Checksum failure retained original; damaged record retained and excluded with notice');
      await restored.context.close();
    }
    if (process.env.RECOVERY_CITATION === '1') {
      const reader = await emptyNotebook();
      await nav(reader.page, 'Overview');
      await reader.page.getByLabel('Select study route').selectOption('BX20');
      await reader.page.evaluate(() => document.fonts.ready);
      const event = reader.page.waitForEvent('download', { timeout: 65000 });
      await reader.page.getByRole('button', { name: 'Download citation image' }).click();
      const file = await event;
      const png = await readFile(await file.path());
      const fields = readCitationMetadata(png);
      const citation = JSON.parse(fields.CitationManifest);
      assert.equal(citation.route,'BX20');
      assert.equal(citation.sourceSha256,digest(JSON.stringify(snapshot)));
      assert.equal(new URL(citation.studyURL).origin,origin);
      assert.equal(fields.Description,citation.caption);
      assert.ok(citation.caption.includes(citation.caveat));
      await writeFile(path.join(dir,'Bx20-citation.png'),png);
      await reader.page.screenshot({path:path.join(dir,'Bx20-reader-390.png'),animations:'disabled'});
      result.citation = { route: citation.route, source: citation.sourceSha256, url: citation.shortURL, pngSHA256: digest(png) };
      await reader.context.close();
    }
    result.passed = true;
  } finally { await browser.close(); }
}
let settings;
try {
  if (remote) {
    const input = createInterface({ input: process.stdin, terminal: false });
    settings = JSON.parse(await input.question('Ready for origin-scoped service access.\n'));
    input.close();
    if (!settings.token || new URL(settings.url).protocol !== 'https:') throw new Error('Missing secure Site access');
    await run(settings.url, settings);
  } else await withPreview(url => run(url));
} catch (error) {
  result.error = String(error.message).replaceAll(settings?.token || 'never-a-token', '[redacted]').slice(0, 1800);
  process.exitCode = 1;
} finally {
  await writeFile(dir + '/' + (remote ? 'deployed' : engine) + '-recovery.json', JSON.stringify(result, null, 2) + '\n');
  await rm(transferDir, { recursive: true, force: true });
  console.log(result);
}
