import {spawnSync} from 'node:child_process';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {browserPath, withPreview} from './qa-runtime.mjs';

const label = process.env.LAB_LABEL || 'baseline';
const directory = `docs/next-phase/reliability/${label}/load`;
const save = (name, data) => writeFile(`${directory}/${name}`, JSON.stringify(data, null, 2));
await mkdir(directory, {recursive: true});

function auditResult(run, cache, lhr) {
  return {
    run, cache,
    LCP: lhr.audits['largest-contentful-paint'].numericValue ?? null,
    CLS: lhr.audits['cumulative-layout-shift'].numericValue ?? null,
    performance: lhr.categories.performance.score,
    accessibility: lhr.categories.accessibility.score,
    auditErrors: Object.entries(lhr.audits).filter(([, audit]) => audit.errorMessage)
      .map(([id, audit]) => ({id, error: audit.errorMessage})),
    runtimeError: lhr.runtimeError ?? null
  };
}

async function measurePair(url, run) {
  const {default: lighthouse} = await import('lighthouse');
  const chromeLauncher = await import('chrome-launcher');
  let chrome;
  const pair = {runs: [], errors: []};
  try {
    chrome = await chromeLauncher.launch({
      chromePath: browserPath('chromium'),
      chromeFlags: ['--headless', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1', '--no-zygote'],
      logLevel: 'error'
    });
    for (const warm of [false, true]) {
      const cache = warm ? 'warm' : 'cold';
      const {lhr} = await lighthouse(url, {
        port: chrome.port, logLevel: 'error', output: 'json',
        onlyCategories: ['performance', 'accessibility'], throttlingMethod: 'simulate',
        disableStorageReset: warm, disableFullPageScreenshot: true
      });
      await writeFile(`${directory}/${run}-${cache}.json`, JSON.stringify(lhr));
      pair.runs.push(auditResult(run, cache, lhr));
      pair.throttling = lhr.configSettings.throttling;
    }
  } catch (error) {
    pair.errors.push({run, error: String(error)});
  } finally {
    if (chrome) await chrome.kill();
  }
  return pair;
}

function loadSummary(runs) {
  const result = {};
  for (const cache of ['cold', 'warm']) {
    const rows = runs.filter(row => row.cache === cache);
    result[cache] = {count: rows.length};
    for (const metric of ['LCP', 'CLS']) {
      const values = rows.map(row => row[metric]).filter(Number.isFinite).sort((a, b) => a - b);
      result[cache][metric] = {
        median: values.length ? values[Math.floor(values.length / 2)] : null,
        worst: values.at(-1) ?? null,
        validRuns: values.length
      };
    }
  }
  return result;
}

const [mode, index] = process.argv.slice(2);
if (mode === '--pair') {
  const run = Number(index);
  if (!process.env.BASE_URL || !Number.isInteger(run) || run < 1 || run > 5) throw new Error('Invalid load-pair invocation.');
  await save(`pair-${run}.json`, await measurePair(process.env.BASE_URL, run));
} else {
  const isolated = mode === '--isolated-pairs';
  if (mode && !isolated) throw new Error('Use --isolated-pairs or omit the option.');
  const report = {
    label, lab: true, route: '/',
    note: 'Entry-route load benchmark. Overview, Routes, Saved audits and Sources are client views. The separate Method page is outside this historical load comparison.',
    setup: {
      configuration: 'Lighthouse default mobile; simulated throttling; isolated Chrome profile per cold/warm pair; warm retains caches after cold navigation',
      diagnosticsProcess: isolated ? 'one Node process per pair' : 'one Node process for five pairs',
      node: process.version
    },
    runs: [], errors: []
  };
  await withPreview(async url => {
    for (let run = 1; run <= 5; run++) {
      let pair;
      if (isolated) {
        const measured = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--pair', String(run)], {
          env: {...process.env, BASE_URL: url}, stdio: 'inherit'
        });
        if (measured.status !== 0) {
          report.errors.push({run, error: measured.error?.message ?? `Pair process exited ${measured.status ?? measured.signal}.`});
        } else {
          pair = JSON.parse(await readFile(`${directory}/pair-${run}.json`, 'utf8'));
        }
      } else {
        pair = await measurePair(url, run);
      }
      if (pair) {
        report.runs.push(...pair.runs);
        report.errors.push(...pair.errors);
        if (pair.throttling) report.setup.throttling = pair.throttling;
      }
      await save('summary.json', report);
    }
  });
  report.summary = loadSummary(report.runs);
  report.passed = report.errors.length === 0 && report.runs.length === 10 &&
    report.runs.every(r => Number.isFinite(r.LCP) && r.LCP < 2500 && Number.isFinite(r.CLS) && r.CLS < 0.1);
  await save('summary.json', report);
  console.log(JSON.stringify({summary: report.summary, errors: report.errors, passed: report.passed}));
  if (!report.passed) process.exitCode = 1;
}
