// Live map: filters on the left, the city in the middle, the report on the right.
import { el, esc, toast } from "../util.js?v=202612211625";
import { t, getLang, fmtDate, fmtNum } from "../i18n.js?v=202612211625";
import { reports, districts, byId } from "../store.js?v=202612211625";
import { priority, LEVEL_COLOR } from "../priority.js?v=202612211625";
import { makeMap, drawPins } from "../mapkit.js?v=202612211625";
import { CAT_COLORS, CAT_ICON, catLabel, statusChip, priBadge, reportRowHTML, reportDetailHTML, statusLabel, priLabel } from "../components.js?v=202612211625";

const OPEN = ["submitted", "under_review", "assigned", "in_progress"];

export function renderMap(root, state, go, params) {
  const all = reports().filter((r) => !r.merged_into);
  const filtered = { q: "", cats: new Set(), statuses: new Set(), levels: new Set(), days: 120 };
  const focusId = params && params.focus;

  root.innerHTML = "";
  const shell = el("div", { class: "mapview" });
  shell.innerHTML = `
    <aside class="map-side" id="filters">
      <div class="row-between">
        <div class="card-title">${esc(t("map.filters"))}</div>
        <span class="pill" id="count-pill">0</span>
      </div>
      <div class="field">
        <input type="search" id="q" placeholder="${esc(t("map.search"))}" />
      </div>
      <div class="filter-group">
        <div class="gh">${esc(t("common.category"))}</div>
        <div class="chips" id="cats">
          ${Object.keys(CAT_COLORS).map((c) => `<button class="chip" data-cat="${c}">
            <span class="swatch" style="background:${CAT_COLORS[c]}"></span>${catLabel(c)}</button>`).join("")}
        </div>
      </div>
      <div class="filter-group">
        <div class="gh">${esc(t("common.status"))}</div>
        <div class="chips" id="statuses">
          ${["submitted", "under_review", "assigned", "in_progress", "resolved", "rejected"].map((s) =>
            `<button class="chip" data-status="${s}">${statusLabel(s)}</button>`).join("")}
        </div>
      </div>
      <div class="filter-group">
        <div class="gh">${esc(t("common.priority"))}</div>
        <div class="chips" id="levels">
          ${["critical", "high", "medium", "low"].map((l) =>
            `<button class="chip" data-level="${l}"><span class="swatch" style="background:${LEVEL_COLOR[l]}"></span>${priLabel(l)}</button>`).join("")}
        </div>
      </div>
      <div class="filter-group">
        <div class="gh">${esc(t("map.timeline"))}</div>
        <div class="chips" id="days">
          ${[[7, "7d"], [30, "30d"], [90, "90d"], [120, t("common.all")]].map(([d, l]) =>
            `<button class="chip ${d === 120 ? "on" : ""}" data-days="${d}">${l}</button>`).join("")}
        </div>
      </div>
      <div class="divider"></div>
      <div id="results" style="display:grid;gap:2px"></div>
    </aside>
    <div class="map-canvas" id="canvas">
      <div class="map-overlay">
        <span class="pill pill-live" style="background:rgba(10,22,38,.85);color:#dff5ee;border-color:rgba(255,255,255,.12)"><span class="dot"></span>${esc(t("live.pill"))}</span>
      </div>
      <div class="map-legend">
        ${["critical", "high", "medium", "low"].map((l) => `<div class="l"><span class="d" style="background:${LEVEL_COLOR[l]}"></span>${priLabel(l)}</div>`).join("")}
      </div>
    </div>
    <aside class="map-side right" id="detail"><div class="empty">${esc(t("map.detail"))}</div></aside>`;
  root.append(shell);

  const map = makeMap(shell.querySelector("#canvas"), { center: [30.05, 31.25], zoom: 11, dark: true });
  let pins = null;
  let selected = null;

  function computePriority(r) { return priority(r, all); }

  function currentItems() {
    const now = Date.now();
    return all
      .filter((r) => {
        if (filtered.q) {
          const hay = (r.id + " " + (r.description.en || "") + " " + (r.description.ar || "") + " " + r.category).toLowerCase();
          if (!hay.includes(filtered.q.toLowerCase())) return false;
        }
        if (filtered.cats.size && !filtered.cats.has(r.category)) return false;
        if (filtered.statuses.size && !filtered.statuses.has(r.status)) return false;
        if (filtered.days && now - new Date(r.created_at) > filtered.days * 86400000) return false;
        return true;
      })
      .map((r) => ({ report: r, priority: computePriority(r) }))
      .filter((it) => !filtered.levels.size || filtered.levels.has(it.priority.level));
  }

  function renderList(items) {
    const host = shell.querySelector("#results");
    const sorted = items.slice().sort((a, b) => b.priority.score - a.priority.score).slice(0, 40);
    host.innerHTML = sorted.map((it) => reportRowHTML(it.report, { priority: it.priority, active: selected && selected.id === it.report.id })).join("")
      || `<div class="empty small">${esc(t("map.none"))}</div>`;
    host.querySelectorAll("[data-id]").forEach((row) => row.addEventListener("click", () => select(row.dataset.id)));
    shell.querySelector("#count-pill").textContent = `${fmtNum(items.length)} ${t("map.results")}`;
  }

  function select(id) {
    const r = byId(id);
    if (!r) return;
    selected = r;
    const p = computePriority(r);
    const panel = shell.querySelector("#detail");
    panel.innerHTML = `<div class="detail" id="detail-body">${reportDetailHTML(r, { priority: p })}</div>
      <div class="row" style="gap:8px;margin-top:6px;flex-wrap:wrap">
        <a class="btn btn-ghost btn-sm" href="#/ops?focus=${encodeURIComponent(r.id)}">${esc(t("ops.title"))}</a>
      </div>`;
    if (window.innerWidth > 860) {
      map.setView([r.lat, r.lng], Math.max(map.getZoom(), 15));
    } else {
      const d = el("div", { class: "modal-host" });
      d.innerHTML = `<div class="modal"><header><div class="card-title">${esc(r.id)}</div><button class="icon-btn" id="x">✕</button></header>
        <div class="body"><div class="detail">${reportDetailHTML(r, { priority: p })}</div></div></div>`;
      d.addEventListener("click", (e) => { if (e.target === d || e.target.id === "x") d.remove(); });
      document.body.append(d);
    }
    refreshPins();
  }

  function refreshPins() {
    const items = currentItems();
    if (pins) pins.render && pins.layer.remove();
    pins = drawPins(map, items, { onClick: (r) => select(r.id) });
    renderList(items);
  }

  shell.querySelector("#q").addEventListener("input", (e) => { filtered.q = e.target.value; refreshPins(); });
  shell.querySelectorAll("[data-cat]").forEach((b) => b.addEventListener("click", () => {
    const c = b.dataset.cat;
    if (filtered.cats.has(c)) { filtered.cats.delete(c); b.classList.remove("on"); }
    else { filtered.cats.add(c); b.classList.add("on"); }
    refreshPins();
  }));
  shell.querySelectorAll("[data-status]").forEach((b) => b.addEventListener("click", () => {
    const s = b.dataset.status;
    if (filtered.statuses.has(s)) { filtered.statuses.delete(s); b.classList.remove("on"); }
    else { filtered.statuses.add(s); b.classList.add("on"); }
    refreshPins();
  }));
  shell.querySelectorAll("[data-level]").forEach((b) => b.addEventListener("click", () => {
    const l = b.dataset.level;
    if (filtered.levels.has(l)) { filtered.levels.delete(l); b.classList.remove("on"); }
    else { filtered.levels.add(l); b.classList.add("on"); }
    refreshPins();
  }));
  shell.querySelectorAll("[data-days]").forEach((b) => b.addEventListener("click", () => {
    filtered.days = Number(b.dataset.days);
    shell.querySelectorAll("[data-days]").forEach((x) => x.classList.remove("on"));
    b.classList.add("on");
    refreshPins();
  }));

  refreshPins();
  setTimeout(() => map.invalidateSize(), 50);
  if (focusId) setTimeout(() => select(focusId), 120);
}
