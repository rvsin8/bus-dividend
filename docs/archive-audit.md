# Check an exported audit without opening the app

A reader can now independently check the CSV in a complete audit archive,
without installing the web application or opening its HTML report.

1. In Bus Dividend, select **Export report → Complete audit archive**.
2. Run this command from the repository root with Python 3.10 or newer:

```sh
python3 scripts/verify-study-archive.py /path/to/export.zip
```

The program returns a JSON receipt and exit code 0 if the checked comparisons
agree. An inconsistent archive returns exit code 1 and a reason. It reads
the ZIP without extracting files or executing report.html.

## What it checks

- Exactly the four expected archive members, bounded sizes, duplicate JSON
  keys, the snapshot's actual SHA-256, and agreement with the snapshot inside
  study.json.
- Source rows with valid ratios and unique canonical monthly strata.
- Full-month windows, warning periods, missing-month exclusions,
  before/after and year-matched calculations, comparison-route exposure,
  user-assumed costs, route filters, and CSV field values.
- Every selected route appears exactly once. Numeric comparisons use independent
  decimal arithmetic, with a relative tolerance of 1e-11 and absolute tolerance
  of 1e-9 for binary floating-point export roundoff.

A consistent result is **not** an agency signature. Anyone who edits the source,
settings and CSV together can make a self-consistent package. This tool does not
check that report.html renders or contains the same numbers; it does not replace
the application's full snapshot importer or verify source authenticity. It does
not establish causal attribution, measured cost-effectiveness, or independent
evidence of field performance. The coverage rule here, as in the app, is complete
months rather than proof of every underlying service stratum being present.

## Reproduce

```sh
python3 -m unittest discover -s scripts -p 'test_*archive*.py' -v
npm ci
node scripts/check-archive-parity.mjs
```

The second test requires Node 24 and the lockfile dependencies; it builds actual
ZIPs using the existing TypeScript exporter, then invokes the independent Python
CLI on each. No browser, credentials, network data refresh, or model training
is required after installing dependencies.

### December 24, 2026 checkpoint

On the pinned main source at `d7e0a8e079fd7d1fe63caa903e382e9c0bd4653b`
with Node 24.24.0 and Python 3.12.16, all 16 focused Python tests passed.
Six authentic exports from the bundled 78-route snapshot covered 406 route
rows (20 fields each), including a filtered borough, comparison-route,
year-matched, weekday and weekend settings. A deliberately changed CSV
fingerprint was rejected. The snapshot SHA-256 was
`20af4df22000f606ee4833d8a32746190e255818730a58b881611cfb829d6f6f`.
The exact exporter, analysis, type and study source files matched their Git
blobs, and fflate 0.8.3 matched the lockfile integrity hash. This is a focused
export test, not a rerun of the full browser, deployment, or published ledger
suite.
