# HAYAT AI — architecture

## The constraint that shapes everything

The product must be a link that opens on a phone, for anyone, with no server to start.
That rules out FastAPI + Postgres + YOLO-on-GPU for v1 and forces three decisions:

1. **Static hosting** (GitHub Pages, root of the repository, no build step).
2. **Inference in the browser** — the classifier is JavaScript running on the device.
3. **A data layer behind one interface**, so the day a server exists, one file changes.

Everything else follows from those.

## Layers

| Layer | Files | Responsibility |
| --- | --- | --- |
| Presentation | `assets/js/views/*.js`, `assets/js/components.js`, `assets/css/app.css` | Landing, report wizard, map, ops, insights, about. Design tokens and components live in one stylesheet. |
| API boundary | `assets/js/store.js` | The only module that knows where reports come from. `init()` fetches `data/seed.json`; mutations write a versioned overlay to `localStorage` and rebuild the in-memory list. Replace these functions with `fetch('/api/...')` and nothing else changes. |
| AI | `vision.js`, `clip.js`, `priority.js`, `dedupe.js` | Image features and classification, optional zero-shot CLIP, priority scoring, duplicate clustering. |
| Data | `data/seed.json`, `assets/demo/*` | 92 generated reports across 20 Cairo districts, 15 openly licensed photos, 15 photo credits. |
| Analytics | `insights.js` | Weekly series, KPIs, response times, hotspots against baseline, z-score anomalies, hour distribution. |

## Why not a framework

No bundler, no `node_modules`, no build artifact that can drift from the source. The browser
loads ES modules directly, so the code a reviewer reads in the repository is byte-for-byte the
code that runs. The cost is discipline: state lives in `store.js` and views re-render on change
rather than diffing. At this size (six surfaces, ~4k lines) that is cheaper than a framework.

## Data model

```ts
Report {
  id: string                 // HAY-1042
  category: Category         // road_damage | waste | water_leakage | lighting | accessibility
  description: { ar, en }
  lat: number; lng: number
  district_id: string
  photo: string | null       // data URL for user reports, file path for seed reports
  status: Status             // submitted | under_review | assigned | in_progress | resolved | rejected
  created_at, updated_at, resolved_at: ISO string | null
  ai: { engine, confidence, predicted, corrected, corrected_to } | null
  assigned_to: string | null
  anonymous: boolean
  confirmations: number
  history: [{ at, status, by, note }]   // the audit log is a projection of this
  merged_into?: string                  // set when the report is a duplicate of another
}

District { id, name_en, name_ar, lat, lng, population_proxy }
```

The seed's `population_proxy` is the "people affected" input to the priority engine. It is a
demo figure per district, not a census value.

## Vision

`vision.js` draws the image to a 128×128 canvas and reduces it to colour (hue histogram,
saturation/value moments, 4×4 luminance grid), texture (Sobel edge density per cell, horizontal
vs vertical energy) and coverage statistics (dark, bright, specular, green, blue, grey, warm
fractions, colourfulness, hue entropy). Five interpretable scoring functions map those numbers
onto the categories, and a softmax turns the scores into probabilities.

It is fast (~15 ms), offline, and fully inspectable — `lab/eval.html` prints every number it uses.
It is **not** a trained CNN, and the app says so.

`clip.js` loads CLIP ViT-B/32 through transformers.js for a zero-shot second opinion. The
quantised weights are ~150 MB, so it is opt-in and cached by the browser after the first load.

## Priority

`priority.js` — five weighted factors (severity 0.32, people affected 0.20, time unresolved 0.20,
repeat reports nearby 0.14, information confidence 0.14), each normalised to 0–1 and exposed as a
breakdown so a reviewer can see exactly why a report scored what it scored. Severity starts from a
category base and rises with escalation words in the text.

## Duplicates

`dedupe.js` — Arabic-aware normalisation (diacritics stripped, alef/ya/ta-marbuta folded, stop
words removed), Jaccard token similarity, haversine distance, category match and a time decay.
Pairs above a threshold are unioned with a disjoint-set, so a chain of near-identical reports
becomes one cluster instead of N pairs.

## What changes when this gets a server

| Today | With a backend |
| --- | --- |
| `store.js` reads JSON + localStorage | `store.js` calls `/api/reports` with a JWT |
| Role switch in the UI | Roles enforced in the API; the UI just reflects them |
| Photo stored as a data URL in the browser | Upload to object storage, signed URLs, size and MIME checks server-side |
| CLIP optional, client-side | Same model served from an inference endpoint for low-end devices |
| Static audit log in report history | Append-only table with server timestamps |
| No notifications | Queue + email/SMS/push workers reading status transitions |

None of those change a view file.
