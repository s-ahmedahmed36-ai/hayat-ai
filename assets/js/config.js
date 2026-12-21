// Runtime configuration.
//
// While supabase is null the app runs entirely on the local store (seed file +
// localStorage) and the live site behaves exactly as before. Filling these two
// values switches the data layer to the shared backend. The anon key is public
// by design; a service-role key must never appear in this file or this repo.
export const CONFIG = {
  supabase: null,
  // supabase: {
  //   url: "https://<project-ref>.supabase.co",
  //   anonKey: "<anon public key>",
  // },
  map: { tiles: "https://tile.openstreetmap.org/{z}/{x}/{y}.png" },
};
