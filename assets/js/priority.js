// Priority engine. Every score is explainable: the UI shows the same five
// factors the engine used, so a reviewer can argue with it.

import { densityAt } from "./store.js?v=202612211710";
import { nearbySameProblem, textOf } from "./dedupe.js?v=202612211710";
import { clamp } from "./util.js?v=202612211710";

export const SEVERITY_BASE = {
  water_leakage: 0.92,
  road_damage: 0.78,
  lighting: 0.64,
  waste: 0.55,
  accessibility: 0.5,
};

// Words that raise the severity of a report regardless of category.
const ESCALATORS = [
  ["سيل", 0.08], ["غرق", 0.1], ["غرقان", 0.1], ["خطر", 0.12], ["كهربا", 0.1], ["كابل", 0.08],
  ["مكشوف", 0.09], ["عميق", 0.08], ["كبير", 0.06], ["حادث", 0.1], ["عجلة", 0.05], ["مدرسة", 0.07],
  ["مستشفى", 0.07], ["أطفال", 0.08], ["اطفال", 0.08], ["كرسي", 0.06], ["عجوز", 0.06],
  ["flood", 0.1], ["hazard", 0.12], ["exposed", 0.09], ["cable", 0.08], ["deep", 0.08],
  ["school", 0.07], ["hospital", 0.07], ["children", 0.08], ["wheelchair", 0.06], ["accident", 0.1],
  ["large", 0.06], ["major", 0.07], ["dangerous", 0.1],
];

export const WEIGHTS = { severity: 0.32, impact: 0.2, age: 0.2, repeat: 0.14, confidence: 0.14 };

export function severityOf(report) {
  const base = SEVERITY_BASE[report.category] || 0.5;
  const text = (textOf(report) + " " + (report.address || "")).toLowerCase();
  let boost = 0;
  for (const [word, w] of ESCALATORS) if (text.includes(word)) boost += w;
  return clamp(base + Math.min(boost, 0.22), 0, 1);
}

export function ageDays(report, now = Date.now()) {
  const end = report.resolved_at ? new Date(report.resolved_at).getTime() : now;
  return Math.max(0, (end - new Date(report.created_at).getTime()) / 86400000);
}

export function priority(report, all = [], now = Date.now()) {
  const severity = severityOf(report);
  const density = densityAt(report.lat, report.lng);
  const impact = clamp((Math.log10(Math.max(2000, density)) - Math.log10(3000)) / (Math.log10(35000) - Math.log10(3000)), 0, 1);
  const age = clamp(ageDays(report, now) / 30, 0, 1);
  const dupes = nearbySameProblem(report, all, { radius: 150, min: 0.5 });
  const repeat = clamp(dupes.length / 3, 0, 1);
  const confidence = report.ai && report.ai.corrected
    ? 1
    : clamp((report.ai && report.ai.confidence) || 0.6, 0, 1);

  const factors = [
    { key: "severity", value: severity },
    { key: "impact", value: impact },
    { key: "age", value: age },
    { key: "repeat", value: repeat },
    { key: "confidence", value: confidence },
  ].map((f) => ({ ...f, weight: WEIGHTS[f.key], contribution: f.value * WEIGHTS[f.key] * 100 }));

  const score = Math.round(factors.reduce((s, f) => s + f.contribution, 0));
  const level = score >= 78 ? "critical" : score >= 64 ? "high" : score >= 46 ? "medium" : "low";
  return { score, level, factors, dupes: dupes.length, density };
}

export const LEVEL_COLOR = {
  critical: "#d23b47",
  high: "#e07423",
  medium: "#c09329",
  low: "#2f9469",
};

export function priorityOf(report, all) {
  const p = priority(report, all);
  return p;
}
