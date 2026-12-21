// Shared UI pieces: category colours, badges, report rows, priority breakdown.
// These return HTML strings; the caller escapes any user text before inserting it.
import { el, esc } from "./util.js?v=202612212304";
import { t, pick, fmtNum, fmtDateTime, relTime, getLang } from "./i18n.js?v=202612212304";
import { LEVEL_COLOR } from "./priority.js?v=202612212304";
import { districts } from "./store.js?v=202612212304";

export const CAT_COLORS = {
  road_damage: "#c4622d",
  waste: "#6b7f3a",
  water_leakage: "#2e7fb8",
  lighting: "#b8871f",
  accessibility: "#7b5ea7",
};

export const CAT_ICON = {
  road_damage: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 19h18"/><path d="M7 19c0-3 1-4 2-5s1-3 1-5"/><path d="M14 19c0-2 .5-3 1.5-4s2-2 2-4"/></svg>`,
  waste: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M6 7l1 12h10l1-12"/><path d="M10 11v5M14 11v5"/></svg>`,
  water_leakage: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 3s6 6.4 6 10a6 6 0 0 1-12 0c0-3.6 6-10 6-10z"/></svg>`,
  lighting: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M9 21h6"/><path d="M12 21v-4"/><path d="M8 5a4 4 0 0 1 8 0c0 2-1 3-1 4h-6c0-1-1-2-1-4z"/><path d="M3 8l2 1M19 8l2-1M4 3l1.5 1.5M18 3l-1.5 1.5"/></svg>`,
  accessibility: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="5" r="1.6"/><path d="M5 9h14"/><path d="M12 9v6"/><path d="M12 15l-3 5M12 15l3 5"/></svg>`,
};

export const catLabel = (cat) => esc(t("cat." + cat));
export const statusLabel = (s) => esc(t("status." + s));
export const priLabel = (p) => esc(t("pri." + p));

export function catPill(cat, small) {
  const c = CAT_COLORS[cat] || "#888";
  return `<span class="pill" style="background:${c}14;color:${c};font-size:${small ? "11px" : "12px"}">
    <span class="dot" style="background:${c}"></span>${catLabel(cat)}</span>`;
}

export function statusChip(s) {
  return `<span class="status status-${s}">${statusLabel(s)}</span>`;
}

export function priBadge(level, score) {
  return `<span class="badge badge-${level}">${priLabel(level)}${score != null ? ` · ${score}` : ""}</span>`;
}

export function catGlyph(cat, size = 18) {
  return `<span style="color:${CAT_COLORS[cat] || "#888"};display:inline-flex">${CAT_ICON[cat] || ""}</span>`;
}

export function areaName(r) {
  const d = districts().find((x) => x.id === r.district_id);
  if (!d) return "—";
  return esc(getLang() === "ar" ? d.name_ar : d.name_en);
}

export function priorityFactors(p) {
  return `<div class="confidence">${p.factors.map((f) => `
    <div class="conf-row">
      <span class="name">${esc(t("f." + f.key))}</span>
      <span class="val">${Math.round(f.value * 100)}%</span>
      <div class="conf-track"><div class="conf-fill" style="width:${Math.round(f.value * 100)}%;background:${LEVEL_COLOR[p.level]}"></div></div>
    </div>`).join("")}</div>`;
}

export function reportRowHTML(r, { priority, active, showPhoto = true } = {}) {
  const desc = esc(pick(r.description));
  const thumb = showPhoto && r.photo
    ? `<img src="${esc(r.photo)}" alt="" loading="lazy" />`
    : `<div style="width:74px;height:58px;border-radius:10px;background:${(CAT_COLORS[r.category] || "#999")}1f;display:grid;place-items:center">${catGlyph(r.category)}</div>`;
  return `<div class="report-row${active ? " on" : ""}" data-id="${esc(r.id)}">
    ${thumb}
    <div class="grow">
      <div class="t">${desc}</div>
      <div class="m"><span class="mono">${esc(r.id)}</span><span>·</span><span>${catLabel(r.category)}</span>
      ${priority ? priBadge(priority.level, priority.score) : ""}<span>·</span><span>${esc(relTime(r.created_at))}</span></div>
    </div>
    <div>${statusChip(r.status)}</div>
  </div>`;
}

export function reportDetailHTML(r, { priority } = {}) {
  const ai = r.ai && r.ai.engine
    ? `${r.ai.engine === "deep" ? "CLIP zero-shot" : r.ai.engine === "lite" ? "Vision Lite" : "manual"}${r.ai.confidence ? ` · ${Math.round(r.ai.confidence * 100)}%` : ""}`
    : "—";
  return `
    ${r.photo ? `<div class="ph"><img src="${esc(r.photo)}" alt="" /></div>` : ""}
    <div class="row-between"><span class="mono dim">${esc(r.id)}</span>${statusChip(r.status)}</div>
    <h3>${catLabel(r.category)}</h3>
    <p class="desc">${esc(pick(r.description))}</p>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      ${priBadge(priority.level, priority.score)}
      ${r.merged_into ? `<span class="pill">Merged → ${esc(r.merged_into)}</span>` : ""}
      ${r.local ? `<span class="pill pill-live"><span class="dot"></span>Yours</span>` : ""}
    </div>
    <dl class="kv">
      <dt>${esc(t("common.area"))}</dt><dd>${areaName(r)}</dd>
      <dt>${esc(t("common.when"))}</dt><dd>${esc(fmtDateTime(r.created_at))}</dd>
      <dt>${esc(t("common.updated"))}</dt><dd>${esc(fmtDateTime(r.updated_at))}</dd>
      <dt>${esc(t("common.confirmations"))}</dt><dd>${fmtNum(r.confirmations || 0)}</dd>
      <dt>${esc(t("common.ai"))}</dt><dd>${esc(ai)}</dd>
      ${r.assigned_to ? `<dt>${esc(t("ops.assign"))}</dt><dd>${esc(r.assigned_to)}</dd>` : ""}
    </dl>
    <div class="divider"></div>
    <div>
      <div class="tiny dim" style="margin-bottom:10px">${esc(t("common.history"))}</div>
      <div class="timeline">
        ${(r.history || []).slice().reverse().map((h) => `
          <div class="tl-item">
            <div class="tl-dot"></div>
            <div class="tl-body">
              <div class="h">${statusLabel(h.status)}</div>
              <div class="t">${esc(fmtDateTime(h.at))} · ${esc(h.by || "")} ${h.note ? "· " + esc(h.note) : ""}</div>
            </div>
          </div>`).join("")}
      </div>
    </div>`;
}

export function kpiTile({ k, v, suffix, delta, spark }) {
  return `<div class="kpi">
    <div class="k">${esc(k)}</div>
    <div class="v">${v}${suffix ? `<small> ${esc(suffix)}</small>` : ""}</div>
    ${delta ? `<div class="d">${delta}</div>` : ""}
    ${spark ? `<div class="spark">${spark}</div>` : ""}
  </div>`;
}

export function emptyState(msg) {
  return `<div class="empty">${esc(msg)}</div>`;
}

export function nodeFromHTML(str) {
  const wrap = el("div");
  wrap.innerHTML = str;
  return wrap.firstElementChild;
}
