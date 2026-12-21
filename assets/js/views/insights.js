// Insights: duplicates, hotspots, anomalies, response time, and the time-lapse map.
import { el, esc, toast } from "../util.js?v=202612212306";
import { t, getLang, fmtDate, fmtNum } from "../i18n.js?v=202612212306";
import { reports, districts, merge, byId } from "../store.js?v=202612212306";
import { priority, LEVEL_COLOR } from "../priority.js?v=202612212306";
import { duplicateClusters } from "../dedupe.js?v=202612212306";
import { hotspots, weekly, anomalies, responseHours, median, byDistrict, byHour, active, byCategory } from "../insights.js?v=202612212306";
import { makeMap, drawPins } from "../mapkit.js?v=202612212306";
import { CAT_COLORS, catLabel, priBadge, statusChip } from "../components.js?v=202612212306";

export function renderInsights(root, state, go, params) {
  const all = reports();
  const act = active(all);
  const clusters = duplicateClusters(all);
  const spots = hotspots(all, districts()).slice(0, 8);
  const weeks = weekly(all, 16);
  const anom = anomalies(weeks);
  const rh = responseHours(all);
  const hours = byHour(all);
  const rows = byDistrict(all, districts());

  root.innerHTML = `<div class="wrap page">
    <div class="page-head">
      <div><h1>${esc(t("ins.title"))}</h1><p>${esc(t("ins.lede"))}</p></div>
      <span class="pill pill-demo">${esc(t("demo.pill"))}</span>
    </div>

    <div class="dash-grid-3" style="margin-top:0">
      <div class="card card-pad">
        <div class="tiny dim">${esc(t("ins.response"))}</div>
        <div style="font-family:var(--display);font-size:34px;font-weight:620;letter-spacing:-.03em;margin-top:6px">${median(rh)?.toFixed(1) || "—"}<small style="font-size:14px;color:var(--text-3)"> h</small></div>
        <div class="small dim" style="margin-top:6px">${esc(t("ins.response.hint"))}</div>
      </div>
      <div class="card card-pad">
        <div class="tiny dim">${esc(t("ins.dupes"))}</div>
        <div style="font-family:var(--display);font-size:34px;font-weight:620;letter-spacing:-.03em;margin-top:6px">${fmtNum(clusters.length)}</div>
        <div class="small dim" style="margin-top:6px">${fmtNum(clusters.reduce((s, c) => s + c.members.length, 0))} reports in ${fmtNum(clusters.length)} clusters</div>
      </div>
      <div class="card card-pad">
        <div class="tiny dim">${esc(t("ins.anomaly"))}</div>
        <div style="font-family:var(--display);font-size:34px;font-weight:620;letter-spacing:-.03em;margin-top:6px">${fmtNum(anom.length)}</div>
        <div class="small dim" style="margin-top:6px">${anom.length ? esc(fmtDate(anom[0].week.start)) : esc(t("ins.anomaly.none"))}</div>
      </div>
    </div>

    <div class="dash-grid" style="margin-top:18px">
      <div class="card">
        <div class="card-head"><div class="card-title">${esc(t("ins.twin"))}</div>
          <div class="row" style="gap:8px">
            <span class="small dim" id="twin-date">—</span>
            <button class="btn btn-sm btn-primary" id="play">▶ ${esc(t("ins.twin"))}</button>
          </div>
        </div>
        <div id="twin-map" style="height:380px"></div>
      </div>
      <div class="card">
        <div class="card-head"><div class="card-title">${esc(t("ins.hotspots"))}</div></div>
        <div style="padding:8px 6px 12px">
          <table class="ltable">
            <thead><tr><th>${esc(t("common.area"))}</th><th>30d</th><th>base</th><th>×</th></tr></thead>
            <tbody>
              ${spots.map((s) => `<tr>
                <td>${esc(getLang() === "ar" ? s.district.name_ar : s.district.name_en)}</td>
                <td>${s.last30}</td>
                <td class="dim">${s.baseline}</td>
                <td><span class="badge ${s.ratio >= 1.5 ? "badge-high" : s.ratio >= 1 ? "badge-medium" : "badge-low"}">${s.ratio.toFixed(2)}×</span></td>
              </tr>`).join("")}
            </tbody>
          </table>
          <div class="small dim" style="padding:8px 14px 0">${esc(t("ins.hotspots.hint"))}</div>
        </div>
      </div>
    </div>

    <div class="dash-grid" style="margin-top:18px">
      <div class="card">
        <div class="card-head"><div class="card-title">${esc(t("ins.dupes"))}</div><span class="small dim">${fmtNum(clusters.length)}</span></div>
        <div id="dupes" style="padding:8px 14px 16px;display:grid;gap:12px;max-height:420px;overflow:auto">
          ${clusters.length ? clusters.map((c) => clusterCard(c)).join("") : `<div class="empty small">${esc(t("ins.dupes.none"))}</div>`}
        </div>
      </div>
      <div class="stack" style="gap:18px">
        <div class="card">
          <div class="card-head"><div class="card-title">${esc(t("ins.anomaly"))}</div></div>
          <div style="padding:12px 16px">
            ${anom.length ? anom.slice(0, 5).map((a) => `<div class="row-between" style="padding:7px 0;border-bottom:1px solid var(--line-soft)">
              <span class="small">${esc(fmtDate(a.week.start))}</span>
              <span class="small dim">${a.week.count} vs ${a.mean.toFixed(1)} avg</span>
              <span class="badge ${a.z > 0 ? "badge-high" : "badge-low"}">z ${a.z}</span>
            </div>`).join("") : `<div class="empty small">${esc(t("ins.anomaly.none"))}</div>`}
          </div>
        </div>
        <div class="card">
          <div class="card-head"><div class="card-title">${esc(t("ins.bytime"))}</div></div>
          <div style="padding:14px 16px">${hourChart(hours)}</div>
        </div>
      </div>
    </div>
  </div>`;

  root.querySelectorAll("[data-merge]").forEach((b) => b.addEventListener("click", async () => {
    const parent = b.dataset.merge;
    const kids = JSON.parse(b.dataset.kids || "[]");
    for (const k of kids) await merge(k, parent);
    toast(`${kids.length} ${t("ins.merged")} → ${parent}`);
    renderInsights(root, state, go, params);
  }));

  // time-lapse map
  const node = root.querySelector("#twin-map");
  if (node && window.L) {
    const map = makeMap(node, { center: [30.05, 31.25], zoom: 11, dark: false, interactive: true });
    const sorted = act.slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    const start = new Date(sorted[0]?.created_at || Date.now()).getTime();
    const end = Date.now();
    let cursor = start;
    let timer = null;
    const label = root.querySelector("#twin-date");
    const playBtn = root.querySelector("#play");
    const draw = () => {
      const items = sorted.filter((r) => new Date(r.created_at).getTime() <= cursor)
        .map((r) => ({ report: r, priority: priority(r, all) }));
      drawPins(map, items, { cluster: true, radius: 4.5 });
      label.textContent = fmtDate(new Date(cursor).toISOString());
    };
    cursor = end; draw();
    playBtn.addEventListener("click", () => {
      if (timer) { clearInterval(timer); timer = null; playBtn.textContent = "▶ " + t("ins.twin"); return; }
      cursor = start;
      playBtn.textContent = "❚❚";
      timer = setInterval(() => {
        cursor += (end - start) / 60;
        if (cursor >= end) { cursor = end; clearInterval(timer); timer = null; playBtn.textContent = "▶ " + t("ins.twin"); }
        draw();
      }, 70);
    });
    setTimeout(() => map.invalidateSize(), 60);
  }
}

