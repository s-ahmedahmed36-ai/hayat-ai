#!/usr/bin/env node
// Load the demo seed into Supabase.
//
//   SUPABASE_URL=https://<ref>.supabase.co \
//   SUPABASE_SERVICE_KEY=<service-role key> \
//   node supabase/seed.mjs
//
// The service-role key bypasses RLS, so it is read from the environment and
// never written into the repository, a file, or a chat message. Every row is
// inserted with is_demo = true so the UI can label it as sample data.

import { readFile } from "node:fs/promises";

const URL_BASE = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_KEY;
if (!URL_BASE || !KEY) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_KEY are required");
  process.exit(1);
}

const seed = JSON.parse(await readFile(new URL("../data/seed.json", import.meta.url), "utf8"));

async function post(path, rows) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    method: "POST",
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(rows),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res;
}

const districts = seed.districts.map((d) => ({
  id: d.id, name_en: d.name_en, name_ar: d.name_ar, lat: d.lat, lng: d.lng, population_proxy: d.population_proxy,
}));
await post("districts", districts);
console.log(`districts: ${districts.length}`);

const reports = seed.reports.map((r) => ({
  id: r.id,
  category: r.category,
  description_ar: r.description.ar,
  description_en: r.description.en,
  lat: r.lat, lng: r.lng,
  district_id: r.district_id,
  status: r.status,
  ai_engine: r.ai ? r.ai.engine : null,
  ai_confidence: r.ai ? r.ai.confidence : null,
  ai_predicted: r.ai ? r.ai.predicted : null,
  ai_corrected: r.ai ? !!r.ai.corrected : false,
  anonymous: r.anonymous,
  confirmations: r.confirmations || 0,
  created_at: r.created_at,
  updated_at: r.updated_at,
  resolved_at: r.resolved_at,
  is_demo: true,
}));

// insert in chunks so one bad row does not lose the batch
for (let i = 0; i < reports.length; i += 25) {
  await post("reports", reports.slice(i, i + 25));
  console.log(`reports: ${Math.min(i + 25, reports.length)}/${reports.length}`);
}

// history comes from the seed, but the live system writes it with a trigger;
// for demo rows we replay the seed history explicitly.
const events = seed.reports.flatMap((r) =>
  (r.history || []).map((h) => ({
    report_id: r.id, kind: "status", to_status: h.status, note: h.note, actor_name: h.by, at: h.at,
  })));
for (let i = 0; i < events.length; i += 100) {
  await post("report_events", events.slice(i, i + 100));
}
console.log(`events: ${events.length}`);
console.log("done");
