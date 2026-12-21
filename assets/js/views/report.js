// Citizen report flow: photo -> location -> details -> send.
import { el, toast, esc, clamp } from "../util.js?v=202612212306";
import { t, pick, fmtNum, getLang } from "../i18n.js?v=202612212306";
import { addReport, reports, districtOf, densityAt } from "../store.js?v=202612212306";
import { classifyImage, CATEGORIES } from "../vision.js?v=202612212306";
import { priority } from "../priority.js?v=202612212306";
import { makeMap } from "../mapkit.js?v=202612212306";
import { CAT_COLORS, CAT_ICON, catLabel, priBadge, statusChip, priorityFactors } from "../components.js?v=202612212306";

const draft = {
  photo: null, photoName: null, ai: null, category: null,
  lat: null, lng: null, address: "", description: "", anonymous: true,
  step: 0, busy: false, model: "idle", modelProgress: 0, result: null,
};

export function renderReport(root, state, go) {
  const all = reports();
  const wrap = el("div", { class: "wrap page" });
  root.innerHTML = "";
  root.append(wrap);

  const head = el("div", { class: "page-head" });
  head.innerHTML = `
    <div>
      <h1>${esc(t("report.title"))}</h1>
      <p>${esc(t("report.lede"))}</p>
    </div>
    <span class="pill pill-demo">${esc(t("demo.pill"))}</span>`;
  wrap.append(head);

  const body = el("div", { class: "wizard" });
  const main = el("div", { class: "wizard-main" });
  const side = el("aside", { class: "stack" });
  body.append(main, side);
  wrap.append(body);

  function stepper() {
    const labels = [t("report.step1"), t("report.step2"), t("report.step3"), t("report.step4")];
    const s = el("div", { class: "stepper" });
    labels.forEach((l, i) => {
      s.append(el("div", { class: "s " + (i === draft.step ? "on" : i < draft.step ? "done" : "") },
        el("div", { class: "idx" }, i < draft.step ? "✓" : String(i + 1)),
        el("div", { class: "lbl" }, l)));
      if (i < labels.length - 1) s.append(el("div", { class: "bar" }));
    });
    return s;
  }

  function aiPanel() {
    if (!draft.ai && !draft.photo) {
      return `<div class="card card-pad">
        <div class="card-title">${esc(t("report.ai.title"))}</div>
        <p class="small dim" style="margin-top:8px">${esc(t("report.ai.none"))}</p>
        ${modelOffer()}
      </div>`;
    }
    const rows = (draft.ai ? draft.ai.probs : []).map((p) => `
      <div class="conf-row ${p.category === draft.category ? "chosen" : ""} ${draft.ai && p.category === draft.ai.top ? "top" : ""}" data-pick="${p.category}">
        <span class="name">${catLabel(p.category)}</span>
        <span class="val">${Math.round(p.p * 100)}%</span>
        <div class="conf-track"><div class="conf-fill" style="width:${Math.round(p.p * 100)}%"></div></div>
      </div>`).join("");
    const engine = draft.ai ? (draft.ai.engine === "deep" ? "CLIP zero-shot" : "Vision Lite") : "";
    return `<div class="card card-pad stack">
      <div class="row-between">
        <div class="card-title">${esc(t("report.ai.title"))}</div>
        ${engine ? `<span class="pill">${esc(t("report.ai.engine"))}: ${engine}${draft.ai.ms ? ` · ${draft.ai.ms} ms` : ""}</span>` : ""}
      </div>
      ${rows ? `<div class="confidence">${rows}</div>` : ""}
      ${draft.ai && draft.ai.engine === "lite" ? `<div class="notice">Fast offline estimate. It is a feature model, not a neural network, and it is often wrong — load the deep model for a real answer, or just pick the category yourself.</div>` : ""}
      <p class="small dim">${esc(t("report.ai.correct"))}</p>
      ${modelOffer()}
    </div>`;
  }

  function modelOffer() {
    if (draft.model === "ready") {
      return `<div class="row" style="gap:8px"><span class="pill pill-live"><span class="dot"></span>CLIP zero-shot ready</span>
        <span class="small dim">on-device, cached</span></div>`;
    }
    if (draft.model === "loading") {
      return `<div class="stack" style="gap:6px">
        <div class="row-between"><span class="small"><b>Downloading the vision model</b> — one time, then cached</span><span class="small mono">${draft.modelProgress}%</span></div>
        <div class="conf-track"><div class="conf-fill" style="width:${draft.modelProgress}%;background:var(--nile-500)"></div></div>
        <span class="tiny dim">You can keep going: the category can be chosen by hand.</span>
      </div>`;
    }
    if (draft.model === "error") {
      return `<div class="notice">The vision model could not load on this network. Pick the category yourself — it is recorded as a human label.</div>`;
    }
    return `<div class="notice info" style="align-items:center;justify-content:space-between;gap:12px">
      <span><b>Deep model (CLIP zero-shot).</b> About 150 MB, downloaded once and cached on this device. Measured 13/15 correct on the demo set; the fast mode above is much weaker.</span>
      <button class="btn btn-primary btn-sm" id="load-model" style="flex:0 0 auto">Load it</button>
    </div>`;
  }

  function photoStep() {
    const box = el("div", { class: "card card-pad stack" });
    box.innerHTML = `
      <div class="row-between">
        <div class="card-title">${esc(t("report.drop.title"))}</div>
      </div>
      <div id="drop" class="dropzone">
        <div class="big">${esc(t("report.drop.title"))}</div>
        <div class="hint">${esc(t("report.drop.hint"))}</div>
        <div class="row" style="gap:8px">
          <button class="btn btn-primary btn-sm" id="pick">${esc(t("report.drop.cta"))}</button>
          <button class="btn btn-ghost btn-sm" id="cam">${esc(t("report.drop.camera"))}</button>
        </div>
      </div>
      <input type="file" accept="image/*" id="file" class="hidden" />
      <input type="file" accept="image/*" capture="environment" id="filecam" class="hidden" />
      <div id="preview"></div>
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn-primary" id="next1">${esc(t("report.next"))}</button>
      </div>`;
    return box;
  }

  function previewBlock() {
    if (!draft.photo) return "";
    return `<div class="preview">
      <img src="${draft.photo}" alt="" />
      ${draft.busy ? `<div class="scan"></div>` : ""}
      <div class="meta"><span>${esc(draft.photoName || "photo")}</span><span>${draft.busy ? t("report.analysing") : (draft.ai ? `${Math.round(draft.ai.confidence * 100)}% · ${draft.ai.engine === "deep" ? "CLIP" : "Lite"}` : "")}</span></div>
    </div>`;
  }

  function locationStep() {
    const box = el("div", { class: "card card-pad stack" });
    box.innerHTML = `
      <div class="card-title">${esc(t("report.loc.title"))}</div>
      <p class="small dim">${esc(t("report.loc.hint"))}</p>
      <div class="map-pick" id="pick-map"><div class="pick-hint" id="pick-hint">${esc(t("report.loc.hint"))}</div></div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn btn-ghost btn-sm" id="here">📍 ${esc(t("report.loc.here"))}</button>
        <span class="small dim" id="district-name">${draft.lat ? areaLabel() : ""}</span>
      </div>
      <div class="field">
        <label for="addr">${esc(t("report.loc.address"))}</label>
        <input type="text" id="addr" placeholder="${esc(t("report.loc.address.ph"))}" value="${esc(draft.address)}" />
      </div>
      <div class="row" style="justify-content:space-between">
        <button class="btn btn-ghost" id="back2">${esc(t("report.back"))}</button>
        <button class="btn btn-primary" id="next2">${esc(t("report.next"))}</button>
      </div>`;
    return box;
  }

  function areaLabel() {
    const d = districtOf(draft.lat, draft.lng);
    if (!d) return "";
    return getLang() === "ar" ? d.name_ar : d.name_en;
  }

  function detailsStep() {
    const box = el("div", { class: "card card-pad stack" });
    const q = quality(draft.description);
    box.innerHTML = `
      <div class="card-title">${esc(t("report.det.title"))}</div>
      <div class="field">
        <label>${esc(t("report.det.category"))}</label>
        <div class="chips" id="cats">
          ${CATEGORIES.map((c) => `<button class="chip ${draft.category === c ? "on" : ""}" data-cat="${c}">
            <span class="swatch" style="background:${CAT_COLORS[c]}"></span>${catLabel(c)}</button>`).join("")}
        </div>
      </div>
      <div class="field">
        <label for="desc">${esc(t("report.det.desc"))}</label>
        <textarea id="desc" placeholder="${esc(t("report.det.desc.ph"))}">${esc(draft.description)}</textarea>
        <div class="row-between">
          <span class="help">${esc(t("report.det.quality"))}: ${Math.round(q * 100)}%</span>
          <span class="help">${q > 0.55 ? esc(t("report.det.quality.ok")) : esc(t("report.det.quality.low"))}</span>
        </div>
        <div class="conf-track" style="margin-top:4px"><div class="conf-fill" style="width:${Math.round(q * 100)}%;background:${q > 0.55 ? "var(--nile-500)" : "var(--amber)"}"></div></div>
      </div>
      <label class="row" style="gap:10px;cursor:pointer">
        <input type="checkbox" id="anon" ${draft.anonymous ? "checked" : ""} style="width:18px;height:18px" />
        <span><b style="font-size:13.5px">${esc(t("report.det.anon"))}</b><br><span class="small dim">${esc(t("report.det.anon.hint"))}</span></span>
      </label>
      <div class="row" style="justify-content:space-between">
        <button class="btn btn-ghost" id="back3">${esc(t("report.back"))}</button>
        <button class="btn btn-primary" id="next3">${esc(t("report.next"))}</button>
      </div>`;
    return box;
  }

  function reviewStep() {
    const temp = {
      category: draft.category, lat: draft.lat, lng: draft.lng,
      description: { en: draft.description, ar: draft.description },
      created_at: new Date().toISOString(), ai: draft.ai, address: draft.address,
    };
    const p = priority(temp, reports());
    const box = el("div", { class: "card card-pad stack" });
    box.innerHTML = `
      <div class="card-title">${esc(t("report.rev.title"))}</div>
      <div class="row" style="gap:14px;align-items:flex-start">
        ${draft.photo ? `<img src="${draft.photo}" alt="" style="width:132px;height:100px;object-fit:cover;border-radius:12px;border:1px solid var(--line)" />` : ""}
        <div class="stack" style="gap:6px">
          <div class="row" style="gap:8px;flex-wrap:wrap">${priBadge(p.level, p.score)}<span class="pill">${catLabel(draft.category)}</span></div>
          <div class="small">${esc(draft.description || "—")}</div>
          <div class="small dim">${esc(draft.address || areaLabel() || "")}</div>
        </div>
      </div>
      <div class="divider"></div>
      <div>
        <div class="tiny dim" style="margin-bottom:8px">${esc(t("pri.why"))}</div>
        ${priorityFactors(p)}
      </div>
      <div class="row" style="justify-content:space-between">
        <button class="btn btn-ghost" id="back4">${esc(t("report.rev.edit"))}</button>
        <button class="btn btn-primary" id="submit">${esc(t("report.rev.submit"))}</button>
      </div>`;
    return box;
  }

  function doneStep(r) {
    const temp = { ...r, description: r.description };
    const p = priority(temp, reports());
    const box = el("div", { class: "card card-pad stack" });
    box.innerHTML = `
      <div style="width:46px;height:46px;border-radius:50%;background:var(--nile-50);display:grid;place-items:center;color:var(--nile-700);font-size:22px">✓</div>
      <div class="card-title" style="font-size:20px">${esc(t("report.done.title"))}</div>
      <p class="small dim">${esc(t("report.done.body"))}</p>
      <div class="row" style="gap:10px;flex-wrap:wrap">
        <span class="mono" style="font-size:16px;font-weight:700">${esc(r.id)}</span>
        ${statusChip(r.status)}
        ${priBadge(p.level, p.score)}
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <a class="btn btn-primary" href="#/map?focus=${encodeURIComponent(r.id)}">${esc(t("report.done.track"))}</a>
        <button class="btn btn-ghost" id="again">${esc(t("report.done.another"))}</button>
      </div>`;
    return box;
  }

  function renderSide() {
    side.innerHTML = "";
    if (draft.result) {
      side.innerHTML = `<div class="card card-pad stack">
        <div class="tiny dim">${esc(t("report.done.priority"))}</div>
        <div class="big" style="font-family:var(--display);font-size:38px;font-weight:620;letter-spacing:-.03em">${draft.result.score}</div>
        ${priBadge(draft.result.level)}
        <p class="small dim">${esc(t("pri.why"))}</p>
        ${priorityFactors(draft.result)}
      </div>`;
      return;
    }
    const temp = draft.lat != null && draft.category
      ? { category: draft.category, lat: draft.lat, lng: draft.lng, description: { en: draft.description, ar: draft.description }, created_at: new Date().toISOString(), ai: draft.ai }
      : null;
    const p = temp ? priority(temp, reports()) : null;
    side.innerHTML = `
      <div class="card card-pad stack">
        <div class="tiny dim">${esc(t("report.done.priority"))}</div>
        ${p ? `<div style="font-family:var(--display);font-size:38px;font-weight:620;letter-spacing:-.03em;line-height:1">${p.score}</div>
        ${priBadge(p.level)}
        <div class="divider"></div>
        ${priorityFactors(p)}` : `<p class="small dim">${esc(t("report.ai.none"))}</p>`}
      </div>
      <div class="notice info">${esc(t("demo.notice"))}</div>`;
  }

  function render() {
    main.innerHTML = "";
    if (draft.result) {
      main.append(doneStep(draft.result));
      renderSide();
      main.querySelector("#again")?.addEventListener("click", () => {
        Object.assign(draft, {
          photo: null, photoName: null, ai: null, category: null, lat: null, lng: null,
          address: "", description: "", anonymous: true, step: 0, result: null, model: draft.model, modelProgress: 0,
        });
        render();
      });
      return;
    }
    main.append(stepper());
    let stepEl;
    if (draft.step === 0) stepEl = photoStep();
    else if (draft.step === 1) stepEl = locationStep();
    else if (draft.step === 2) stepEl = detailsStep();
    else stepEl = reviewStep();
    main.append(stepEl);
    if (draft.step === 0) {
      const pv = el("div");
      pv.innerHTML = previewBlock();
      stepEl.querySelector("#preview").replaceWith(pv);
      main.append(aiPanelNode());
    }
    if (draft.step === 0) {
      const box = stepEl;
      const file = box.querySelector("#file");
      const filecam = box.querySelector("#filecam");
      box.querySelector("#pick").addEventListener("click", () => file.click());
      box.querySelector("#cam").addEventListener("click", () => filecam.click());
      file.addEventListener("change", (e) => handleFile(e.target.files[0]));
      filecam.addEventListener("change", (e) => handleFile(e.target.files[0]));
      const drop = box.querySelector("#drop");
      ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
      ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
      drop.addEventListener("drop", (e) => handleFile(e.dataTransfer.files[0]));
      box.querySelector("#next1").addEventListener("click", () => {
        if (!draft.category) { toast(t("report.required"), false); return; }
        draft.step = 1; render();
      });
      bindAiPanel();
    }
    if (draft.step === 1) {
      const box = stepEl;
      const node = box.querySelector("#pick-map");
      const map = makeMap(node, { center: draft.lat ? [draft.lat, draft.lng] : [30.0444, 31.2357], zoom: draft.lat ? 16 : 12, dark: false });
      let marker = draft.lat ? window.L.marker([draft.lat, draft.lng], { draggable: true }).addTo(map) : null;
      const setPoint = (lat, lng) => {
        draft.lat = lat; draft.lng = lng;
        if (!marker) marker = window.L.marker([lat, lng], { draggable: true }).addTo(map);
        else marker.setLatLng([lat, lng]);
        marker.on("dragend", () => {
          const ll = marker.getLatLng();
          draft.lat = ll.lat; draft.lng = ll.lng;
          box.querySelector("#district-name").textContent = areaLabel();
        });
        box.querySelector("#district-name").textContent = areaLabel();
      };
      map.on("click", (e) => setPoint(e.latlng.lat, e.latlng.lng));
      setTimeout(() => map.invalidateSize(), 40);
      box.querySelector("#here").addEventListener("click", () => {
        if (!navigator.geolocation) { toast("Location is not available in this browser", false); return; }
        navigator.geolocation.getCurrentPosition(
          (pos) => { map.setView([pos.coords.latitude, pos.coords.longitude], 17); setPoint(pos.coords.latitude, pos.coords.longitude); toast("Location set"); },
          () => toast("Could not read your location. Tap the map instead.", false),
          { timeout: 8000 }
        );
      });
      box.querySelector("#addr").addEventListener("input", (e) => { draft.address = e.target.value; });
      box.querySelector("#back2").addEventListener("click", () => { draft.step = 0; render(); });
      box.querySelector("#next2").addEventListener("click", () => {
        if (draft.lat == null) { toast(t("report.required"), false); return; }
        draft.step = 2; render();
      });
    }
    if (draft.step === 2) {
      const box = stepEl;
      box.querySelectorAll("[data-cat]").forEach((b) => b.addEventListener("click", () => {
        draft.category = b.dataset.cat;
        render();
      }));
      const desc = box.querySelector("#desc");
      desc.addEventListener("input", () => {
        draft.description = desc.value;
        const q = quality(draft.description);
        const track = desc.parentElement.querySelector(".conf-track .conf-fill");
        const label = desc.parentElement.querySelector(".row-between .help");
        if (track) { track.style.width = Math.round(q * 100) + "%"; track.style.background = q > 0.55 ? "var(--nile-500)" : "var(--amber)"; }
        if (label) label.textContent = `${t("report.det.quality")}: ${Math.round(q * 100)}%`;
      });
      box.querySelector("#anon").addEventListener("change", (e) => { draft.anonymous = e.target.checked; });
      box.querySelector("#back3").addEventListener("click", () => { draft.step = 1; render(); });
      box.querySelector("#next3").addEventListener("click", () => {
        if (!draft.description.trim()) { toast(t("report.required"), false); return; }
        draft.step = 3; render();
      });
    }
    if (draft.step === 3) {
      const box = stepEl;
      box.querySelector("#back4").addEventListener("click", () => { draft.step = 2; render(); });
      box.querySelector("#submit").addEventListener("click", async () => {
        const r = await addReport({
          category: draft.category, lat: draft.lat, lng: draft.lng, description: draft.description,
          photo: draft.photo, anonymous: draft.anonymous, address: draft.address,
          ai: draft.ai ? { engine: draft.ai.engine, confidence: Math.round(draft.ai.confidence * 1000) / 1000, predicted: draft.ai.top, corrected: draft.ai.top !== draft.category, corrected_to: draft.ai.top !== draft.category ? draft.category : null } : null,
        });
        const p = priority(r, reports());
        draft.result = { ...r, ...p };
        renderSide();
        toast(`${r.id} submitted`);
        render();
      });
    }
    renderSide();
  }

  function aiPanelNode() {
    const holder = el("div");
    holder.innerHTML = aiPanel();
    return holder.firstElementChild;
  }

  function bindAiPanel() {
    main.querySelectorAll("[data-pick]").forEach((row) => row.addEventListener("click", () => {
      draft.category = row.dataset.pick;
      render();
    }));
    const loadBtn = main.querySelector("#load-model");
    if (loadBtn) loadBtn.addEventListener("click", () => loadModel());
  }

  async function loadModel() {
    if (draft.model === "loading" || draft.model === "ready") return;
    draft.model = "loading"; draft.modelProgress = 0;
    render();
    try {
      const { classifyDeep, loadDeep } = await import("../clip.js?v=202612212306");
      await loadDeep(({ pct }) => {
        draft.modelProgress = pct;
        const bar = main.querySelector(".conf-track .conf-fill");
        const label = main.querySelector(".small.mono");
        if (bar && draft.model === "loading") bar.style.width = pct + "%";
        if (label) label.textContent = pct + "%";
      });
      draft.model = "ready";
      if (draft.photo) {
        const res = await classifyDeep(draft.photo);
        draft.ai = res; draft.category = res.top;
      }
    } catch (err) {
      draft.model = "error";
    }
    render();
  }

  async function handleFile(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) { toast("That file is not an image", false); return; }
    const dataUrl = await downscale(file);
    draft.photo = dataUrl;
    draft.photoName = file.name;
    draft.busy = true;
    render();
    try {
      const res = await classifyImage(dataUrl);
      draft.ai = res;
      draft.category = res.top;
    } catch (err) {
      draft.ai = null;
    }
    draft.busy = false;
    render();
    if (draft.model === "ready") {
      try {
        const { classifyDeep } = await import("../clip.js?v=202612212306");
        const deep = await classifyDeep(dataUrl);
        draft.ai = deep;
        draft.category = deep.top;
        render();
      } catch (err) { /* keep the fast estimate */ }
    }
  }

  render();
}

function quality(text) {
  const s = String(text || "").trim();
  if (!s) return 0;
  let q = clamp(s.length / 120, 0, 0.6);
  if (/\d/.test(s)) q += 0.12;
  if (/(شارع|جنب|أمام|امام|بعد|قبل|متر|street|near|next to|opposite|metre|meter)/i.test(s)) q += 0.16;
  if (/(يوم|أسبوع|اسبوع|شهر|ساعة|ساعه|day|week|month|hour)/i.test(s)) q += 0.08;
  return clamp(q, 0, 1);
}

function downscale(file, max = 1100, qualityJpeg = 0.78) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", qualityJpeg));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("decode failed")); };
    img.src = url;
  });
}
