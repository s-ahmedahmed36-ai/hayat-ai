// About: what is real, what is not, and how the thing is put together.
import { el, esc } from "../util.js?v=202612211610";
import { t, getLang } from "../i18n.js?v=202612211610";
import { reports } from "../store.js?v=202612211610";
import { duplicateClusters } from "../dedupe.js?v=202612211610";

export async function renderAbout(root) {
  const all = reports();
  const clusters = duplicateClusters(all);
  let credits = [];
  try { credits = await (await fetch("assets/demo/CREDITS.json")).json(); } catch (e) {}

  const works = [
    ["Report flow", "Photo, map pin, description, anonymous option. The photo is downscaled in the browser and classified there — nothing is uploaded."],
    ["Vision Deep — CLIP zero-shot", "A real pretrained model (CLIP ViT-B/32) running in the browser through transformers.js. One-time download of about 150 MB, then cached. Measured on the 15 labelled demo photos: 13/15 correct (86.7%). Nothing is uploaded; inference is local."],
    ["Vision Lite — offline fallback", "A transparent feature model over colour, texture and edge statistics, trained by logistic regression on the same 15 photos. Instant and offline, but weak: leave-one-out accuracy is 3/15 (20%). It exists so the app still answers when the deep model is not downloaded, and it is labelled as an estimate."],
    ["Human correction", "The model's answer is a suggestion. Correcting it is one tap, the correction is stored as the label, and it raises the report's information-confidence factor."],
    ["Priority engine", "Five weighted factors — severity, people affected, time unresolved, repeat reports nearby, information confidence — with the breakdown shown next to every score, so a reviewer can disagree with it."],
    ["Live map", "Leaflet, CARTO basemap, grid clustering, filters for category, status, priority and a 120-day window. Every report has a deep link."],
    ["Ops centre", "KPIs, 14-week trend, category and area breakdowns, status changes, assignment to crews, an audit log of every transition."],
    ["Duplicate detection", `Geographic distance, text similarity after Arabic normalisation, category and time window. ${clusters.length} clusters are detected in the current data. Merging keeps one report and closes the rest as duplicates.`],
    ["Pattern analysis", "Per-area rates against a 90-day baseline, weekly z-score anomalies, hour-of-day distribution, and a time-lapse map of 120 days."],
    ["Bilingual UI", "Full Arabic and English interface with RTL layout, Arabic-Indic numerals, and bilingual report text."],
    ["Local persistence", "Everything you do is kept in your browser's storage, so a submitted report survives a reload. Reset it from the footer."],
  ];

  const stubs = [
    ["Accounts, roles, JWT", "There is no server, so there is no real authentication. The Reviewer / Field / Admin switch changes the UI only. With a backend this becomes the API layer's job — the client already calls a small store module, which is the single file to swap."],
    ["Shared database", "Reports you create live in your browser. Two phones do not see each other's reports yet. This is the honest limit of a static deployment, and the reason the data layer is isolated."],
    ["Notifications", "No email, SMS or push. In the spec's terms the Notifications table exists in the model and nothing writes to it."],
    ["Media storage", "Submitted photos stay in the browser as compressed data URLs. Seeded demo photos are static files. There is no object storage."],
    ["Predictive model", "The platform detects patterns and anomalies; it deliberately does not forecast future incidents. Claiming a forecast from 92 sample reports would be dishonest."],
    ["Accessibility routing", "Accessibility reports are classified and mapped, but there is no route graph, so the platform cannot yet suggest an accessible path."],
    ["Municipal integration", "No link to any authority's work-order system. Crew assignment is a field on a report, not a dispatch integration."],
  ];

  const layers = [
    ["Presentation", "views/*.js — landing, report wizard, map, ops, insights", "#0e8f7c"],
    ["API layer", "store.js — the single boundary. Today it reads a JSON seed and localStorage; tomorrow it is the only file that talks to a server.", "#2e7fb8"],
    ["AI layer", "vision.js (features + classifier), clip.js (zero-shot), priority.js, dedupe.js", "#7b5ea7"],
    ["Data layer", "data/seed.json + a versioned overlay; the entity model below", "#b8871f"],
    ["Analytics layer", "insights.js — KPIs, trends, hotspots, anomalies", "#c4622d"],
  ];

  const entities = [
    ["Report", "id, category, description{ar,en}, lat, lng, district_id, photo, status, created_at, updated_at, resolved_at, ai{engine, confidence, predicted, corrected}, assigned_to, anonymous, confirmations, history[]"],
    ["Status history", "one entry per transition: at, status, by, note — the audit log is a projection of this"],
    ["AI result", "engine, confidence, predicted category, whether a human corrected it and to what"],
    ["District", "id, name_en, name_ar, lat, lng, population_proxy (used as the 'people affected' input)"],
    ["Organization / team", "crew names per category; assignment is a field on the report"],
    ["Feedback", "modelled in the seed schema, not surfaced yet"],
  ];

  root.innerHTML = `<div class="wrap page">
    <div class="page-head">
      <div><h1>${esc(t("about.title"))}</h1><p>${esc(t("about.lede"))}</p></div>
      <span class="pill pill-demo">${esc(t("demo.pill"))}</span>
    </div>

    <div class="notice" style="margin-bottom:22px">${esc(t("demo.notice"))}</div>

    <section class="card card-pad" style="margin-bottom:18px">
      <h2 style="font-size:22px;margin-bottom:14px">${esc(t("about.real"))}</h2>
      <div class="feature-grid" style="grid-template-columns:repeat(2,1fr);gap:14px">
        ${works.map(([h, b]) => `<div style="padding:14px 16px;border:1px solid var(--line);border-radius:14px">
          <div style="font-weight:620;font-size:14.5px;margin-bottom:4px">${esc(h)}</div>
          <div class="small muted" style="line-height:1.55">${esc(b)}</div>
        </div>`).join("")}
      </div>
    </section>

    <section class="card card-pad" style="margin-bottom:18px">
      <h2 style="font-size:22px;margin-bottom:14px">${esc(t("about.stub"))}</h2>
      <div class="stack" style="gap:12px">
        ${stubs.map(([h, b]) => `<div style="display:grid;grid-template-columns:200px 1fr;gap:16px;padding-bottom:12px;border-bottom:1px solid var(--line-soft)">
          <div style="font-weight:600;font-size:14px">${esc(h)}</div>
          <div class="small muted" style="line-height:1.6">${esc(b)}</div>
        </div>`).join("")}
      </div>
    </section>

    <div class="dash-grid" style="margin-top:0">
      <section class="card card-pad">
        <h2 style="font-size:22px;margin-bottom:14px">${esc(t("about.arch"))}</h2>
        <div class="stack" style="gap:8px">
          ${layers.map(([n, d, c]) => `<div style="display:flex;gap:12px;align-items:center;padding:11px 13px;border:1px solid var(--line-soft);border-radius:12px">
            <span style="width:7px;height:30px;border-radius:4px;background:${c}"></span>
            <div><div style="font-weight:600;font-size:13.5px">${esc(n)}</div><div class="small dim">${esc(d)}</div></div>
          </div>`).join("")}
        </div>
      </section>
      <section class="card card-pad">
        <h2 style="font-size:22px;margin-bottom:14px">${esc(t("about.data"))}</h2>
        <div class="stack" style="gap:10px">
          ${entities.map(([n, f]) => `<div>
            <div style="font-weight:600;font-size:13.5px">${esc(n)}</div>
            <div class="mono" style="color:var(--text-3);font-size:11.5px;line-height:1.6">${esc(f)}</div>
          </div>`).join("")}
        </div>
      </section>
    </div>

    <section class="card card-pad" style="margin-top:18px">
      <h2 style="font-size:22px;margin-bottom:14px">${esc(t("about.security"))}</h2>
      <div class="feature-grid" style="grid-template-columns:repeat(3,1fr);gap:14px">
        ${[
          ["Nothing is uploaded", "Classification and storage happen on the device. There is no analytics script, no tracker and no third-party call except map tiles and the optional model download."],
          ["Anonymous by default", "The reporter field is empty unless a signed-in account exists. Reports are never shown with a name."],
          ["Audit trail", "Every status change writes who changed it, when, and why. On a server this table would be append-only and the API would refuse edits to it."],
          ["HTTPS everywhere", "GitHub Pages serves over TLS only. A server deployment would add HSTS and CSP headers, which static Pages cannot set."],
          ["What a server adds", "JWT sessions, role enforcement in the API rather than the UI, object storage with signed URLs for photos, rate limits on submissions, and a moderation queue for abuse."],
          ["Data retention", "The seed data is sample data with no personal information. A real deployment would need a retention window and a deletion path per report."],
        ].map(([h, b]) => `<div style="padding:14px 16px;border:1px solid var(--line);border-radius:14px">
          <div style="font-weight:620;font-size:14px;margin-bottom:4px">${esc(h)}</div>
          <div class="small muted" style="line-height:1.55">${esc(b)}</div>
        </div>`).join("")}
      </div>
    </section>

    <section class="card card-pad" style="margin-top:18px">
      <h2 style="font-size:22px;margin-bottom:8px">${esc(t("about.stack"))}</h2>
      <p class="small muted" style="margin-bottom:14px">No framework, no build step, no bundler: ES modules served straight from the repository, so what you read is what runs.</p>
      <div class="chips">
        ${["Vanilla ES modules", "Leaflet 1.9", "CARTO basemaps", "transformers.js (optional CLIP)", "GitHub Pages", "Python seed generator", "localStorage persistence"].map((s) => `<span class="chip">${esc(s)}</span>`).join("")}
      </div>
    </section>

    <section class="card card-pad" style="margin-top:18px">
      <h2 style="font-size:22px;margin-bottom:8px">${esc(t("about.credits"))}</h2>
      <p class="small muted" style="margin-bottom:14px">Demo report photos are openly licensed images from Wikimedia Commons, stored locally in the repository. They are illustrative: they are not photos of the places the demo reports claim.</p>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px">
        ${credits.map((c) => `<div class="small" style="display:flex;gap:8px;align-items:center;border:1px solid var(--line-soft);border-radius:10px;padding:8px 10px">
          <img src="${esc(c.file)}" alt="" style="width:38px;height:30px;object-fit:cover;border-radius:6px" loading="lazy" />
          <div style="min-width:0"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.title.replace("File:", ""))}</div>
          <div class="tiny dim">${esc(c.license)} · ${esc(c.artist)}</div></div>
        </div>`).join("")}
      </div>
    </section>
  </div>`;
}
