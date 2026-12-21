# HAYAT AI

**Technology That Makes Life Better.**

A civic issue-reporting platform: photograph a street problem, let the browser classify it, score how urgent it is, put it on a live map, and follow it until it is fixed.

Live: **https://s-ahmedahmed36-ai.github.io/hayat-ai/**

> Demo build. Every report in the app is generated sample data placed near real Cairo district centres. No municipal record is represented.

---

## What it does

| Surface | What you can do |
| --- | --- |
| **Report** | Add a photo, drop a pin, describe the problem, send it. The photo is classified on the device and you can correct the result before submitting. |
| **Live map** | Every report on a real map, clustered, filtered by category, status, priority and time window. Each report has a deep link. |
| **Ops centre** | KPIs, 14-week trend, category and area breakdowns, status changes, crew assignment, audit log. |
| **Insights** | Duplicate clusters with merge, repeat areas against a 90-day baseline, weekly anomalies, response-time distribution, a 120-day time-lapse map. |
| **Assistant** | Arabic and English answers about how to report, a specific report's state, and what is near you. It reads the data; it does not invent it. |

Everything is bilingual (Arabic / English) with a real RTL layout, and every action persists in the browser.

## Why it is built this way

The requirement that shaped every decision: **it has to be a link he can open on a phone and send to anyone.** No local server, no `pip install`.

So the whole product is a static site:

- **Classification runs in the browser.** CLIP ViT-B/32 zero-shot through transformers.js: a one-time ~150 MB download, then local inference with no upload. Measured **13/15 correct (86.7%)** on the 15 labelled demo photos. A tiny feature model ("Vision Lite", ~15 ms, offline, 3/15) is kept as a clearly labelled fallback.
- **The data layer is one file.** `assets/js/store.js` is the only module that knows where reports come from. Today: a JSON seed plus a versioned localStorage overlay. Tomorrow: the same interface against an API.
- **No framework, no build step.** ES modules served straight from the repository, so what you read is what runs. Leaflet and CARTO provide the map; fonts come from Google Fonts; nothing else is loaded.
- **The map is real.** OpenStreetMap data, CARTO basemaps, real Cairo coordinates, custom grid clustering.

## Priority engine

Not every report deserves the same attention. Each report gets a 0–100 score from five weighted factors, and the app shows the same breakdown a reviewer would need to argue with it:

| Factor | Weight | Source |
| --- | --- | --- |
| Severity | 0.32 | category base + escalation words in the text (hazard, exposed cable, school, wheelchair…) |
| People affected | 0.20 | population proxy of the nearest district |
| Time unresolved | 0.20 | days open, capped at 30 |
| Repeat reports nearby | 0.14 | duplicates within 150 m in the same category |
| Information confidence | 0.14 | model confidence, or 1.0 once a human corrected the category |

Score ≥ 78 critical, ≥ 64 high, ≥ 46 medium, otherwise low.

## Duplicate detection

Geographic distance, category, text similarity after Arabic normalisation (diacritics, alef/ya/ta-marbuta folding, stop words) and a time window. Pairs above a threshold are unioned into clusters; the oldest report becomes the lead and the rest can be merged into it, which closes them as duplicates and keeps one work order.

## Architecture

```
Presentation   assets/js/views/*        landing, report wizard, map, ops, insights, about
API boundary   assets/js/store.js       the only module that knows where data lives
AI             vision.js · clip.js · priority.js · dedupe.js
Data           data/seed.json + localStorage overlay (versioned)
Analytics      assets/js/insights.js    KPIs, trends, hotspots, anomalies
```

Full write-up: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). What works and what does not: [`docs/WHAT-WORKS.md`](docs/WHAT-WORKS.md).

## Run it locally

```bash
python3 -m http.server 8080     # any static server works
# open http://localhost:8080
```

Regenerate the demo data (deterministic, seeded RNG) or retrain the fallback classifier:

```bash
python3 tools/make_seed.py
python3 tools/train_vision.py
```

Measure the classifiers yourself, in a real browser, on the photos in this repository:

- `lab/clip-eval.html` — CLIP zero-shot, prints per-image results
- `lab/eval.html` — Vision Lite, prints accuracy and a confusion matrix

## Deploy

GitHub Pages serves the repository root. No build, no CI:

1. Push to `main`.
2. Settings → Pages → Source: *Deploy from a branch* → `main` / `/ (root)`.

## Data model

`Report` carries id, category, bilingual description, coordinates, district, photo, status, timestamps, the AI result, assignment, anonymity flag, confirmations and a full status history. `District`, `Organization/team`, `AI result`, `Status history` and `Feedback` are the other entities — see `docs/ARCHITECTURE.md`.

## Credits

Demo photos are openly licensed images from Wikimedia Commons; the licence and author for each are listed in [`assets/demo/CREDITS.json`](assets/demo/CREDITS.json) and on the About page. Map tiles © OpenStreetMap contributors © CARTO.

Built for Ahmed Gamaa.
