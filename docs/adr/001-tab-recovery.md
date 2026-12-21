# ADR001 — active-tab recovery plus browser fallback

Status: accepted, 2026-11-10. Baseline `reliability/baseline/cold.json` proves tab A reloads tab B's writing. Current browser-wide keys also store settings/costs. Keeping a single key loses independent active work; session-only storage would remove existing browser-restart fallback; an unbounded permanent draft registry would need new recovery UI/retention policy.

Keep existing browser-wide keys as the latest browser fallback and add same-key sessionStorage overrides per tab. Read tab override first, then legacy browser fallback. Write both independently and report partial/unavailable recovery honestly. Opening a new tab may inherit the latest browser draft; active tabs reload their own writing/settings. Closing all tabs still recovers the latest browser fallback, not a cloud or multi-draft notebook. Explicit Save/export remains the durable artifact. No keys or user data deleted; old v9 records and drafts stay readable.

Consequences: no version migration or new production dependency; shared browser preferences remain a fallback, not collaboration. Duplicated tabs can start with the same draft but diverge independently. Browser APIs can fail independently, covered by tests.
