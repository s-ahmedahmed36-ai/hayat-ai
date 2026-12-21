// Small DOM + formatting helpers used by every view.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "html") node.innerHTML = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "style" && typeof v === "object") Object.assign(node.style, v);
    else if (k === "dataset") Object.assign(node.dataset, v);
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

export function html(strings, ...vals) {
  // tiny template tag: escapes interpolations unless they are marked {raw:...}
  return strings.reduce((acc, s, i) => {
    if (i === 0) return s;
    const v = vals[i - 1];
    let piece;
    if (v && typeof v === "object" && v.raw != null) piece = v.raw;
    else if (Array.isArray(v)) piece = v.map((x) => (x && x.raw != null ? x.raw : esc(x))).join("");
    else piece = esc(v);
    return acc + piece + s;
  }, "");
}

export function esc(s) {
  return String(s == null ? "" : s)
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function haversine(aLat, aLng, bLat, bLng) {
  const R = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const la1 = (aLat * Math.PI) / 180, la2 = (bLat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export function debounce(fn, ms = 160) {
  let h; return (...a) => { clearTimeout(h); h = setTimeout(() => fn(...a), ms); };
}

export function toast(msg, ok = true) {
  let host = $(".toast-host");
  if (!host) { host = el("div", { class: "toast-host" }); document.body.append(host); }
  const node = el("div", { class: "toast" }, el("span", { class: ok ? "ok" : "" }, ok ? "✓" : "!"), msg);
  host.append(node);
  setTimeout(() => { node.style.opacity = "0"; node.style.transform = "translateY(8px)"; }, 2600);
  setTimeout(() => node.remove(), 3100);
}

export function modal({ title, body, actions }) {
  const host = el("div", { class: "modal-host" });
  const close = () => host.remove();
  const box = el("div", { class: "modal" },
    el("header", {}, el("div", { class: "card-title" }, title), el("button", { class: "icon-btn", onclick: close, "aria-label": "Close" }, "✕")),
    el("div", { class: "body" }, body),
    el("footer", {}, ...(actions || [{ label: "Close", onclick: close }]).map((a) =>
      el("button", { class: "btn " + (a.primary ? "btn-primary" : "btn-ghost"), onclick: () => { const r = a.onclick && a.onclick(); if (a.keep !== true) close(); return r; } }, a.label)))
  );
  host.append(box);
  host.addEventListener("click", (e) => { if (e.target === host) close(); });
  document.body.append(host);
  return { close, host };
}

export function revealOn(root = document) {
  const items = $$(".reveal", root);
  if (!("IntersectionObserver" in window)) { items.forEach((i) => i.classList.add("in")); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  items.forEach((i) => io.observe(i));
}

export function countUp(node, to, ms = 900) {
  const start = performance.now();
  const from = 0;
  function frame(now) {
    const p = Math.min(1, (now - start) / ms);
    const eased = 1 - Math.pow(1 - p, 3);
    node.textContent = Math.round(from + (to - from) * eased).toLocaleString();
    if (p < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

export function sparkline(values, { w = 90, h = 26, color = "#2ec0a6" } = {}) {
  if (!values.length) return "";
  const max = Math.max(...values, 1), min = Math.min(...values, 0);
  const step = w / Math.max(1, values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - ((v - min) / (max - min || 1)) * h).toFixed(1)}`).join(" ");
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" aria-hidden="true">
    <polyline points="${pts}" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
