# ADR002 — recoverable notebook connection and invalidation

Accepted 2026-11-10. Baseline parity tests prove v1 create/edit/reload, concurrent independent IDs and abort/retry; failing tests prove cached open rejection and closed-handle recovery defects. Browser evidence proves the mounted list misses another tab's committed save.

Retain the IndexedDB v1 database/store and public read/put/delete API. Reset only failed/closed connections; reopen once only when transaction creation fails before any write. Never automatically replay an in-flight write. Resolve writes only at transaction completion; normalize abort errors. Handle blocked/version-change lifecycle without deleting/migrating records.

Notify committed changes using BroadcastChannel where available, with metadata-only storage-event fallback and a focus refresh. Re-read and validate canonical records; generation checks discard stale asynchronous list reads. No saved snapshot or user text crosses the notification channel. Add an honest refresh/retry state for notebook unavailability; analysis/export remain available.

Alternatives rejected: whole-notebook localStorage (nontransactional/memory-heavy), cloud sync (different product/security contract), unconditional write retry (can duplicate committed work). No schema upgrade, destructive migration or paid dependency.
