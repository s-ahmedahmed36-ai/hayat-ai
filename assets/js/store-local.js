// Data layer: seed file + a local overlay of everything the user does.
// In a server deployment this module is the only file that changes (fetch -> API).

import { haversine } from "./util.js?v=202612222127";

const SEED_URL = "data/seed.json";
const LS_KEY = "hayat.overlay.v1";
const EMPTY = () => ({ version: 1, created: [], patches: {}, merged: {}, feedback: [] });

const listeners = new Set();
let state = { meta: null, districts: [], reports: [] };
let seedReports = [];
let overlay = EMPTY();
let ready = false;

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach((fn) => fn(state)); }

function loadOverlay() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) overlay = Object.assign(EMPTY(), JSON.parse(raw));
  } catch (e) { overlay = EMPTY(); }
}
function saveOverlay() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(overlay)); } catch (e) {}
}

function rebuild() {
  const byId = new Map(seedReports.map((r) => [r.id, { ...r }]));
  for (const [id, patch] of Object.entries(overlay.patches || {})) {
    const r = byId.get(id);
    if (r) Object.assign(r, patch);
  }
  for (const [child, parent] of Object.entries(overlay.merged || {})) {
    const r = byId.get(child);
    if (r) { r.merged_into = parent; r.status = "rejected"; }
  }
  const created = (overlay.created || []).map((r) => {
    const merged = overlay.merged && overlay.merged[r.id];
    return merged ? { ...r, merged_into: merged, status: "rejected" } : { ...r };
  });
  state.reports = [...created, ...seedReports.map((r) => byId.get(r.id))];
  emit();
}

export async function init(force) {
  if (ready && !force) return state;
  loadOverlay();
  const res = await fetch(SEED_URL, { cache: "no-cache" });
  const seed = await res.json();
  state.meta = seed.meta;
  state.districts = seed.districts;
  seedReports = seed.reports;
  ready = true;
  rebuild();
  return state;
}

export const getState = () => state;
export const reports = () => state.reports;
export const districts = () => state.districts;
export const meta = () => state.meta;
export const byId = (id) => state.reports.find((r) => r.id === id) || null;
export const isLocal = (id) => (overlay.created || []).some((c) => c.id === id);

export function districtOf(lat, lng) {
  let best = null, bestD = Infinity;
  for (const d of state.districts) {
    const dist = haversine(lat, lng, d.lat, d.lng);
    if (dist < bestD) { bestD = dist; best = d; }
  }
  return best;
}
export function densityAt(lat, lng) {
  const d = districtOf(lat, lng);
  return d ? d.population_proxy : 8000;
}
export function nextId() {
  const nums = state.reports.map((r) => parseInt(String(r.id).replace(/[^0-9]/g, ""), 10)).filter((n) => !Number.isNaN(n));
  return "HAY-" + (Math.max(1000, ...nums) + 1);
}

export function addReport(data) {
  const id = nextId();
  const now = new Date().toISOString();
  const report = {
    id,
    category: data.category,
    description: { ar: data.description || "", en: data.description || "" },
    lat: data.lat, lng: data.lng,
    district_id: (districtOf(data.lat, data.lng) || {}).id,
    photo: data.photo || null,
    status: "submitted",
    created_at: now, updated_at: now, resolved_at: null,
    ai: data.ai || { engine: "manual", confidence: null, predicted: null, corrected: false, corrected_to: null },
    assigned_to: null,
    anonymous: !!data.anonymous,
    reporter: data.anonymous ? null : "You",
    confirmations: 0,
    address: data.address || null,
    local: true,
    history: [{ at: now, status: "submitted", by: "Citizen", note: "Report submitted from the web app." }],
  };
  overlay.created = [report, ...(overlay.created || [])];
  saveOverlay();
  rebuild();
  return report;
}

function patchReport(id, patch) {
  const created = (overlay.created || []).find((c) => c.id === id);
  if (created) Object.assign(created, patch);
  else overlay.patches[id] = Object.assign({}, overlay.patches[id], patch);
  saveOverlay();
  rebuild();
}

export function updateStatus(id, status, by, note) {
  const r = byId(id);
  if (!r) return null;
  const now = new Date().toISOString();
  const history = [...(r.history || []), { at: now, status, by: by || "Ops", note: note || "" }];
  const patch = { status, updated_at: now, history };
  if (status === "resolved") patch.resolved_at = now;
  patchReport(id, patch);
  return byId(id);
}

export function assign(id, team) {
  const r = byId(id);
  if (!r) return null;
  const now = new Date().toISOString();
  const history = [...(r.history || []), { at: now, status: r.status, by: "Ops", note: `Assigned to ${team}.` }];
  patchReport(id, { assigned_to: team, updated_at: now, history });
  return byId(id);
}

export function merge(childId, parentId) {
  overlay.merged = overlay.merged || {};
  overlay.merged[childId] = parentId;
  saveOverlay();
  rebuild();
  return byId(parentId);
}

export function auditLog() {
  const rows = [];
  for (const r of state.reports) {
    if (r.merged_into) continue;
    for (const h of r.history || []) rows.push({ ...h, id: r.id, category: r.category });
  }
  rows.sort((a, b) => new Date(b.at) - new Date(a.at));
  return rows;
}

export async function reset() {
  overlay = EMPTY();
  saveOverlay();
  await init(true);
  return state;
}

// ---------- staff ----------
// The local store has no accounts: roles are a preview switch, so these exist
// only so the admin screen can explain that it needs the shared backend.
export function crews() {
  const names = new Set();
  for (const r of state.reports) if (r.assigned_to) names.add(r.assigned_to);
  return [...names].sort().map((name, i) => ({ id: "demo-crew-" + i, name, categories: [], active: true }));
}
export function staff() { return []; }
export function createStaff() { throw new Error("staff accounts need the shared backend"); }
export function setStaffCrew() { throw new Error("staff accounts need the shared backend"); }
