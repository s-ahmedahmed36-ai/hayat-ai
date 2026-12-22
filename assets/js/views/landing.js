// Landing surface: what it is, what it does, and a live piece of the product.
import { el, countUp, revealOn } from "../util.js?v=202612222127";
import { t, fmtNum } from "../i18n.js?v=202612222127";
import { reports, districts } from "../store.js?v=202612222127";
import { priority } from "../priority.js?v=202612222127";
import { statusCounts, responseHours, median, OPEN_STATUSES, active } from "../insights.js?v=202612222127";
import { makeMap, drawPins } from "../mapkit.js?v=202612222127";
import { CAT_COLORS, CAT_ICON, catLabel } from "../components.js?v=202612222127";

const ICONS = {
  vision: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="14" rx="3"/><circle cx="12" cy="11" r="3.2"/><path d="M7 20h10"/></svg>`,
  priority: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M5 20V10M12 20V4M19 20v-7"/></svg>`,
  map: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M9 3 3 6v15l6-3 6 3 6-3V3l-6 3-6-3z"/><path d="M9 3v15M15 6v15"/></svg>`,
  dup: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3" y="3" width="11" height="11" rx="2"/><rect x="10" y="10" width="11" height="11" rx="2"/></svg>`,
  insights: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 17l5-6 4 3 5-8 4 5"/><path d="M3 21h18"/></svg>`,
  assistant: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4V5z"/><path d="M9 10h6"/></svg>`,
};

export function renderLanding(root, state, go) {
  const all = reports();
  const counts = statusCounts(all);
  const open = counts.submitted + counts.under_review + counts.assigned + counts.in_progress;
  const rh = responseHours(all);
  const med = median(rh);
  const resolvedQuarter = counts.resolved;
  const weekAgo = Date.now() - 7 * 86400000;
  const last7 = active(all).filter((r) => new Date(r.created_at) > weekAgo).length;

  root.innerHTML = `
    <section class="hero">
      <div class="wrap">
        <div class="hero-grid">
          <div>
            <div class="eyebrow reveal">
              <span class="pill pill-live"><span class="dot"></span>${t("live.pill")}</span>
              <span>${t("hero.eyebrow")}</span>
            </div>
            <h1 class="reveal">${t("hero.h1a")} <em>${t("hero.h1b")}</em></h1>
            <p class="hero-lede reveal">${t("hero.lede")}</p>
            <div class="hero-cta reveal">
              <a class="btn btn-primary btn-lg" href="#/report">${t("cta.report")}</a>
              <a class="btn btn-ghost btn-lg" href="#/map">${t("cta.map")}</a>
            </div>
            <div class="hero-note reveal">
              <span class="pill pill-demo">${t("demo.pill")}</span>
              <span>${t("hero.note")}</span>
            </div>
            <p class="small muted reveal" style="margin:10px 0 0">${t("public.noaccount")}</p>
          </div>
          <div class="hero-visual reveal">
            <div class="map-card" id="hero-map"></div>
            <div class="map-float a">
              <div class="k">${t("hero.stat.open")}</div>
              <div class="v" id="h-open">0</div>
            </div>
            <div class="map-float b">
              <div class="k">${t("hero.stat.response")}</div>
              <div class="v">${med ? med.toFixed(1) : "—"}<small> h</small></div>
            </div>
          </div>
        </div>

        <div class="stats-strip reveal">
          <div class="stat"><div class="n" id="s-reports">0</div><div class="l">${t("hero.stat.reports")}</div></div>
          <div class="stat"><div class="n" id="s-open">0</div><div class="l">${t("hero.stat.open")}</div></div>
          <div class="stat"><div class="n" id="s-res">0</div><div class="l">${t("hero.stat.resolved")}</div></div>
          <div class="stat"><div class="n">${fmtNum(districts().length)}</div><div class="l">${t("stats.districts")}</div></div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <div class="section-head reveal">
          <div class="eyebrow">${t("features.kicker")}</div>
          <h2 style="margin-top:12px">${t("features.title")}</h2>
          <p>${t("features.lede")}</p>
        </div>
        <div class="feature-grid">
          ${[["vision", "f.vision"], ["priority", "f.priority"], ["map", "f.map"], ["dup", "f.dup"], ["insights", "f.insights"], ["assistant", "f.assistant"]]
            .map(([ic, key], i) => `
            <div class="feature reveal" style="transition-delay:${i * 40}ms">
              <div class="ic">${ICONS[ic]}</div>
              <h3>${t(key + ".title")}</h3>
              <p>${t(key + ".body")}</p>
            </div>`).join("")}
        </div>
      </div>
    </section>

    <section class="section section-ink">
      <div class="wrap">
        <div class="section-head reveal">
          <div class="eyebrow" style="color:var(--nile-400)">${t("how.kicker")}</div>
          <h2 style="margin-top:12px">${t("how.title")}</h2>
        </div>
        <div class="steps">
          ${[1, 2, 3, 4].map((n) => `
            <div class="step reveal">
              <div class="num">0${n}</div>
              <h4>${t("step." + n + ".t")}</h4>
              <p>${t("step." + n + ".b")}</p>
            </div>`).join("")}
        </div>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <div class="hero-grid" style="align-items:center">
          <div class="reveal">
            <div class="eyebrow">${t("close.title")}</div>
            <h2 style="margin-top:12px;font-size:clamp(26px,3.2vw,36px)">${t("close.body")}</h2>
            <div class="hero-cta">
              <a class="btn btn-primary" href="#/about">${t("close.cta")}</a>
              <a class="btn btn-ghost" href="#/ops">${t("cta.ops")}</a>
            </div>
          </div>
          <div class="card card-pad reveal" style="background:linear-gradient(180deg,#fff,#fbf9f5)">
            <div class="tiny dim" style="margin-bottom:14px">${t("about.arch")}</div>
            <div class="stack" style="gap:9px">
              ${[
                ["Presentation", "Citizen app · Ops centre", "#0e8f7c"],
                ["API", "Auth · validation · routing", "#2e7fb8"],
                ["AI", "Vision · priority · dedupe", "#7b5ea7"],
                ["Data", "Reports · media · history", "#b8871f"],
                ["Analytics", "KPIs · patterns · anomalies", "#c4622d"],
              ].map(([name, detail, color]) => `
                <div style="display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:12px;border:1px solid var(--line-soft);background:#fff">
                  <span style="width:8px;height:26px;border-radius:4px;background:${color}"></span>
                  <div><div style="font-weight:600;font-size:13.5px">${name}</div><div class="small dim">${detail}</div></div>
                </div>`).join("")}
            </div>
          </div>
        </div>
      </div>
    </section>`;

  // live map in the hero
  const mapNode = root.querySelector("#hero-map");
  if (mapNode && window.L) {
    const map = makeMap(mapNode, { center: [30.05, 31.25], zoom: 11, dark: true, interactive: false });
    const items = all
      .filter((r) => !r.merged_into)
      .slice(0, 140)
      .map((r) => ({ report: r, priority: priority(r, all) }));
    drawPins(map, items, { cluster: true, radius: 5.5 });
    setTimeout(() => map.invalidateSize(), 60);
    window.addEventListener("resize", () => map.invalidateSize(), { once: true });
  }

  const sOpen = root.querySelector("#s-open");
  countUp(sOpen, open, 900);
  countUp(root.querySelector("#s-reports"), active(all).length, 1100);
  countUp(root.querySelector("#s-res"), resolvedQuarter, 1000);
  countUp(root.querySelector("#h-open"), open, 900);
  revealOn(root);
}
