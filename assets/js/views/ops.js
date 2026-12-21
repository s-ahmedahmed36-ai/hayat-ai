// Operations centre: triage, assign, close. Every action lands in the audit log.
import { el, esc, toast, sparkline } from "../util.js?v=202612212307";
import { t, getLang, fmtDate, fmtDateTime, relTime, fmtNum } from "../i18n.js?v=202612212307";
import { reports, districts, updateStatus, assign, auditLog, byId } from "../store.js?v=202612212307";
import { priority, LEVEL_COLOR } from "../priority.js?v=202612212307";
import { statusCounts, byCategory, byDistrict, weekly, responseHours, median, OPEN_STATUSES, active, slaState } from "../insights.js?v=202612212307";
import { CAT_COLORS, catLabel, statusLabel, statusChip, priBadge, priLabel, areaName, kpiTile } from "../components.js?v=202612212307";
import { activeRole, can, isBackend, setDemoRole, ROLES } from "../auth.js?v=202612212307";

const TEAMS = {
  road_damage: ["Roads crew 3", "Roads crew 7", "Paving unit B"],
  waste: ["Sanitation Unit B", "Sanitation Unit D", "Cleaning contractor — Zone 4"],
  water_leakage: ["Water Authority — Zone 2", "Water emergency crew 1"],
  lighting: ["Lighting team 1", "Lighting team 5"],
  accessibility: ["Accessibility works", "Pavement unit A"],
};


