// Duplicate detection: geography + category + text similarity + time.
// Pure functions; no DOM. Used by the priority engine, the map and Insights.

import { haversine } from "./util.js?v=202612222127";

const AR_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;

export function normalise(text) {
  return String(text || "")
    .toLowerCase()
    .replace(AR_DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP = new Set([
  "في", "من", "على", "عن", "ال", "و", "مع", "هو", "هي", "ان", "أن", "اللي", "عشان", "علي", "الى", "إلى",
  "the", "a", "an", "of", "in", "on", "at", "and", "is", "it", "to", "for", "with", "this", "there",
]);

export function tokens(text) {
  return normalise(text).split(" ").filter((w) => w.length > 2 && !STOP.has(w));
}

export function jaccard(aTokens, bTokens) {
  if (!aTokens.length || !bTokens.length) return 0;
  const A = new Set(aTokens), B = new Set(bTokens);
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

export function textOf(report) {
  return (report.description && (report.description.en || report.description.ar)) || "";
}

export function pairScore(a, b, opts = {}) {
  const maxDist = opts.maxDist || 220;
  const dist = haversine(a.lat, a.lng, b.lat, b.lng);
  if (dist > maxDist) return { score: 0, dist, text: 0, days: 0 };
  const text = jaccard(tokens(textOf(a)), tokens(textOf(b)));
  const days = Math.abs(new Date(a.created_at) - new Date(b.created_at)) / 86400000;
  const geo = 1 - dist / maxDist;
  const time = Math.max(0, 1 - days / (opts.maxDays || 21));
  const cat = a.category === b.category ? 1 : 0;
  const score = 0.38 * geo + 0.34 * text + 0.14 * time + 0.14 * cat;
  return { score, dist, text, days, cat };
}

export function nearbySameProblem(report, all, opts = {}) {
  const out = [];
  for (const other of all) {
    if (other.id === report.id) continue;
    if (other.merged_into) continue;
    if (other.category !== report.category) continue;
    const p = pairScore(report, other, opts);
    if (p.dist <= (opts.radius || 160) && p.score >= (opts.min || 0.5)) out.push({ report: other, ...p });
  }
  out.sort((a, b) => b.score - a.score);
  return out;
}

export function duplicateClusters(all, opts = {}) {
  const active = all.filter((r) => !r.merged_into);
  const parent = new Map(active.map((r) => [r.id, r.id]));
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(rb, ra); };
  const edges = [];
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const p = pairScore(active[i], active[j], opts);
      if (p.score >= (opts.min || 0.56) && p.dist <= (opts.radius || 160)) {
        union(active[i].id, active[j].id);
        edges.push({ a: active[i].id, b: active[j].id, ...p });
      }
    }
  }
  const groups = new Map();
  for (const r of active) {
    const root = find(r.id);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(r);
  }
  const clusters = [];
  for (const [root, members] of groups) {
    if (members.length < 2) continue;
    members.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    const scores = edges.filter((e) => members.some((m) => m.id === e.a) && members.some((m) => m.id === e.b));
    clusters.push({
      id: root,
      members,
      lead: members[0],
      confidence: Math.min(0.99, 0.55 + 0.05 * (members.length - 1) + (scores.length ? 0.1 : 0)),
      radius: Math.max(...members.map((m) => haversine(members[0].lat, members[0].lng, m.lat, m.lng))),
    });
  }
  clusters.sort((a, b) => b.members.length - a.members.length);
  return clusters;
}
