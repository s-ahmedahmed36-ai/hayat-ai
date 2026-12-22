// Runtime configuration.
//
// With supabase filled in, the app talks to the shared Postgres project through
// its publishable key, so a report outlives the browser that made it and every
// visitor sees the same queue. The publishable key is public by design: row
// level security in the database decides what it may read and write. A secret
// or service-role key must never appear here.
export const CONFIG = {
  supabase: {
    url: "https://rcttskqyygnolyfebvsc.supabase.co",
    anonKey: "sb_publishable_1dBg1IX1jx7WJTmtfDmw3A_Lkl46IbD",
  },
  map: { tiles: "https://tile.openstreetmap.org/{z}/{x}/{y}.png" },
};
