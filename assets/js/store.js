// Data layer facade.
//
// The app talks only to this module. It forwards to one of two implementations:
//
//   store-local.js   the seed file + a localStorage overlay (the demo, and the
//                    only path that runs while CONFIG.supabase is null)
//   store-remote.js  a Supabase project, so a report is shared and survives a
//                    refresh on any device
//
// Views import from here and never learn which one is live. Swapping backends is
// therefore a config change, not a rewrite.

import { CONFIG } from "./config.js?v=202612222127";

const listeners = new Set();
let impl = null;
let ready = null;

export function backendName() {
  return CONFIG.supabase ? "supabase" : "local";
}

export function isShared() {
  return !!CONFIG.supabase;
}

async function load() {
  if (!impl) {
    impl = CONFIG.supabase ? await import("./store-remote.js?v=202612222127") : await import("./store-local.js?v=202612222127");
    impl.subscribe(() => listeners.forEach((fn) => fn(getState())));
  }
  return impl;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function init(force) {
  if (!ready || force) ready = load().then((m) => m.init(force));
  return ready;
}

export const getState = () => (impl ? impl.getState() : { meta: null, districts: [], reports: [] });
export const reports = () => (impl ? impl.reports() : []);
export const districts = () => (impl ? impl.districts() : []);
export const meta = () => (impl ? impl.meta() : null);
export const byId = (id) => (impl ? impl.byId(id) : null);
export const isLocal = (id) => (impl ? !!impl.isLocal && impl.isLocal(id) : false);
export const districtOf = (lat, lng) => (impl ? impl.districtOf(lat, lng) : null);
export const densityAt = (lat, lng) => (impl ? impl.densityAt(lat, lng) : 8000);
export const nextId = () => (impl ? impl.nextId() : "HAY-…");

export async function addReport(data) { await load(); return impl.addReport(data); }
export async function updateStatus(id, status, by, note) { await load(); return impl.updateStatus(id, status, by, note); }
export async function assign(id, team) { await load(); return impl.assign(id, team); }
export async function merge(childId, parentId) { await load(); return impl.merge(childId, parentId); }
export function auditLog() { return impl ? impl.auditLog() : []; }
export async function reset() { await load(); return impl.reset(); }

export async function crews() { await load(); return impl.crews ? impl.crews() : []; }
export async function staff() { await load(); return impl.staff ? impl.staff() : []; }
export async function createStaff(payload) {
  await load();
  if (!impl.createStaff) throw new Error("staff accounts need the shared backend");
  return impl.createStaff(payload);
}
export async function setStaffCrew(userId, crewId) {
  await load();
  if (!impl.setStaffCrew) throw new Error("staff accounts need the shared backend");
  return impl.setStaffCrew(userId, crewId);
}
export async function confirm(id) {
  await load();
  if (impl.confirm) return impl.confirm(id);
  return null;
}
