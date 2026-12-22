// Daily keepalive. Supabase pauses a free project after about a week without
// activity, so this reads one row every morning; the read is enough to count as
// activity, and it also tells us the database is answering.
const URL_BASE = process.env.SUPABASE_URL || "https://rcttskqyygnolyfebvsc.supabase.co";
const KEY = process.env.SUPABASE_ANON_KEY || "sb_publishable_1dBg1IX1jx7WJTmtfDmw3A_Lkl46IbD";

export default async function handler(req, res) {
  const started = Date.now();
  try {
    const r = await fetch(`${URL_BASE}/rest/v1/reports?select=id&limit=1`, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
    });
    const body = await r.text();
    res.setHeader("cache-control", "no-store");
    res.status(200).json({
      ok: r.ok,
      database: r.status,
      ms: Date.now() - started,
      at: new Date().toISOString(),
      sample: body.slice(0, 120),
    });
  } catch (error) {
    res.setHeader("cache-control", "no-store");
    res.status(200).json({ ok: false, error: String(error), at: new Date().toISOString() });
  }
}
