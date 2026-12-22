// Supabase-backed data layer.
//
// Same exported surface as store.js, so views do not change. It is imported only
// when config.js carries a project URL and anon key; until then the local store
// is the one that runs and the live site is unaffected.
//
// Status: written, NOT yet exercised against a live project.

import { CONFIG } from "./config.js?v=202612222127";

let clientPromise = null;
let state = { meta: null, districts: [], reports: [], audit: [] };
const listeners = new Set();
let channel = null;

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach((fn) => fn(state)); }

async function client() {
  if (!clientPromise) {
    clientPromise = (async () => {
      const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
      return createClient(CONFIG.supabase.url, CONFIG.supabase.anonKey, {
        auth: { persistSession: true, autoRefreshToken: true },
      });
    })();
  }
  return clientPromise;
}

// A stored photo is either a path inside the public bucket or a static demo file.
const photoUrl = (path) => {
  if (!path) return null;
  if (/^(https?:|data:|assets\/)/.test(path)) return path;
  return `${CONFIG.supabase.url}/storage/v1/object/public/report-photos/${path}`;
};

const dataUrlToBlob = (dataUrl) => {
  if (!dataUrl || !dataUrl.startsWith("data:")) return null;
  const [head, body] = dataUrl.split(",");
  const mime = (head.match(/data:([^;]+)/) || [])[1] || "image/jpeg";
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
};

// ---------- mapping: database row <-> view shape ----------
const rowToReport = (row) => ({
  id: row.id,
  category: row.category,
  description: { ar: row.description_ar || "", en: row.description_en || "" },
  lat: row.lat, lng: row.lng,
  district_id: row.district_id,
  photo: row.report_media && row.report_media.length ? photoUrl(row.report_media[0].storage_path) : null,
  status: row.status,
  created_at: row.created_at,
  updated_at: row.updated_at,
  resolved_at: row.resolved_at,
  ai: row.ai_engine
    ? { engine: row.ai_engine, confidence: Number(row.ai_confidence), predicted: row.ai_predicted, corrected: row.ai_corrected }
    : null,
  assigned_to: row.crews ? row.crews.name : null,
  assigned_crew: row.assigned_crew,
  anonymous: row.anonymous,
  confirmations: row.confirmations,
  merged_into: row.merged_into || undefined,
  address: row.address || undefined,
  priority_score: row.priority_score,
  priority_level: row.priority_level,
  history: (row.report_events || [])
    .slice()
    .sort((a, b) => new Date(a.at) - new Date(b.at))
    .map((e) => ({ at: e.at, status: e.to_status || e.from_status || "submitted", by: e.actor_name || "system", note: e.note || "" })),
});

const REPORT_SELECT = "*, crews(name), report_media(storage_path, mime_type), report_events(kind, from_status, to_status, note, actor_name, at)";