function clusterCard(c) {
  const lead = c.lead;
  const kids = c.members.slice(1).map((m) => m.id);
  return `<div style="border:1px solid var(--line);border-radius:14px;padding:12px">
    <div class="row-between" style="margin-bottom:8px">
      <div class="row" style="gap:8px">
        <span class="mono dim">${esc(lead.id)}</span>
        <span class="pill" style="background:${(CAT_COLORS[lead.category] || "#999")}14;color:${CAT_COLORS[lead.category]}">${catLabel(lead.category)}</span>
        <span class="pill">${c.members.length} reports · ${Math.round(c.radius)} m</span>
      </div>
      <button class="btn btn-sm btn-ghost" data-merge="${esc(lead.id)}" data-kids='${JSON.stringify(kids)}'>${esc(t("ins.merge"))}</button>
    </div>
    <div class="small dim" style="margin-bottom:6px">${esc(lead.description.en || lead.description.ar || "")}</div>
    <div class="row" style="gap:6px;flex-wrap:wrap">
      ${c.members.map((m) => `<span class="pill" style="font-size:11px">${esc(m.id)} · ${esc(fmtDate(m.created_at))}</span>`).join("")}
    </div>
  </div>`;
}

function hourChart(hours) {
  const max = Math.max(...hours, 1);
  const w = 420, h = 110, bw = w / 24;
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}">
    ${hours.map((n, i) => {
      const bh = (n / max) * (h - 22);
      return `<rect x="${(i * bw + 2).toFixed(1)}" y="${(h - 18 - bh).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="#0e8f7c" opacity="${0.45 + (n / max) * 0.55}"/>`;
    }).join("")}
    ${[0, 6, 12, 18, 23].map((i) => `<text x="${(i * bw + bw / 2).toFixed(1)}" y="${h - 5}" font-size="8" fill="#6c7d8c" text-anchor="middle">${i}:00</text>`).join("")}
  </svg>`;
}
