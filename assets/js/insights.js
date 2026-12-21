// Analytics layer: everything the dashboard and Insights screens show.
// All of it is computed from the same report list the map shows.

const DAY = 86400000;

export const OPEN_STATUSES = ["submitted", "under_review", "assigned", "in_progress"];

export function active(reports) {
  return reports.filter((r) => !r.merged_into);
}

export function statusCounts(reports) {
  const out = { submitted: 0, under_review: 0, assigned: 0, in_progress: 0, resolved: 0, rejected: 0 };
  for (const r of active(reports)) out[r.status] = (out[r.status] || 0) + 1;
  return out;
}

export function byCategory(reports) {
  const out = {};
  for (const r of active(reports)) out[r.category] = (out[r.category] || 0) + 1;
  return out;
}

export function byDistrict(reports, districts) {
  const out = new Map(districts.map((d) => [d.id, { district: d, total: 0, open: 0, resolved: 0, cats: {} }]));
  for (const r of active(reports)) {
    const row = out.get(r.district_id);
    if (!row) continue;
    row.total++;
    if (OPEN_STATUSES.includes(r.status)) row.open++;
    if (r.status === "resolved") row.resolved++;
    row.cats[r.category] = (row.cats[r.category] || 0) + 1;
  }
  return Array.from(out.values()).sort((a, b) => b.total - a.total);
}

export function weekly(reports, weeks = 14, now = Date.now()) {
  const buckets = [];
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  for (let i = weeks - 1; i >= 0; i--) {
    const start = new Date(end.getTime() - i * 7 * DAY);
    buckets.push({ start, end: new Date(start.getTime() + 7 * DAY), count: 0 });
  }
  for (const r of active(reports)) {
    const t = new Date(r.created_at).getTime();
    for (const b of buckets) {
      if (t >= b.start.getTime() && t < b.end.getTime()) { b.count++; break; }
    }
  }
  return buckets;
}

export function responseHours(reports) {
  const out = [];
  for (const r of active(reports)) {
    const first = (r.history || []).find((h) => h.status && h.status !== "submitted");
    if (!first) continue;
    const h = (new Date(first.at) - new Date(r.created_at)) / 3600000;
    if (h >= 0 && h < 24 * 60) out.push(h);
  }
  return out.sort((a, b) => a - b);
}

export function resolveHours(reports) {
  const out = [];
  for (const r of active(reports)) {
    if (!r.resolved_at) continue;
    out.push((new Date(r.resolved_at) - new Date(r.created_at)) / 3600000);
  }
  return out.sort((a, b) => a - b);
}

export function percentile(arr, p) {
  if (!arr.length) return null;
  const idx = Math.min(arr.length - 1, Math.max(0, Math.round((p / 100) * (arr.length - 1))));
  return arr[idx];
}

export function median(arr) { return percentile(arr, 50); }

export function hotspots(reports, districts) {
  const now = Date.now();
  const rows = byDistrict(reports, districts);
  return rows.map((row) => {
    const members = active(reports).filter((r) => r.district_id === row.district.id);
    const last30 = members.filter((r) => now - new Date(r.created_at) < 30 * DAY).length;
    const prior90 = members.filter((r) => {
      const age = now - new Date(r.created_at);
      return age >= 30 * DAY && age < 120 * DAY;
    }).length;
    const baseline = prior90 / 3; // 90 days -> per 30 days
    const ratio = baseline > 0 ? last30 / baseline : last30 > 0 ? 2 : 0;
    return { ...row, last30, baseline: Math.round(baseline * 10) / 10, ratio };
  }).filter((r) => r.last30 > 0).sort((a, b) => b.ratio - a.ratio);
}

export function anomalies(weeks) {
  const counts = weeks.map((w) => w.count);
  if (counts.length < 6) return [];
  const out = [];
  counts.forEach((c, i) => {
    const others = counts.filter((_, j) => j !== i);
    const mean = others.reduce((a, b) => a + b, 0) / others.length;
    const sd = Math.sqrt(others.reduce((a, b) => a + (b - mean) ** 2, 0) / others.length) || 1;
    const z = (c - mean) / sd;
    if (Math.abs(z) >= 1.4) out.push({ index: i, week: weeks[i], z: Math.round(z * 100) / 100, mean });
  });
  return out.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
}

export function byHour(reports) {
  const buckets = Array.from({ length: 24 }, () => 0);
  for (const r of active(reports)) buckets[new Date(r.created_at).getHours()]++;
  return buckets;
}

export function kpis(reports) {
  const counts = statusCounts(reports);
  const open = counts.submitted + counts.under_review + counts.assigned + counts.in_progress;
  const now = Date.now();
  const resolvedLast7 = active(reports).filter((r) => r.resolved_at && now - new Date(r.resolved_at) < 7 * DAY).length;
  const rh = responseHours(reports);
  return {
    open,
    criticalOpen: active(reports).filter((r) => OPEN_STATUSES.includes(r.status) && r._level === "critical").length,
    medianResponse: median(rh),
    resolvedLast7,
    counts,
  };
}

export function slaState(report, targetHours = 48) {
  if (report.status === "resolved" || report.status === "rejected") return "done";
  const age = (Date.now() - new Date(report.created_at)) / 3600000;
  return age > targetHours ? "overdue" : "ok";
}

export function seriesForDistrict(reports, districtId, weeks = 12) {
  const subset = active(reports).filter((r) => r.district_id === districtId);
  return weekly(subset, weeks);
}
