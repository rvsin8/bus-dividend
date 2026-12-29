# Bus Dividend

> **Current review:** [Route Ledger](https://github.com/rvsin8/bus-dividend/tree/ux/paired-directions-dec21) — documented time-window comparisons with independent data replay; not causal or direction-level evidence. Review commit `a553c277`. This is a separate branch; the default source and any hosted release are not replaced.

<img src="public/bus-editorial.webp" width="200" align="right" alt="Bus Dividend’s illustrated New York bus">

**Did the bus get faster? Start with one route.**

On the M15 SBS, weekday buses averaged **7.63 mph** in March–May 2024 and **7.43 mph** in September–November 2024. The second window was slower. That tells us what happened in those windows, **not** whether the cameras caused it.

I built this because I wanted a reader to be able to click past the headline and see which route, dates, and source rows produced it. Try switching from the before-and-after window to a matched-month comparison. The question stays the same; what you can responsibly say may not.

![M15 SBS dispatch ledger: six included months, three excluded months, weighted miles and hours, and noncausal observed change](docs/figures/m15-dispatch-ledger.svg)

[Read the full accessible data table and reproduce the figure](docs/figures/M15_DISPATCH_LEDGER.md).

![Bus Dividend’s loaded M15 SBS comparison and attribution warning](docs/screenshots/bus-dividend-v13-overview.png)

[Where the numbers come from](SOURCES.md) · [Data inputs](public/data/SOURCES.md) · [Checks and limitations](docs/validation.md)

This is the v13 Next.js source snapshot. The hosted workbench has separate access settings.

## Run

Requires Node 20.9 or newer. The build was checked with Node 24.22.1. Dependencies are locked in package-lock.json.

```bash
npm ci
npm run dev
```

The development adapter in scripts/dev.mjs translates the managed preview's host and port arguments into Next.js CLI arguments. For a production export:

```bash
npm test
npm run build
```

Next.js 16.4.5 App Router exports the app to `out/`. The hosted release serves that build privately. There are no API secrets, paid model dependencies, or invented data endpoints. Notebook and cost assumptions are local to the current browser. Export an archive to keep a copy outside that browser.

## What works

- The bundled snapshot declares 78 distinct route identifiers and source-linked ACE/ABLE dates. Eligible displayed comparisons depend on the selected coverage and analysis settings.
- Borough/search filters, sortable tables, route selection, and interactive monthly speed charts.
- Before/after, matched calendar months from the prior year, and comparison-route sensitivity modes.
- Three-, six-, and twelve-month windows, weekday/weekend strata, peak/off-peak selection, and launch-only versus 60-day warning rules.
- Explicit complete-panel checks and withheld changes when the selected data is incomplete.
- Real segment observations and official timepoint coordinates, with simplified NYC DCP borough context, zoom, route highlighting, and a map dialog.
- A local IndexedDB notebook that saves the complete source snapshot, settings, interpretation, costs, and checksum; opening an audit restores that saved data.
- Refreshing official source data, validated snapshot import, and recovery paths that preserve the previous snapshot on failure.
- CSV results and a ZIP containing an offline HTML report, results, study settings, and the complete data snapshot.
- Optional, explicitly labeled user-entered annual cost scenarios. No verified enforcement costs are supplied.

## Data and provenance

The November 11, 2026 bundled snapshot includes 14,686 monthly speed strata across 78 declared route identifiers, 99 program records (78 ACE and 21 ABLE), and 1,117 segment rows. Monthly speed data runs January 2023 through September 2026. The segment slice is September 2026, Tuesday at 08:00, and is descriptive context rather than the before/after outcome. The cohort was selected before ranking; this is not the full bus network.

Official inputs:

1. [MTA Bus Speeds Beginning 2015](https://data.ny.gov/d/cudb-vcni)
2. [MTA Bus Automated Camera Enforced Routes](https://data.ny.gov/d/ki2b-sg5y)
3. [MTA Bus Route Segment Speeds Beginning 2025](https://data.ny.gov/d/kufs-yh3x)
4. [NYC DCP Borough Boundaries](https://data.cityofnewyork.us/City-Government/Borough-Boundaries/gthc-hcne)

Exact source queries, retrieval time, and source-update timestamps are retained in `public/data/snapshot.json`. The fingerprint in snapshot.sha256 is SHA-256 of the compact UTF-8 JSON bytes. Application exports use the same serialization and identify the snapshot; this is not an agency attestation or digital signature.

Refresh the bundled snapshot with Python 3:

```bash
npm run data:refresh -- --output /tmp/bus-dividend-reviewed.tar.gz
```

The release command stages a clean checkout, checks the source and runs the independent route proof against the built page and its exports. Its output is a new archive outside the checkout. See [the refresh procedure](docs/next-phase/DATA-REFRESH.md) and [the private launch checklist](docs/next-phase/LAUNCH.md).

The ingestion script discovers route IDs, downloads a bounded cohort, fails if a result hits its pagination ceiling, checks duplicate strata, and verifies mileage divided by operating hours against every reported speed. It also downloads the latest available Tuesday 08:00 segment slice. The release wrapper requires valid borough geometry and withholds the archive if that source fails. The app's Sources view can refresh data in the browser; a failed request retains the previous snapshot. A refreshed in-memory snapshot is retained permanently only when explicitly saved or exported.

## Calculations

Window speed equals summed service miles divided by summed operating hours. It is not the arithmetic mean of speeds. Route-median summaries are unweighted medians across eligible routes.

The implementation month is excluded. The default post window starts the full month after launch plus a 60-day warning rule. This is an analytical rule, not a verified first-fine calendar. Before/after uses the full months immediately before launch. Year-matched mode uses the same post-window calendar months one year earlier and rejects a baseline that overlaps launch.

Comparison-route sensitivity subtracts the comparison route's absolute mph change from the study route's mph change, then divides by the study route's baseline speed for the net percentage. It rejects controls with recorded ACE or ABLE exposure by the end of the post window. It does not establish parallel trends, absence of spillovers, or causal attribution.

Cost scenarios annualize observed post-window mileage as `miles × 12 / months`, then compute service-hours as `annual miles × (1 / before mph − 1 / after mph)`. Hours per $1,000 divides those modeled hours by an explicit user-entered annual cost. Negative changes stay negative. This uses the raw route change even when comparison-route mode is selected and is labeled accordingly.

## Known analytical limits

The data does not separately identify ACE, bus-lane, or signal-priority effects. Prior ABLE exposure, seasonality, congestion pricing, service changes, and route changes can confound comparisons. Scheduled-versus-actual runtime and dwell-time decomposition are unavailable in these inputs. Route-level verified intervention costs are unavailable. No revenue projection, cost-effectiveness ranking from verified costs, independent-row confidence interval, or causal policy recommendation is fabricated.

The monthly source transposes the prose descriptions of total mileage and total operating time. The field-value ratio is checked against the reported speed instead of trusting that prose. Imported snapshots are validated before replacing the current source data. All exported user text is escaped; CSV string fields are protected against spreadsheet formulas.

## Verification

```bash
npm run lint
npm run typecheck
npm test
NODE_OPTIONS=--max-old-space-size=320 npm run build
npm run screenshots
npm run test:browser
MEASURE_LABEL=local node scripts/measure.mjs
```

Application and test type graphs are both checked, sequentially, to bound peak memory. Next checks tsconfig.app.json during the build; scripts/typecheck.mjs also checks tsconfig.tests.json. Errors are never ignored. The current suite has 95 calculation, validation, export, persistence, loading and UI tests; no skipped tests. Request failures in tests are explicit injections, not simulated live integrations.

The screenshot runner starts its own static preview, checks HTTP200 with curl, and finds installed/cached browser binaries. Install browsers on a normal host with `npx playwright install --with-deps chromium webkit`. WIDTHS and ENGINES select a focused diagnostic subset; the default is all six widths in both engines. Viewport/full-page images, opening/transition frames, errors and layout probes go into docs/next-phase/screenshots. `BASE_URL` can point to a separately started preview. The browser harness exercises real ZIP/CSV downloads, save/reload/restore, complete-study transfer, failure recovery, keyboard use and axe scans.

Latest measured results, actual screenshot reviews, known infrastructure limits and release provenance are recorded in docs/next-phase/PROGRESS.md and DUE-DILIGENCE.md. Local browser evidence does not establish physical-device, authenticated production, or field-performance results.

## Complete audit handoff

Export report → Complete audit archive downloads a ZIP with report.html, route-comparisons.csv, study.json and snapshot.json. Open report.html without a network connection. On another browser, use Saved audits → Import study JSON and choose the extracted study.json. The importer checks the original SHA-256, settings, route, notes and costs, and assigns a fresh local ID so existing audits are preserved. Open the imported audit to restore its evidence. Sources → Import snapshot JSON replaces only the analysis source, not notes/settings.

Saved audits live in IndexedDB in this browser; each active tab recovers draft text and analysis preferences through sessionStorage, with the existing localStorage keys retained as the latest-browser fallback. There is no cloud notebook sync. A source refresh/import stays in memory until explicitly saved or exported. Unverifiable saved records stay stored and are excluded from the readable list with an unavailable notice. Browser storage can be cleared by the user/browser, so keep exported archives for durable handoff.

## Source layout

- `app/`: Next.js layout, entry point, recovery views, and responsive CSS.
- `components/`: Workbench, charts, map, and DOM interaction tests.
- `lib/`: Pure analysis, validation, offline exports, local notebook storage, and numerical tests.
- `public/data/`: Official-data snapshot, fingerprint, and simplified borough boundaries.
- `scripts/`: Reproducible source ingestion and development CLI adapter.

Application code belongs to Ravneet Singh. Third-party code and official datasets retain their own terms. This is an independent research application, not an MTA or NYC agency product.

## Readability and interaction update

The interface self-hosts Fraunces 600 for page titles and Source Sans 3 400/600/700 for reading and tabular data. All reading labels start at 16px; control targets start at 44px. The reference color palette is retained. Charts support pinned month inspection and an accessible range slider with a text readout. Reset filters preserves saved audits and cost assumptions. Copy view link encodes validated analysis settings in the URL; notes, costs, private snapshots, and access permissions are not shared by that link.

## Interface cleanup

The app uses a single top navigation, short page titles, and text-first actions. Decorative workspace badges, the profile avatar, slogans, repeated uppercase captions, and the footer were removed. Sources and analytical limitations remain available in context and on the Sources page.


## Civic editorial phase

The chart precedes summary metrics on every width. Touch/pointer scrubbing, a keyboard month slider, and previous/next route controls inspect the same source series. The comparison bands resolve in 900ms on first use, stop on input, and skip on return visits or reduced motion. Title and analyst-note drafts recover on this device; save still explicitly writes the full audit to IndexedDB. Modal errors stay inside the focused dialog. Loaded analysis and exports remain available offline; a fresh offline load is not a promised PWA feature.

```bash
npm run lint
npm run typecheck
npm test
NODE_OPTIONS=--max-old-space-size=384 npm run build
npm run preview:production
# In a second terminal on a normal local host:
BASE_URL=http://127.0.0.1:3018 ROUND=review npm run screenshots
BASE_URL=http://127.0.0.1:3018 npm run test:browser
```

The browser harness discovers cached headless-shell/Chromium and WebKit, or accepts PLAYWRIGHT_CHROMIUM_EXECUTABLE / PLAYWRIGHT_WEBKIT_EXECUTABLE. The existing deployment remains owner-private at https://bus-dividend-nyc-ravneet.rvsin8.chatgpt.site/. No new services or secrets are required. Static hosting serves the contents of out/; preserve the existing Site identity and access configuration when publishing through Sites. `npm run preview:production` serves the build at http://127.0.0.1:3018 on a normal local host.

## Evidence plates typography and interaction phase

Fraunces optical600 carries headings and observed speed plates; Source Sans3 carries readable prose, controls and aligned table figures. Both are self-hosted SIL OFL1.1. The optical Latin subset is44,704bytes; the Source Sans Latin variable font is28,872bytes. Full local glyph fallbacks remain. See docs/next-phase/TYPE.md and INTERACTION.md for the derivation, licenses, motion and measured limits.

The existing month inspector now has a fixed readout, exact-observation cursor and interruptible release halo. Pointer, touch and keyboard inspect the same source values; reduced motion skips the pulse. Only the related route inspector transitions. Data, save/transfer/export behavior and the supplied artwork remain intact.

```bash
npm ci
npm run lint
npm run typecheck
npm test
NODE_OPTIONS=--max-old-space-size=256 npm run build
npm run preview:production
# Standalone QA scripts manage a scoped HTTP preview themselves:
ROUND=type-review node scripts/screenshots.mjs
BROWSER_LABEL=type-review-browser node scripts/verify-browser.mjs
node scripts/record-type-motion.mjs
REDUCED=1 node scripts/record-type-motion.mjs
MEASURE_LABEL=type-review node scripts/measure.mjs
# Actual development specimen, static server-rendered proof if dev memory is limited:
node scripts/export-type-proof.mjs
QA_DIRECTORY=docs/next-phase/type-proof node scripts/type-proof.mjs
```

The specimen is development-only and returns notFound in production. This runner cannot start WebKit because libharfbuzz-icu.so.0 is unavailable. Do not interpret the Chromium evidence as physical iPhone/Safari testing. Continuous recordings, exact timestamps, source checks and remaining performance misses are documented in docs/next-phase/TYPE-INTERACTION-REPORT.md.

## Reliability release (2026-11-10)

Active tabs recover their own notes, comparison settings and cost assumptions independently. Newly opened sessions retain the existing browser fallback. Notebook writes resolve on transaction commit, failed/closed connections can recover, and committed changes invalidate other tabs through BroadcastChannel or storage events. The store stays version1; there is no destructive migration or cloud synchronization.

Archives use the same validated JSON/HTML/CSV contract in a short-lived worker. Startup prepares code only (no audit content) so a loaded page can export offline. An unavailable worker gives an explicit retry/CSV/source alternative. Both worker warmup and actual jobs terminate. Sources-only JSON does not promise to retain interpretation or analysis settings.

```bash
npm ci
npm run lint
npm run typecheck
npm test
NODE_OPTIONS=--max-old-space-size=384 npm run build
npm run preview:production
# Separate commands; each lab manages its own scoped production preview:
LAB_LABEL=final node scripts/reliability-load.mjs
LAB_MODE=interaction LAB_LABEL=final node scripts/reliability-lab.mjs
LAB_MODE=memory LAB_LABEL=final LAB_SNAPSHOTS=1 node scripts/reliability-lab.mjs
LAB_LABEL=final node scripts/reliability-recovery.mjs
node scripts/reliability-offline.mjs
ROUND=reliability-final ENGINES=chromium,firefox FRAMES=0 npm run screenshots
```

Install matching browser engines with `npx playwright install --with-deps chromium webkit firefox` on a compatible host. PLAYWRIGHT_DRIVER can select an already-installed matching Playwright module for QA only; it does not alter app dependencies. Browser/device and memory-budget exceptions are documented in DUE-DILIGENCE.md; no production capacity is inferred from lab results.

The recovery script creates only synthetic records in its fresh isolated browser context, exports them, clears that isolated origin, imports and compares all fields. It must never run against a user's existing browser profile. The offline script also stops its owned test server before the first ZIP export.

Deployment uses the existing owner-private Sites project in .openai/hosting.json. From this checkout, run the installed Sites `site-workflow.mjs --project-id <manifest project_id>`, pass a fresh source credential and the prior opening result through hidden stdin, and package out/ with commands already checked. Save/deploy the returned exact commit/archive with `save_version_and_deploy_private`. Roll back/forward with `deploy_private_site_version` and the exact saved-version IDs from `list_site_versions`; no domain or credential change. Service smoke credentials enter scripts/deployed-smoke.mjs through hidden stdin and are restricted to the Site origin. Do not put credentials in arguments, files or browser bundles. Exact version IDs, deployment results and rehearsal evidence are recorded in PROGRESS.md after verification.

### November 11 release checks

After building, run `npm run test:route-proof` and `node scripts/verify-recovery-rounds.mjs`. Repeat with `ENGINE=webkit`. Both commands create isolated test data. The first checks raw M15 SBS miles and hours against the rendered panel and the real ZIP. The second imports into a clean notebook after reloading the original, then compares the restored outputs twice.

Use `QA_PREVIEW_LOG=/tmp/bus-preview.log` to avoid overwriting historical evidence. Point `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to Chromium 141.0.7390.37 for comparable lab measurements. Run `LAB_LABEL=local-check LAB_MODE=interaction node scripts/reliability-lab.mjs`, then `LAB_LABEL=local-check LAB_MODE=memory LAB_EXTEND=1 LAB_SNAPSHOTS=1 node scripts/reliability-lab.mjs`. Add `LAB_SOAK=1` to the extended run for four more settled blocks through cycle 120. Keep raw heap snapshots local. Generate a function-owner summary with `python3 scripts/attribute-heap-code.py docs/next-phase/reliability/local-check`. Run `LAB_LABEL=local-check node scripts/reliability-load.mjs` for five Lighthouse cold/warm pairs.

For a same-origin local rollback, build the original v10 source in a separate checkout, then run `node scripts/rehearse-local-rollback.mjs /absolute/path/to/v10/out`. Release evidence and the next unfinished item are in `docs/next-phase/PROGRESS.md`.

Physical iPhone check after candidate promotion: open the private site in Safari, select Q44 SBS and six-month windows, save an audit with a distinctive note, reload, then export it from Saved audits. In Files tap the ZIP to expand it. In a fresh Safari Private session import the extracted study.json and reopen it. Confirm the route, six-month setting, note and comparison values. Keep existing audits intact.

## Segment run sheet (review)

Open Routes to inspect the currently selected route’s saved MTA timepoint records. The independent two-stop diagrams deliberately do not join gaps into a continuous itinerary. The direction filter and stop-order/speed sorting never merge repeated source rows. Every speed bar starts at 0 mph and shares a ceiling calculated from all the selected route’s observations, including directions hidden by the filter. The adjacent map gives geographic context, not actual road-following geometry or bus-lane boundaries. The slice date, day and hour follow the imported snapshot. The original travel time, speed and trip-count source values remain untouched (speed and travel time display with one-decimal rounding); the monthly comparison, exports and archive verifier are unchanged.

For example, the bundled M15 SBS has nine segment observations, six in direction N and three in direction S. Two direction-N records share reported order 6; each retains its own speed and trip sample. Use `npm test -- components/segment-ledger.test.tsx components/workbench.test.tsx` to replay the filter, sorting and route-switch checks.