export function renderOps(root, state, go, params) {
  const role = activeRole();
  if (!can("canSeeOps")) {
    root.innerHTML = `<div class="wrap" style="padding:64px 0"><div class="card" style="padding:28px">
      <h2 style="margin:0 0 8px">${esc(t("ops.noaccess.title"))}</h2>
      <p class="muted small" style="margin:0 0 16px">${esc(t("ops.noaccess.body"))}</p>
      ${isBackend() ? "" : `<div class="tabs ink" id="roles">
        <button data-role="citizen" class="${role === "citizen" ? "on" : ""}">Citizen</button>
        <button data-role="reviewer" class="${role === "reviewer" ? "on" : ""}">Reviewer</button>
        <button data-role="field" class="${role === "field" ? "on" : ""}">Field</button>
        <button data-role="org_admin" class="${role === "org_admin" ? "on" : ""}">Admin</button>
      </div>`}
    </div></div>`;
    root.querySelectorAll("[data-role]").forEach((b) => b.addEventListener("click", () => {
      setDemoRole(b.dataset.role);
      renderOps(root, state, go, params);
    }));
    return;
  }
  const all = reports();
  const act = active(all);
  const counts = statusCounts(all);
  const open = counts.submitted + counts.under_review + counts.assigned + counts.in_progress;
  const rh = responseHours(all);
  const med = median(rh) || 0;
  const weeks = weekly(all, 14);
  const cats = byCategory(all);
  const rows = byDistrict(all, districts());
  const now = Date.now();
  const resolvedWeek = act.filter((r) => r.resolved_at && now - new Date(r.resolved_at) < 7 * 86400000).length;
  const withP = act.map((r) => ({ r, p: priority(r, all) }));
  const criticalOpen = withP.filter((x) => OPEN_STATUSES.includes(x.r.status) && x.p.level === "critical").length;

  const focusId = params && params.focus;
  const queue = withP
    .filter((x) => OPEN_STATUSES.includes(x.r.status))
    .sort((a, b) => b.p.score - a.p.score)
    .slice(0, 24);

  root.innerHTML = `<div class="ink-shell"><div class="wrap">
    <div class="page-head">
      <div>
        <h1>${esc(t("ops.title"))}</h1>
        <p>${esc(t("ops.lede"))}</p>
      </div>
      <div class="row" style="gap:10px">
        <span class="pill" style="background:rgba(255,255,255,.07);color:#cfdbe8;border-color:rgba(255,255,255,.1)">
          ${esc(t("ops.role"))}: ${(ROLES[role] || ROLES.citizen).label}${isBackend() ? "" : " (demo)"}</span>
        ${isBackend() ? "" : `<div class="tabs ink" id="roles">
          <button data-role="citizen" class="${role === "citizen" ? "on" : ""}">Citizen</button>
          <button data-role="reviewer" class="${role === "reviewer" ? "on" : ""}">Reviewer</button>
          <button data-role="field" class="${role === "field" ? "on" : ""}">Field</button>
          <button data-role="org_admin" class="${role === "org_admin" ? "on" : ""}">Admin</button>
        </div>`}
      </div>
    </div>

    <div class="kpi-grid">
      ${kpiTile({ k: t("ops.kpi.open"), v: fmtNum(open), delta: `<span class="up">▲</span> ${fmtNum(counts.under_review)} awaiting review`, spark: sparkline(weeks.map((w) => w.count), { color: "#2ec0a6" }) })}
      ${kpiTile({ k: t("ops.kpi.critical"), v: fmtNum(criticalOpen), delta: `<span class="down">▲</span> needs a human today` })}
      ${kpiTile({ k: t("ops.kpi.response"), v: med ? med.toFixed(1) : "—", suffix: "h", delta: `p90 ${(rh.length ? rh[Math.floor(rh.length * 0.9)] : 0).toFixed(0)}h · n=${rh.length}` })}
      ${kpiTile({ k: t("ops.kpi.resolved"), v: fmtNum(resolvedWeek), delta: `${fmtNum(counts.resolved)} total` })}
    </div>

    <div class="dash-grid">
      <div class="ink-panel">
        <div class="card-head"><div class="card-title">${esc(t("ops.trend"))}</div><span class="ink-muted small">14 weeks</span></div>
        <div style="padding:14px 10px 6px">${trendChart(weeks)}</div>
      </div>
      <div class="ink-panel">
        <div class="card-head"><div class="card-title">${esc(t("ops.bycat"))}</div></div>
        <div class="bars">
          ${Object.keys(CAT_COLORS).map((c) => {
            const n = cats[c] || 0;
            const max = Math.max(...Object.values(cats), 1);
            return `<div class="bar-row">
              <span>${catLabel(c)}</span>
              <div class="bar-track"><div class="bar-fill" style="width:${(n / max) * 100}%;background:${CAT_COLORS[c]}"></div></div>
              <span class="n">${n}</span>
            </div>`;
          }).join("")}
        </div>
      </div>
    </div>

    <div class="dash-grid-3">
      <div class="ink-panel">
        <div class="card-head"><div class="card-title">${esc(t("ops.byarea"))}</div></div>
        <div style="padding:6px 6px 10px;max-height:280px;overflow:auto">
          <table class="dtable"><tbody>
            ${rows.slice(0, 12).map((r) => `<tr>
              <td>${esc(getLang() === "ar" ? r.district.name_ar : r.district.name_en)}</td>
              <td style="text-align:end" class="rid">${r.open} / ${r.total}</td>
            </tr>`).join("")}
          </tbody></table>
        </div>
      </div>
      <div class="ink-panel">
        <div class="card-head"><div class="card-title">${esc(t("ins.response"))}</div></div>
        <div style="padding:14px 16px">${responseHistogram(rh)}</div>
      </div>
      <div class="ink-panel">
        <div class="card-head"><div class="card-title">${esc(t("ops.audit"))}</div></div>
        <div style="padding:10px 14px;max-height:280px;overflow:auto">
          ${auditLog().slice(0, 12).map((h) => `<div style="display:flex;gap:10px;padding:6px 0;border-bottom:1px solid var(--ink-line-soft)">
            <span class="rid" style="min-width:74px">${esc(h.id)}</span>
            <span class="ink-text-2 small grow">${esc(statusLabel(h.status))} · ${esc(h.by || "")}</span>
            <span class="ink-muted tiny">${esc(relTime(h.at))}</span>
          </div>`).join("")}
        </div>
      </div>
    </div>

    <div class="ink-panel" style="margin-top:14px">
      <div class="card-head">
        <div class="card-title">${esc(t("ops.queue"))}</div>
        <span class="ink-muted small">${fmtNum(queue.length)} shown · sorted by priority score</span>
      </div>
      <div style="overflow:auto">
        <table class="dtable">
          <thead><tr>
            <th>${esc(t("common.id"))}</th>
            <th>${esc(t("common.category"))}</th>
            <th class="hide-sm">${esc(t("common.area"))}</th>
            <th>${esc(t("common.priority"))}</th>
            <th class="hide-sm">${esc(t("common.when"))}</th>
            <th>${esc(t("ops.status"))}</th>
            <th>${esc(t("ops.assign"))}</th>
          </tr></thead>
          <tbody>
            ${queue.map(({ r, p }) => `<tr data-id="${esc(r.id)}" class="${focusId === r.id ? "focus" : ""}">
              <td class="rid">${esc(r.id)}</td>
              <td>${catLabel(r.category)}</td>
              <td class="hide-sm ink-text-2">${areaName(r)}</td>
              <td>${priBadge(p.level, p.score)}${slaState(r) === "overdue" ? ` <span class="badge" style="background:rgba(210,59,71,.16);color:#ff9b9b">${esc(t("ops.overdue"))}</span>` : ""}</td>
              <td class="hide-sm ink-muted tiny">${esc(relTime(r.created_at))}</td>
              <td>${can("canTriage") ? `<select data-action="status" data-id="${esc(r.id)}">
                ${["submitted", "under_review", "assigned", "in_progress", "resolved", "rejected"].map((s) =>
                  `<option value="${s}" ${s === r.status ? "selected" : ""}>${statusLabel(s)}</option>`).join("")}
              </select>`
                : can("canProgress") && ["assigned", "in_progress"].includes(r.status) ? `<select data-action="status" data-id="${esc(r.id)}">
                ${["in_progress", "resolved"].map((s) =>
                  `<option value="${s}" ${s === r.status ? "selected" : ""}>${statusLabel(s)}</option>`).join("")}
              </select>`
                : `<span class="ink-muted small">${statusLabel(r.status)}</span>`}</td>
              <td>${can("canAssign") ? `<select data-action="assign" data-id="${esc(r.id)}">
                <option value="">—</option>
                ${(TEAMS[r.category] || []).map((tm) => `<option value="${esc(tm)}" ${tm === r.assigned_to ? "selected" : ""}>${esc(tm)}</option>`).join("")}
              </select>` : `<span class="ink-muted small">${esc(r.assigned_to || "—")}</span>`}</td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  </div></div>`;

  root.querySelectorAll("[data-role]").forEach((b) => b.addEventListener("click", () => {
    setDemoRole(b.dataset.role);
    renderOps(root, state, go, params);
  }));

  root.querySelectorAll('select[data-action="status"]').forEach((sel) => sel.addEventListener("change", async () => {
    const id = sel.dataset.id;
    await updateStatus(id, sel.value, role === "field" ? "Field team" : role === "reviewer" ? "Reviewer" : "Org admin", `Status set to ${sel.value}.`);
    toast(`${id} → ${statusLabel(sel.value)}`);
    renderOps(root, state, go, params);
  }));
  root.querySelectorAll('select[data-action="assign"]').forEach((sel) => sel.addEventListener("change", async () => {
    const id = sel.dataset.id;
    if (!sel.value) return;
    const r = byId(id);
    await assign(id, sel.value);
    if (r && r.status === "submitted") await updateStatus(id, "assigned", "Org admin", `Assigned to ${sel.value}.`);
    toast(`${id} assigned to ${sel.value}`);
    renderOps(root, state, go, params);
  }));
}

function trendChart(weeks) {
  const w = 640, h = 190, pad = 26;
  const max = Math.max(...weeks.map((x) => x.count), 1);
  const bw = (w - pad * 2) / weeks.length;
  const bars = weeks.map((wk, i) => {
    const bh = ((wk.count / max) * (h - pad * 2));
    const x = pad + i * bw + 2;
    const y = h - pad - bh;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 5).toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="url(#g1)" opacity="${0.55 + (i / weeks.length) * 0.45}"/>`;
  }).join("");
  const labels = weeks.map((wk, i) => (i % 3 === 0 ? `<text x="${(pad + i * bw + bw / 2).toFixed(1)}" y="${h - 6}" fill="#6f849b" font-size="9" text-anchor="middle">${fmtDate(wk.start, { day: "numeric", month: "short" })}</text>` : "")).join("");
  const grid = [0.25, 0.5, 0.75, 1].map((f) => `<line x1="${pad}" x2="${w - pad}" y1="${(h - pad - f * (h - pad * 2)).toFixed(1)}" y2="${(h - pad - f * (h - pad * 2)).toFixed(1)}" stroke="rgba(255,255,255,.06)"/>`).join("");
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="none">
    <defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2ec0a6"/><stop offset="100%" stop-color="#0a6d5f"/>
    </linearGradient></defs>
    ${grid}${bars}${labels}
  </svg>`;
}

function responseHistogram(hours) {
  const buckets = [0, 2, 6, 12, 24, 48, 96, 999];
  const labels = ["<2h", "2-6h", "6-12h", "12-24h", "1-2d", "2-4d", "4d+"];
  const counts = new Array(labels.length).fill(0);
  hours.forEach((h) => {
    for (let i = 0; i < buckets.length - 1; i++) {
      if (h >= buckets[i] && h < buckets[i + 1]) { counts[i]++; break; }
    }
  });
  const max = Math.max(...counts, 1);
  return `<div class="bars" style="padding:0">
    ${counts.map((n, i) => `<div class="bar-row">
      <span>${labels[i]}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${(n / max) * 100}%;background:#2e7fb8"></div></div>
      <span class="n">${n}</span>
    </div>`).join("")}
  </div>`;
}
