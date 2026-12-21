#!/usr/bin/env node
// Proof that data is genuinely shared and that roles are enforced by the database.
//
//   SUPABASE_URL=... SUPABASE_ANON_KEY=... \
//   SUPABASE_EMAIL_A=... SUPABASE_PASSWORD_A=... \
//   SUPABASE_EMAIL_B=... SUPABASE_PASSWORD_B=... \
//   node supabase/e2e-shared.mjs
//
// What it proves, in order:
//   1. account A creates a report;
//   2. account B, a separate session, reads it back  -> shared state;
//   3. account B (citizen) cannot change that report's status -> RLS enforced;
//   4. account B cannot forge an audit event -> history is append-only;
//   5. account A can, if A is staff -> the permission is real, not UI-only.
//
// Exit code 0 only if every assertion holds. Nothing is written to the live site.

const URL_BASE = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_ANON_KEY;
const A = { email: process.env.SUPABASE_EMAIL_A, password: process.env.SUPABASE_PASSWORD_A };
const B = { email: process.env.SUPABASE_EMAIL_B, password: process.env.SUPABASE_PASSWORD_B };

for (const [name, v] of Object.entries({ SUPABASE_URL: URL_BASE, SUPABASE_ANON_KEY: KEY,
  SUPABASE_EMAIL_A: A.email, SUPABASE_PASSWORD_A: A.password,
  SUPABASE_EMAIL_B: B.email, SUPABASE_PASSWORD_B: B.password })) {
  if (!v) { console.error(`missing ${name}`); process.exit(2); }
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
}

async function signIn(creds) {
  const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email: creds.email, password: creds.password }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`sign-in failed for ${creds.email}: ${body.error_description || body.msg || res.status}`);
  return body.access_token;
}

const api = (token) => async (path, init = {}) => {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, ok: res.ok, body };
};

const tokenA = await signIn(A);
const tokenB = await signIn(B);
const asA = api(tokenA);
const asB = api(tokenB);

const created = await asA("reports", {
  method: "POST",
  body: JSON.stringify({
    category: "road_damage",
    description_en: "e2e proof: pothole outside the test address",
    description_ar: "إثبات: حفرة أمام عنوان الاختبار",
    lat: 30.0444, lng: 31.2357,
    district_id: "downtown",
    anonymous: true,
  }),
});
check("account A can create a report", created.ok, created.ok ? created.body[0].id : JSON.stringify(created.body));
const id = created.body && created.body[0] && created.body[0].id;
if (!id) { console.error("no report id, stopping"); process.exit(1); }

const seenByB = await asB(`reports?id=eq.${id}&select=id,status,description_en`);
check("account B sees A's report (shared state)", seenByB.ok && seenByB.body.length === 1,
  seenByB.ok ? `${seenByB.body.length} row` : JSON.stringify(seenByB.body));

const citizenUpdate = await asB(`reports?id=eq.${id}`, {
  method: "PATCH",
  body: JSON.stringify({ status: "resolved" }),
});
const citizenBlocked = !citizenUpdate.ok || (Array.isArray(citizenUpdate.body) && citizenUpdate.body.length === 0);
check("account B (citizen) cannot change the status", citizenBlocked,
  `HTTP ${citizenUpdate.status}`);

const forge = await asB("report_events", {
  method: "POST",
  body: JSON.stringify({ report_id: id, kind: "status", to_status: "resolved", note: "forged" }),
});
check("account B cannot forge an audit event", !forge.ok, `HTTP ${forge.status}`);

const asAUpdate = await asA(`reports?id=eq.${id}`, {
  method: "PATCH",
  body: JSON.stringify({ status: "under_review" }),
});
const staffWorked = asAUpdate.ok && Array.isArray(asAUpdate.body) && asAUpdate.body.length === 1;
check("account A can triage (staff role is real)", staffWorked, `HTTP ${asAUpdate.status}`);

const events = await asB(`report_events?report_id=eq.${id}&select=kind,to_status,at&order=at.asc`);
check("the status change wrote a history row", events.ok && events.body.length >= 2,
  events.ok ? `${events.body.length} events` : JSON.stringify(events.body));

const cleanup = await asA(`reports?id=eq.${id}`, { method: "DELETE" });
console.log(`cleanup: ${cleanup.status} (delete is not granted to clients, so this is expected to fail)`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
