# Editorial reference integration

## Scope
The supplied `Bus_Dividend_Editorial_1200x630.png` is used unchanged at `/og.png` for the Overview introduction and existing Open Graph/Twitter image metadata. This is an illustration integration, not a new chart or analytical finding.

The introduction retains the current heading, explanatory copy and real actions. Desktop uses the full 40:21 artwork; narrow screens use its centered square crop. Explicit image dimensions and reserved layout space avoid image-driven layout shift. The decorative image has empty alternative text and is excluded from the accessibility tree. Social metadata describes the bus and schematic comparison windows without claiming a measured outcome.

## Preservation
Base: `07e76b639e55aaf6d4053eacf32ed9f92794fb9b` (existing Site version 7).
The data snapshot, analysis, exports, notebook persistence and share-link implementations are unchanged. Current design tokens and private Site access are retained.

## Validation
- Original and deployed-build PNG bytes match SHA-256 `259d8ea200ba0d2618cf75ecf505f40052351eebb7f737444fdfc9255a1b05cf`; dimensions are 1200 × 630.
- Full artwork and central 630 × 630 crop were inspected. The complete bus, mirrors and wheels remain visible; comparison windows remain recognizable.
- All 64 Vitest tests passed, including the new artwork regression test and existing data, notebook, export, recovery and interaction tests.
- Application and test TypeScript checks passed; production static build passed.
- Browser visual review covered the desktop (1180px browser viewport) and narrow 390px/320px frames. These frames reserve scrollbar space, leaving 375px/305px content widths. No horizontal document overflow was measured; artwork and comparison remain separate. A 200% text check also showed no horizontal document overflow.
- Browser checks exercised route selection, chart scope and zero baseline, copy-view-link, save/reopen audit, source links, and real archive download. The downloaded ZIP passed integrity validation, preserved the QA title/note and Q44+ selection, contained 2,668 source rows and included report.html.
- Generated HTML contains the absolute image URL, PNG type, 1200 × 630 dimensions and neutral image description. The build asset matches the original bytes.
- The temporary responsive QA wrapper is excluded from source and deployment. No QA records or modified source data are bundled.

## Limits
A social network has not fetched this private Site's preview. The audience was not broadened to expose its image. Browser review used the managed development preview; the deployment archive comes from the validated production build. Full pre-existing browser automation scripts were not rerun; the focused browser journey and all existing unit/interaction tests were run.
