// App shell: routing, navigation, language switch, footer, assistant.
import { el, esc, toast } from "./util.js?v=202612222127";
import { t, initLang, getLang, setLang, onLangChange, fmtNum } from "./i18n.js?v=202612222127";
import { init, reports, reset, districts } from "./store.js?v=202612222127";
import { renderLanding } from "./views/landing.js?v=202612222127";
import { renderReport } from "./views/report.js?v=202612222127";
import { renderMap } from "./views/mapview.js?v=202612222127";
import { renderOps } from "./views/ops.js?v=202612222127";
import { renderInsights } from "./views/insights.js?v=202612222127";
import { renderAbout } from "./views/about.js?v=202612222127";
import { renderAdmin } from "./views/admin.js?v=202612222127";
import { mountAssistant } from "./assistant.js?v=202612222127";
import { refreshSession, statusPill, can } from "./auth.js?v=202612222127";

const NAV_ALL = [
  ["/", "nav.home"],
  ["/report", "nav.report"],
  ["/map", "nav.map"],
  ["/ops", "nav.ops"],
  ["/insights", "nav.insights"],
  ["/admin", "nav.admin"],
  ["/about", "nav.about"],
];
const NAV = () => NAV_ALL.filter(([href]) => href !== "/admin" || can("canAdmin"));

const BRAND = `<svg class="brand-mark" viewBox="0 0 40 40" aria-hidden="true">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#14a68f"/><stop offset="100%" stop-color="#075248"/>
  </linearGradient></defs>
  <rect width="40" height="40" rx="11" fill="url(#bg)"/>
  <path d="M20 8.5c-4.4 0-8 3.5-8 7.9 0 5.7 8 14.1 8 14.1s8-8.4 8-14.1c0-4.4-3.6-7.9-8-7.9z" fill="rgba(255,255,255,.22)"/>
  <path d="M12.5 17.2h3.4l1.7-3.4 2.4 7 1.9-3.6h3.6" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function parseHash() {
  const raw = location.hash.replace(/^#/, "") || "/";
  const [path, query] = raw.split("?");
  const params = {};
  if (query) query.split("&").forEach((kv) => { const [k, v] = kv.split("="); params[k] = decodeURIComponent(v || ""); });
  return { path: path || "/", params };
}

function shell() {
  const app = document.getElementById("app");
  app.innerHTML = `
    <header class="topbar">
      <div class="wrap topbar-inner">
        <a class="brand" href="#/">
          ${BRAND}
          <span>
            <span class="brand-name">HAYAT <span>AI</span></span>
            <span class="brand-sub">${esc(t("app.tagline"))}</span>
          </span>
        </a>
        <nav class="nav" id="nav">
          ${NAV().map(([href, key]) => `<a href="#${href}" data-path="${href}">${esc(t(key))}</a>`).join("")}
        </nav>
        <div class="topbar-actions">
          <span id="status-slot"></span>
          <div class="lang-toggle" id="lang">
            <button data-lang="en" class="${getLang() === "en" ? "on" : ""}">EN</button>
            <button data-lang="ar" class="${getLang() === "ar" ? "on" : ""}">ع</button>
          </div>
          <a class="btn btn-primary btn-sm" href="#/report" id="top-cta">${esc(t("cta.report"))}</a>
        </div>
      </div>
    </header>
    <main id="view"></main>
    <footer class="site-footer">
      <div class="wrap">
        <div class="footer-grid">
          <div>
            <a class="brand" href="#/" style="margin-bottom:12px">
              ${BRAND}
              <span><span class="brand-name" style="color:#fff">HAYAT <span style="color:var(--nile-400)">AI</span></span>
              <span class="brand-sub" style="color:var(--ink-text-3)">${esc(t("app.tagline"))}</span></span>
            </a>
            <p class="small" style="color:var(--ink-text-3);max-width:34ch;line-height:1.6">${esc(t("footer.notice"))}</p>
          </div>
          <div>
            <h5>${esc(t("footer.product"))}</h5>
            <a href="#/report">${esc(t("nav.report"))}</a>
            <a href="#/map">${esc(t("nav.map"))}</a>
            <a href="#/insights">${esc(t("nav.insights"))}</a>
          </div>
          <div>
            <h5>${esc(t("footer.platform"))}</h5>
            <a href="#/ops">${esc(t("nav.ops"))}</a>
            <a href="#/about">${esc(t("nav.about"))}</a>
            <a href="#/about">${esc(t("about.arch"))}</a>
          </div>
          <div>
            <h5>${esc(t("footer.data"))}</h5>
            <a href="#/about">${esc(t("about.credits"))}</a>
            <a href="#" id="reset-demo">${esc(t("footer.reset"))}</a>
          </div>
        </div>
        <div class="footer-bottom">
          <span>HAYAT AI · ${esc(t("app.tagline"))}</span>
          <span>${esc(t("footer.built"))} · <span id="build-stamp"></span></span>
        </div>
      </div>
    </footer>
    <nav class="mobile-nav" id="mnav">
      ${NAV().slice(0, 5).map(([href, key]) => `<a href="#${href}" data-path="${href}">${esc(t(key))}</a>`).join("")}
    </nav>`;

  const slot = app.querySelector("#status-slot");
  if (slot) slot.replaceWith(statusPill());
  app.querySelectorAll("#lang button").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang)));
  app.querySelector("#reset-demo").addEventListener("click", async (e) => {
    e.preventDefault();
    await reset();
    toast(t("footer.reset"));
    render();
  });
  document.getElementById("build-stamp").textContent = "demo build · Dec 2026";
}

let current = { path: "/", params: {} };

function render() {
  const view = document.getElementById("view");
  const { path, params } = current;
  view.innerHTML = "";
  document.querySelectorAll("[data-path]").forEach((a) => a.classList.toggle("active", a.dataset.path === path));

  try {
    if (path === "/" || path === "") renderLanding(view, null, go);
    else if (path === "/report") renderReport(view, null, go);
    else if (path === "/map") renderMap(view, null, go, params);
    else if (path === "/ops") renderOps(view, null, go, params);
    else if (path === "/admin") renderAdmin(view, null, go, params);
    else if (path === "/insights") renderInsights(view, null, go, params);
    else if (path === "/about") renderAbout(view);
    else renderLanding(view, null, go);
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="wrap page"><div class="notice">Something failed to render: ${esc(err.message)}</div></div>`;
  }
}

export function go(hash, replace) {
  if (replace) history.replaceState(null, "", hash);
  else location.hash = hash;
}

async function boot() {
  initLang();
  await init();
  await refreshSession();
  window.__hayatDistricts = districts();
  shell();
  current = parseHash();
  render();
  mountAssistant(document.body);

  window.addEventListener("hashchange", () => {
    current = parseHash();
    render();
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
  });
  onLangChange(() => {
    shell();
    render();
  });
}

boot();
