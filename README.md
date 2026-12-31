# Bus Dividend

A source-linked workbench for evaluating changes in New York City bus speeds around automated camera enforcement. It compares observed periods; it does not estimate a causal enforcement effect.

**M15 SBS, weekdays:** March–May 2024: 7.63 mph. September–November 2024: 7.43 mph (−2.5%). These are weighted service miles / operating hours, not a mean of monthly speeds.

![M15 SBS dispatch ledger: included and excluded months, weighted miles and hours, observed change](docs/figures/m15-dispatch-ledger.svg)

[Figure data, method and reproduction](docs/figures/M15_DISPATCH_LEDGER.md) · [Official data sources](SOURCES.md)

![Archived v13 workbench overview; captured before the December dispatch-ledger update](docs/screenshots/bus-dividend-v13-overview.png)

## Check the published data offline

Run `npm run verify:data` with Python 3.12 and npm. It uses only the Python standard library. The check recomputes the comparison rows from the saved source observations and confirms that the files a reader receives match those pins. To verify a built export, run `python3 scripts/verify-published-ledger.py --data out/data`.

| November 11 edition | Count |
|---|---:|
| Source downloads checked | 90 |
| Route and setting pairs (78 × 216) | 16,848 |
| Complete monthly panels | 10,557 |
| Incomplete panels | 5,355 |
| Year-matched baselines overlapping launch | 936 |

Each pair has 12 published fields. A missing value stays unavailable. The checks catch swapped key order, a stale compressed snapshot, changed source files and missing comparisons replaced with zeros. Use `python3 -B -m unittest discover -s scripts -p 'test*.py'` for the regression suite. These tests establish consistency with the frozen edition. They cannot verify later agency revisions.

## Run

Node 20.9+; locked dependencies.

```sh
npm ci
npm run dev
npm test
npm run build
```

Compare before/after windows, year-matched months and comparison routes. Inspect coverage, segment context, original source records and weighted speeds. Save local audits or export CSV and a complete offline ZIP. The Next.js static build is emitted to `out/`.

The bundled November 11, 2026 snapshot contains 14,686 monthly speed strata, 78 declared route identifiers, 99 program records and 1,117 segment rows. It is a selected cohort, not the whole network.

No verified enforcement costs are supplied. The board does not establish causality, real-time arrivals, scheduled-runtime decomposition or cost-effectiveness. User-entered cost scenarios are labeled assumptions.

[Workbench reference](docs/WORKBENCH.md) · [Validation](docs/validation.md) · [Data provenance](public/data/SOURCES.md) · [Source import](GITHUB_IMPORT.md)

Independent research application, not an MTA or NYC agency product. Third-party code and official datasets retain their own terms.
