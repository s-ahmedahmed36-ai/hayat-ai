# Shared state and real accounts — the smallest honest backend

Current state: static site, data in the visitor's browser. Two phones do not see each other's
reports, and the role switch is cosmetic. Both gaps close with the same piece of infrastructure:
a hosted database with authentication in front of it.

The constraint is unchanged: **nothing for Ahmed to run.** No VM, no Docker, no server he has to
start. That rules out FastAPI + Postgres on a box and points at a managed backend with a JS client
that the static site can call directly.

## The options, with real numbers

Prices checked 21 December 2026 from each provider's own pricing page.

| | Supabase (Free) | Firebase (Spark) | Cloudflare Workers + D1 (Free) |
| --- | --- | --- | --- |
| Cost | $0 | $0, no card needed | $0 |
| Database | Postgres, 500 MB | Firestore, NoSQL | SQLite (D1), 5 GB |
| Auth | Built in: email/password, OAuth, JWT | Built in: same | **None** — you build it |
| Access rules | Row Level Security in SQL | Security rules language | In your Worker code |
| Realtime | Yes (websocket subscriptions) | Yes | No (needs Durable Objects) |
| File storage | 1 GB | 5 GB | R2, separate product |
| Limits | Unlimited API requests, 50k MAU | 20k writes/day, 50k reads/day | 5M rows read/day, 100k written/day |
| Catch | Free projects **pause after 7 days of inactivity** | Spark has no Cloud SQL | Auth, roles and storage all hand-built |

## Recommendation: Supabase Free

- It is the only one of the three where **auth, roles and file storage are already built**, which is
  exactly the list we still owe: accounts, enforced roles, photo storage.
- Postgres matters for this app specifically. The ops centre and the analytics layer are full of
  aggregates — counts per district, weekly series, percentile response times. Those are one SQL
  query each; in Firestore they are either client-side loops or Cloud Functions.
- Row Level Security expresses the spec's role table (citizen / reviewer / field team / org admin /
  super admin) as policies on the table, so the rule is enforced by the database rather than by the
  UI. That is the difference between "looks like roles" and "is roles".
- The client is a CDN script (`@supabase/supabase-js`), so the site stays static on GitHub Pages.

**Cost: $0** while it is a portfolio project. The one real catch is that a free project pauses after
seven days with no traffic; a scheduled ping keeps it awake for free - a GitHub Action hitting the
REST endpoint once a day, or any external cron. Pushing that workflow file needs a token with
`workflow` scope; the current token has only `repo`, so it is a one-minute step later, or the ping
can live anywhere else, or $25/month for Pro removes the pause and adds backups. I would start free with
the ping, and say plainly that Pro is the price of "always on, backed up".

## Migration, in order (each step leaves the site working)

1. **Schema.** Create the tables from `docs/ARCHITECTURE.md` (reports, status_history, districts,
   profiles, organizations) and load the 92 demo reports once, so the map and dashboards look the
   same on day one.
2. **Auth.** Email/password through Supabase Auth, plus a `profiles` row per user carrying the role.
   First account becomes super admin; the seeded demo accounts cover reviewer and field team.
3. **Data layer swap.** `assets/js/store.js` is already the only module that knows where data comes
   from. Replace its `fetch('data/seed.json')` and localStorage overlay with Supabase queries and a
   realtime subscription. Views do not change.
4. **Rules.** RLS policies: anyone can read public report fields; a citizen can insert and read their
   own; reviewer can update status; field team can update only assigned reports; admin can do all.
   Test each policy with a second account before claiming it works.
5. **Photos.** Move from data URLs to Supabase Storage with per-user folders and signed URLs. Cap
   uploads at 5 MB and check MIME type server-side.
6. **Then** the intelligence layer: notifications (a Postgres trigger + edge function, or a daily
   digest), accessible-route layer, and the remaining spec items.

## What this changes in the pitch

The honest line "there is no server yet, so reports live in your own browser" becomes "two phones
see the same report". That is the difference between a demo and a product, and it is the first thing
to fix before the LinkedIn post goes out next week.

## Decision needed

Which account the project lives under. Supabase sign-in with his existing GitHub account
(`s-ahmedahmed36-ai`) keeps everything under one identity and costs nothing; the alternative is
Firebase under a Google account, which trades the SQL/RLS advantage for limits we do not need.

---

## Schema v2 — what changed for the startup bar

The first draft was a demo-shaped schema. `supabase/schema.sql` now models the thing this becomes:

- **Organisations and crews are tables.** A municipality, a contractor and a volunteer group are the
  same shape; a crew carries the categories it handles; a profile points at its org and crew. Crew
  workload and median resolution time are a view, not a client-side loop.
- **History is append-only and written by a trigger.** `report_events` has no insert policy for any
  role: rows are produced by a `SECURITY DEFINER` trigger on `reports`, so a client cannot forge an
  audit entry, and a citizen's status change is rejected in the trigger before it reaches a policy.
- **Priority is computed in Postgres**, by the same five factors the UI explains, stored in
  `priority_score` so the queue can be indexed and sorted server-side. A nightly `pg_cron` job
  re-scores open reports because the age factor moves with the calendar.
- **Indexes match the queries the dashboards run**: partial indexes for the open queue and the map's
  bounding box, a trigram index over both descriptions for search, and per-district and per-crew
  indexes for the aggregate views.
- **Media is its own table**, so a report can carry more than one photo and storage paths are not
  duplicated in a text column.
- **Votes are rows with a unique key**, and the counter is maintained by a trigger rather than by a
  client sending `confirmations + 1`.
- **Soft delete** (`deleted_at`) instead of hard deletes, with every read policy filtering on it.

Still true: none of this is applied yet, and no policy has been exercised. The moment it is applied,
the first test is a second account failing to do something it should not.
