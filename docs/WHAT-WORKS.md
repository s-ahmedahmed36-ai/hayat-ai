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

## Shared backend (live)

Reports now live in Postgres on Supabase (project `rcttskqyygnolyfebvsc`, region eu-central-1) and every visitor reads the same rows:

- Reading is public: a signed-out browser loads the map, the queue and the insights from the database.
- Writing needs an identity. A visitor with no account gets an anonymous Supabase session on first submit, so anyone can report without signing up; the row records their real uid.
- Roles are enforced by row level security, not by the interface. A citizen cannot change a status, assign a crew, or insert a report that is already resolved; measured on the live project, those writes return zero rows or a policy violation while a normal read succeeds.
- The priority score, the status transition rules and the audit trail are computed in the database, so a client cannot invent them.
- Demo rows carry `is_demo = true` and the interface labels them.

## Not built, and why

| Gap | Reason |
| --- | --- |
| Staff accounts | The database enforces the six roles, but there is no admin screen yet for creating a reviewer or a crew account. Until then an operator has to be promoted with one SQL statement. |
| Email or SMS notifications | Nothing sends mail or texts yet; the status change is written and the audit log records it, but nobody is told. |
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
