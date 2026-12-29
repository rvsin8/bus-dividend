# M15 SBS dispatch ledger

This original, independent research figure explains the existing README comparison. The perforated tickets encode months, not stops, geography or a verified service schedule. The weekday, both-periods speed is summed service miles divided by summed operating hours: an arithmetic average of the displayed monthly speeds would be incorrect.

Frozen source snapshot: November 11, 2026, SHA-256 `20af4df22000f606ee4833d8a32746190e255818730a58b881611cfb829d6f6f`. Source dataset references: [MTA monthly bus speeds](https://data.ny.gov/d/cudb-vcni) and [MTA camera-enforced routes](https://data.ny.gov/d/ki2b-sg5y).

| Month (2024) | Included in window? | Weekday all-period speed |
|---|---|---:|
| March | Before | 7.74 mph |
| April | Before | 7.64 mph |
| May | Before | 7.50 mph |
| June | No: ACE launch | — |
| July | No: warning rule | — |
| August | No: warning rule | — |
| September | After | 7.20 mph |
| October | After | 7.50 mph |
| November | After | 7.58 mph |

| Window | Service miles | Operating hours | Weighted speed |
|---|---:|---:|---:|
| March–May | 164,668.92 | 21,595.24 | 7.63 mph |
| September–November | 151,891.56 | 20,437.78 | 7.43 mph |

Observed relative change: −2.5%. All six included months have both Peak and Off-Peak SBS weekday strata. The 20 June 2024 ACE date is in the snapshot; prior ABLE is recorded on 7 October 2019. The 60-day warning window rule is analytical rather than an independently verified first-fine date. The comparison establishes no causal enforcement effect, does not isolate confounders, and does not introduce another outcome study.

## Reproduce

From the repository root, using Python 3 and the bundled exact snapshot:

```sh
python3 scripts/render_m15_dispatch.py
python3 -m unittest discover -s scripts -p test_render_m15_dispatch.py -v
```

The source checksum and both period strata per month are required, and the test compares the generated SVG byte-for-byte with the checked-in asset. The SVG uses original vector shapes and standard system fonts; no outside image, official logo or map is incorporated. The private local visual render was inspected using Inkscape. It does not verify the live workbench or mobile browser.
