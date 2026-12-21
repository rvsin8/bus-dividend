# ADR003 — archive construction in a short-lived worker

Accepted2026-11-10. Full-workload CPU×4 INP median448ms/worst488ms; attribution repeat480/512ms records462–490ms click processing on the saved-audit Export control. Its synchronous reportZip path serializes the complete source, creates HTML/CSV and compresses it on the main thread. Earlier route-only120ms did not cover this promise.

Move the same validated archive construction into a module Web Worker, used by both current and saved-audit exports. Preserve the archive format and pure reportZip parity tests. Create a worker per job, terminate on result/error/timeout; return a Blob without main-thread compression. Explicitly unavailable worker environments receive a recoverable error, with CSV/source export still available; no fake file or silent blocking fallback. No new dependency, feature flag, backend or schema migration.

Alternatives: deferred setTimeout still blocks a later frame; async compression alone leaves source/HTML generation on the main thread; permanent pool adds lifetime/cache complexity without measured demand. Browser E2E must exercise the real built worker and verify ZIP contents, error/retry and offline operation before approval.

Offline verification found a real regression: worker startup fetched a shared fflate chunk that was not in the loaded page's cache. Load the worker's code once at startup with a data-free warmup message, then terminate it; actual exports still get a short-lived job worker. The real browser test must go offline before the first export, without any diagnostic warmup. No study is sent during preparation and no persistent pool is added.

A single constructor site ensures warmup and export use the identical compiled worker entry URL. The stronger offline test stops the owned server, proves a fetch cannot connect, then requests the first archive. Code preparation runs two animation frames after the loaded content commit, so optional compilation/network preparation follows the initial content paint. This is scheduling of real work, not delayed UI or fabricated loading progress. Cold-load outliers before this scheduling change remain in the lab record.
