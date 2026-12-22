// Identity: who is signed in, and what the platform lets them do.
//
// With no backend configured the app runs in demo mode: there is no account, the
// role comes from a local switch, and every screen says so. With Supabase
// configured the role comes from the profiles row the database enforces, so the
// UI is reflecting an authority rather than granting one.

import { CONFIG } from "./config.js?v=202612222127";
import { el, esc, toast, modal } from "./util.js?v=202612222127";
import { t, getLang } from "./i18n.js?v=202612222127";

const DEMO_ROLE_KEY = "hayat.demoRole";
let session = null;      // { id, email, role, fullName } | null
let listeners = new Set();

export const ROLES = {
  citizen: { label: "Citizen", canTriage: false, canAssign: false, canProgress: false, canSeeOps: false, canAdmin: false },
  reviewer: { label: "Reviewer", canTriage: true, canAssign: false, canProgress: true, canSeeOps: true, canAdmin: false },
  field: { label: "Field crew", canTriage: false, canAssign: false, canProgress: true, canSeeOps: true, canAdmin: false },
  org_admin: { label: "Org admin", canTriage: true, canAssign: true, canProgress: true, canSeeOps: true, canAdmin: true },
  super_admin: { label: "Super admin", canTriage: true, canAssign: true, canProgress: true, canSeeOps: true, canAdmin: true },
  analyst: { label: "Analyst", canTriage: false, canAssign: false, canProgress: false, canSeeOps: true, canAdmin: false },
};

export const isBackend = () => !!CONFIG.supabase;

export function onAuth(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach((fn) => fn(session)); }

export function current() { return session; }

export function demoRole() {
  try { return localStorage.getItem(DEMO_ROLE_KEY) || "org_admin"; } catch (e) { return "org_admin"; }
}
export function setDemoRole(role) {
  try { localStorage.setItem(DEMO_ROLE_KEY, role); } catch (e) {}
  session = isBackend() ? session : { id: "demo", email: null, role, fullName: "Demo operator" };
  emit();
}

/** The role that governs what this screen may do right now. */
export function activeRole() {
  if (isBackend()) return session ? session.role : "citizen";
  return demoRole();
}

export function can(permission) {
  const role = ROLES[activeRole()] || ROLES.citizen;
  return !!role[permission];
}

async function client() {
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  if (!client._c) {
    client._c = createClient(CONFIG.supabase.url, CONFIG.supabase.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true },
    });
  }
  return client._c;
}

export async function refreshSession() {
  if (!isBackend()) {
    session = { id: "demo", email: null, role: demoRole(), fullName: "Demo operator" };
    emit();
    return session;
  }
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (!data.session) { session = null; emit(); return null; }
  const user = data.session.user;
  const { data: profile } = await sb.from("profiles").select("full_name, role").eq("id", user.id).single();
  session = {
    id: user.id,
    email: user.email,
    role: (profile && profile.role) || "citizen",
    fullName: (profile && profile.full_name) || user.email,
  };
  emit();
  return session;
}

export async function signIn(email, password) {
  const sb = await client();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return refreshSession();
}

export async function signUp(email, password, fullName) {
  const sb = await client();
  const { error } = await sb.auth.signUp({ email, password, options: { data: { full_name: fullName } } });
  if (error) throw error;
  return refreshSession();
}

export async function signOut() {
  if (!isBackend()) return;
  const sb = await client();
  await sb.auth.signOut();
  session = null;
  emit();
}

// ---------- UI ----------

export function statusPill() {
  const shared = isBackend();
  const pill = el("button", { class: "pill " + (shared ? "pill-live" : "pill-demo"), style: { cursor: "pointer", border: "none" } });
  const ar = getLang() === "ar";
  pill.innerHTML = shared
    ? `<span class="dot"></span>${esc(session ? (ROLES[session.role] || { label: session.role }).label : (ar ? "دخول الموظفين" : "Staff sign in"))}`
    : `<span class="dot"></span>${esc(ar ? "عرض محلي" : "local demo")}`;
  pill.addEventListener("click", openAccount);
  return pill;
}