// ---------- lifecycle ----------
export async function init() {
  const sb = await client();
  const [districtsRes, reportsRes] = await Promise.all([
    sb.from("districts").select("*").order("name_en"),
    sb.from("reports").select(REPORT_SELECT).is("deleted_at", null).order("created_at", { ascending: false }).limit(2000),
  ]);
  if (districtsRes.error) throw districtsRes.error;
  if (reportsRes.error) throw reportsRes.error;

  state.districts = (districtsRes.data || []).map((d) => ({
    id: d.id, name_en: d.name_en, name_ar: d.name_ar, lat: d.lat, lng: d.lng, population_proxy: d.population_proxy,
  }));
  state.reports = (reportsRes.data || []).map(rowToReport);
  state.meta = { name: "HAYAT AI", live: true };
  await refreshAudit();

  if (!channel) {
    channel = sb.channel("reports-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "reports" }, async () => { await refresh(); })
      .subscribe();
  }
  emit();
  return state;
}

async function refresh() {
  const sb = await client();
  const { data, error } = await sb.from("reports").select(REPORT_SELECT)
    .is("deleted_at", null).order("created_at", { ascending: false }).limit(2000);
  if (error) return;
  state.reports = (data || []).map(rowToReport);
  emit();
  refreshAudit();
}

export const getState = () => state;
export const reports = () => state.reports;
export const districts = () => state.districts;
export const meta = () => state.meta;
export const byId = (id) => state.reports.find((r) => r.id === id) || null;

export function districtOf(lat, lng) {
  let best = null, bestD = Infinity;
  for (const d of state.districts) {
    const dist = (d.lat - lat) ** 2 + (d.lng - lng) ** 2;
    if (dist < bestD) { bestD = dist; best = d; }
  }
  return best;
}
export function densityAt(lat, lng) {
  const d = districtOf(lat, lng);
  return d ? d.population_proxy : 8000;
}
export function nextId() { return "HAY-…"; } // the database assigns the id

// ---------- writes ----------
export async function addReport(data) {
  const sb = await client();
  // A visitor with no account still has to be somebody the database can trust:
  // an anonymous Supabase session gives them a real uid, and row level security
  // still limits them to creating reports, never to triaging them.
  let { data: { session } } = await sb.auth.getSession();
  if (!session) {
    const { error: anonError } = await sb.auth.signInAnonymously();
    if (anonError) throw anonError;
  }
  const { data: { user } } = await sb.auth.getUser();
  const row = {
    category: data.category,
    description_ar: data.description || null,
    description_en: data.description || null,
    lat: data.lat, lng: data.lng,
    district_id: (districtOf(data.lat, data.lng) || {}).id,
    anonymous: !!data.anonymous,
    address: data.address || null,
    ai_engine: data.ai ? data.ai.engine : null,
    ai_confidence: data.ai ? data.ai.confidence : null,
    ai_predicted: data.ai ? data.ai.predicted : null,
    ai_corrected: data.ai ? !!data.ai.corrected : false,
    created_by: user ? user.id : null,
  };
  const { data: inserted, error } = await sb.from("reports").insert(row).select(REPORT_SELECT).single();
  if (error) throw error;

  // the photo, if there is one, goes to the public bucket and then onto the row
  const blob = data.photoBlob || dataUrlToBlob(data.photo);
  if (blob && user) {
    const path = `${user.id}/${inserted.id}.jpg`;
    const up = await sb.storage.from("report-photos").upload(path, blob, { contentType: "image/jpeg", upsert: true });
    if (!up.error) {
      await sb.from("report_media").insert({ report_id: inserted.id, storage_path: path, mime_type: "image/jpeg", created_by: user.id });
    } else {
      console.warn("photo upload failed:", up.error.message);
    }
  }
  await refresh();
  return byId(inserted.id);
}

export async function updateStatus(id, status, by, note) {
  const sb = await client();
  const patch = { status };
  const { error } = await sb.from("reports").update(patch).eq("id", id);
  if (error) throw error;
  await refresh();
  return byId(id);
}

export async function assign(id, crewId) {
  const sb = await client();
  const { error } = await sb.from("reports").update({ assigned_crew: crewId, status: "assigned" }).eq("id", id);
  if (error) throw error;
  await refresh();
  return byId(id);
}

export async function merge(childId, parentId) {
  const sb = await client();
  const { error } = await sb.from("reports").update({ merged_into: parentId, status: "rejected" }).eq("id", childId);
  if (error) throw error;
  await refresh();
  return byId(parentId);
}

export async function confirm(id) {
  const sb = await client();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) throw new Error("sign in to confirm a report");
  const { error } = await sb.from("report_votes").insert({ report_id: id, user_id: user.id });
  if (error && error.code !== "23505") throw error; // already voted is fine
  await refresh();
}

// The audit view reads a cached copy so views can stay synchronous, exactly as
// they are against the local store. Every refresh of the reports pulls it again.
async function refreshAudit() {
  try {
    const sb = await client();
    const { data } = await sb.from("report_events")
      .select("report_id, kind, from_status, to_status, note, actor_name, at")
      .order("at", { ascending: false }).limit(200);
    state.audit = (data || []).map((e) => ({ id: e.report_id, status: e.to_status || e.from_status, by: e.actor_name, note: e.note, at: e.at }));
  } catch { /* keep the previous copy */ }
}
export const auditLog = () => state.audit;

export async function reset() { throw new Error("the remote store has no reset: reports are shared"); }

// ---------- staff ----------
export async function crews() {
  const sb = await client();
  const { data, error } = await sb.from("crews").select("id, name, categories, active").eq("active", true).order("name");
  if (error) throw error;
  return data || [];
}

export async function staff() {
  const sb = await client();
  const { data, error } = await sb.from("profiles")
    .select("id, full_name, email, role, crew_id, created_at")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function createStaff({ email, password, fullName, role, crewId }) {
  const sb = await client();
  const { data, error } = await sb.rpc("create_staff", {
    p_email: email, p_password: password, p_full_name: fullName, p_role: role, p_crew: crewId || null,
  });
  if (error) throw error;
  return data;
}

export async function setStaffCrew(userId, crewId) {
  const sb = await client();
  const { error } = await sb.rpc("set_staff_crew", { p_user: userId, p_crew: crewId || null });
  if (error) throw error;
}

// ---------- auth ----------
export async function signUp(email, password, fullName) {
  const sb = await client();
  const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name: fullName } } });
  if (error) throw error;
  return data;
}
export async function signIn(email, password) {
  const sb = await client();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}
export async function signOut() { const sb = await client(); await sb.auth.signOut(); }
export async function session() {
  const sb = await client();
  const { data } = await sb.auth.getSession();
  return data.session;
}
export async function profile() {
  const sb = await client();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data } = await sb.from("profiles").select("*").eq("id", user.id).single();
  return data;
}
