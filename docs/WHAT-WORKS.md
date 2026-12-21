# What works, what does not

Measured on 21 December 2026 against the live deployment. Numbers here are from real runs, not estimates.

## Measured

| Thing | Result | How it was measured |
| --- | --- | --- |
| Vision Deep (CLIP ViT-B/32, zero-shot) | **13/15 correct (86.7%)** | `lab/clip-eval.html` run in a real Chrome against the 15 labelled photos in `assets/demo/` |
| Vision Lite (feature model, logistic regression) | **3/15 (20%)** leave-one-out | `tools/train_vision.py`, 15 labelled photos, LOO with L2 regularisation |
| Duplicate clusters in the demo data | **7 clusters covering 19 reports** | `dedupe.js` over `data/seed.json` |
| Priority spread over 92 demo reports | 4 critical · 29 high · 37 medium · 22 low | `priority.js` over the seed |
| Median first response | **21.0 h** (p90 36 h, n=73) | report histories in the seed |
| Vision Lite latency | ~15 ms per image, on device | in-browser timing |
| Seed size | 92 reports · 20 districts · 15 photos (3.1 MB) | `tools/make_seed.py` |

The CLIP figure is measured on the same 15 photos the demo displays, so it is a sanity check on the shipped engine, not a benchmark. The 150 MB download was verified end to end in the browser.

## Working today

- Report flow: photo (camera or file), map pin, description with a quality meter, anonymous option, submit.
- Classification on the device with a visible confidence breakdown, and one-tap human correction that becomes the stored label.
- Priority score with the five-factor breakdown shown next to every report.
- Live map: OpenStreetMap tiles, clustering, filters by category, status, priority and a 7/30/90/120-day window, deep links per report.
- Ops centre: KPIs, 14-week trend, category and area breakdowns, status transitions, crew assignment, audit log.
- Role model in the UI: citizen, reviewer, field crew, org admin, super admin, analyst. A citizen opening the ops screen gets an access notice; a reviewer can change status but cannot assign; a field crew can only move work that is already assigned through in-progress to resolved; only an admin assigns. Every change records the acting role in the audit log.
- Duplicate detection with merge, hotspot ranking against a 90-day baseline, weekly anomaly detection, hour-of-day distribution, 120-day time-lapse map.
- Bilingual AR/EN interface with RTL, Arabic-Indic numerals and bilingual report text.
- Persistence in `localStorage`, with a reset in the footer.

## Not built, and why

| Gap | Reason |
| --- | --- |
| Accounts and enforced roles | No server yet. The role switch changes the UI only, and the audit log records whichever role the browser claims. Real enforcement needs the database policies already written in `supabase/schema.sql`; until they are deployed a determined user can edit their own storage. |
| Shared data between devices | Static hosting. Reports you create live in your browser. |
| Notifications (email, SMS, push) | Needs a backend worker reading status transitions. |
| Photo upload storage | Photos stay in the browser as compressed data URLs; seed photos are static files. |
| Predictive forecasting | 92 sample reports cannot support a forecast. The platform detects patterns and anomalies and says so. |
| Accessibility routing | No route graph, so no accessible-path suggestions. |
| Municipal integration | No link to any authority's work-order system; assignment is a field, not a dispatch. |
| Real municipal data | None is used or claimed. All reports are generated sample data. |

## Known rough edges

- Vision Lite is deliberately shipped as a weak fallback and is labelled as such in the UI. Do not treat its answer as a classification.
- The CLIP download is 150 MB. On mobile data the user should be told before it starts; the app offers the choice rather than auto-downloading.
- The map uses OpenStreetMap tiles; at very high traffic the tile policy would need a paid provider.
- Reports created locally are not visible to other visitors of the demo site.