export function openAccount() {
  if (!isBackend()) {
    modal({
      title: getLang() === "ar" ? "وضع العرض المحلي" : "Local demo mode",
      body: el("div", { class: "stack" },
        el("p", { class: "small muted" },
          getLang() === "ar"
            ? "مفيش سيرفر متوصل، فالبلاغات بتتحفظ في المتصفح ده بس. أول ما المشروع يتوصل بقاعدة بيانات مشتركة، نفس الواجهة هتشتغل على بيانات حقيقية من غير أي تغيير في الشكل."
            : "No backend is connected, so reports are stored in this browser only. Once the shared database is connected the same screens run on real data, with no change to the UI."),
        el("p", { class: "small muted" },
          getLang() === "ar"
            ? "الأدوار هنا للمعاينة: تبديل الدور بيغيّر الواجهة، مش السلطة."
            : "Roles here are a preview: the switch changes the UI, not the authority."),
        el("div", { class: "chips" }, ...Object.keys(ROLES).map((r) =>
          el("button", {
            class: "chip" + (demoRole() === r ? " on" : ""),
            onclick: () => { setDemoRole(r); toast("Role: " + ROLES[r].label); openAccount(); },
          }, ROLES[r].label)))),
    });
    return;
  }
  if (session) {
    modal({
      title: session.fullName || session.email,
      body: el("div", { class: "stack" },
        el("div", { class: "kv" },
          el("dt", {}, "Email"), el("dd", {}, session.email || "—"),
          el("dt", {}, "Role"), el("dd", {}, ROLES[session.role] ? ROLES[session.role].label : session.role)),
        el("p", { class: "small muted" }, "This role is stored in the database and enforced by row level security, not by this screen.")),
      actions: [{ label: "Sign out", onclick: async () => { await signOut(); location.reload(); } }, { label: "Close", primary: true }],
    });
    return;
  }
  authForm();
}

function authForm() {
  const ar = getLang() === "ar";
  const body = el("div", { class: "stack" });
  body.innerHTML = `
    <p class="small muted" style="margin:0 0 4px">${ar
      ? "الحساب للفريق بس. أي حد يقدر يبلّغ من غير حساب، والبلاغ بيتسجل باسم مجهول."
      : "Accounts are for the team. Anyone can report without one, and the report is filed anonymously."}</p>
    <div class="field"><label for="au-email">${ar ? "البريد الإلكتروني" : "Email"}</label><input type="text" id="au-email" autocomplete="email" /></div>
    <div class="field"><label for="au-pass">${ar ? "كلمة السر" : "Password"}</label><input type="text" id="au-pass" autocomplete="current-password" style="-webkit-text-security:disc" /></div>
    <p class="small dim" id="au-msg">${ar ? "حساب الموظف بيتعمل من شاشة الإدارة." : "Staff accounts are created from the admin screen."}</p>`;
  const m = modal({
    title: ar ? "دخول الفريق" : "Staff sign in",
    body,
    actions: [{ label: ar ? "إلغاء" : "Cancel" }, { label: ar ? "دخول" : "Sign in", primary: true, keep: true, onclick: () => submit() }],
  });
  async function submit() {
    const email = body.querySelector("#au-email").value.trim();
    const pass = body.querySelector("#au-pass").value;
    const msg = body.querySelector("#au-msg");
    if (!email || !pass) { msg.textContent = ar ? "البريد وكلمة السر مطلوبين." : "Email and password are required."; return; }
    try {
      msg.textContent = ar ? "بيدخل…" : "Signing in…";
      await signIn(email, pass);
      m.close();
      toast(ar ? "تم الدخول" : "Signed in");
      location.reload();
    } catch (err) {
      msg.textContent = err.message || String(err);
    }
  }
}
