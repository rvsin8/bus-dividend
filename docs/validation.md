# Release validation

November 8, 2026 (historical validation of the earlier snapshot; do not interpret the original counts below as the current bundled data).

## Current snapshot inventory (December 22, 2026 check)

The bundled snapshot was retrieved November 11, 2026 02:19:48 UTC; the checked revision was `2f67883ccc62dfb0c1b283a62645f70c5dccbbb1`. Reading the actual JSON gives 78 declared route IDs (all distinct), 14,686 monthly strata (January 2023–September 2026), 99 dated program records (78 ACE, 21 ABLE), and 1,117 September 2026 Tuesday 08:00 segment observations. All monthly rows independently matched `total_mileage / total_operating_time` to their saved `average_speed` and no duplicate month/borough/day-type/trip-type/route/period keys were found. M15+ weekday March–May 2024 (6 strata) yields 7.625240874 mph, and September–November 2024 (6 strata) yields 7.431900727 mph, consistent with the rounded README example. The generated source register reports snapshot fingerprint `20af4df22000f606ee4833d8a32746190e255818730a58b881611cfb829d6f6f`. This was an inventory/arithmetic check, not a fresh app build, browser test, or new live-data refresh.

## November 8 release evidence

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
