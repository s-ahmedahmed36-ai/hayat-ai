# Supabase migration

`schema.sql` is written but **not applied** - there is no Supabase project yet. Do not describe
roles or shared state as working until the policies have been exercised with two real accounts.

## Steps (each one leaves the live site working)

1. Create the project (free tier). Copy the project URL and the anon key into the client config.
   The anon key is public by design; a service-role key must never appear in this repository.
2. Run `schema.sql` in the SQL editor.
3. Load `districts` and the 92 demo reports from `data/seed.json` so the map looks identical on day one.
4. Sign in once with the first account: the trigger makes it `super_admin`.
5. Swap the data layer: `assets/js/store.js` gains a Supabase branch behind one flag. Views do not change.
6. Test the policies with a second account: a citizen must fail to update someone else's report, and a
   field-team account must fail to update a report it is not assigned to. Only then is "roles are
   enforced" a true sentence.

## Keep the free project awake

Free projects pause after 7 days with no traffic. A GitHub Action hitting the REST endpoint daily
keeps it alive at no cost; Pro ($25/month) removes the pause and adds backups.
