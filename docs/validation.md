# Release validation

November 8, 2026.

| Check | Observed result |
| --- | --- |
| Pure analysis, data, and export tests | 20 passed |
| DOM interaction tests | 15 passed |
| Shared-setting validation and URL round-trip tests | 2 passed |
| Real source monthly records | 2,668; mileage / operating hours agrees with every reported speed |
| Official camera-program registry | 99 records; 78 ACE, 21 ABLE |
| Real timepoint observations | 178 rows in the explicitly labeled September 2026 Tuesday 08:00 slice |
| Export fingerprint | Compact snapshot JSON checksum matches the bundled SHA-256 |
| Report archive | HTML, CSV, study JSON, and source JSON validated |
| Production dependency audit | Zero known vulnerabilities in the observed npm audit result |
| Official API browser CORS | Speed and metadata requests return Access-Control-Allow-Origin: * |
| Browser preview | Initial app loaded, but the shared preview switched to a competing project before interaction checks completed |
| Visual and physical-phone validation | Not completed; no claim of universal device compatibility or zero possible errors |

DOM tests run in jsdom using the actual React components, analysis code, exports, and IndexedDB operations through fake-indexeddb. Network calls and the browser download action are isolated. Export archive bytes and source data are separately verified in the Node test suite. They do not constitute full browser end-to-end testing.

The app keeps notebook data in the current browser and provides user-triggered exports. It has no cross-device synchronization, agency data agreement, verified route-level enforcement costs, GTFS schedule join, dwell decomposition, or separate bus-lane/TSP intervention model. These analytical limits are displayed in the app and exported reports.

## Phone screenshot repair

The supplied iPhone screenshot exposed an inherited 34px action-button width with full text labels, slashed metric zeros, and a chart pushed below the summary cards. The responsive actions now use a full-width primary action and two evenly sized secondary actions. Metric numbers use native system numerals. On phone widths the chart precedes summary cards and settings. These are screenshot-grounded repairs; no physical-device or 200% zoom pass is claimed. The ChatGPT Describe edits overlay is browser chrome outside this app.
