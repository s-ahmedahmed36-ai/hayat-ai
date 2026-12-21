// Bilingual assistant. It reads the same data the rest of the app reads and
// answers from it; when it has no grounded answer it says so instead of guessing.
import { el, esc, haversine } from "./util.js?v=202612212304";
import { t, pick, getLang, fmtDate, fmtNum } from "./i18n.js?v=202612212304";
import { reports, byId, districts } from "./store.js?v=202612212304";
import { priority } from "./priority.js?v=202612212304";
import { catLabel, statusLabel, priLabel, CAT_COLORS } from "./components.js?v=202612212304";

const INTENTS = [
  { id: "how", re: /(أبلّغ|ابلغ|أبلغ|بلاغ جديد|how.*report|report.*how|submit|أقدم بلاغ)/i },
  { id: "status", re: /(hay-?\d{3,}|حالة|status|track|متابعة)/i },
  { id: "near", re: /(حواليا|قريب|near|around me|قربي)/i },
  { id: "write", re: /(وصف|اكتب|write|describe|description)/i },
  { id: "cats", re: /(فئات|أنواع|categories|types|بينتمي|category)/i },
  { id: "priority", re: /(أولوية|اولويه|priority|urgent|خطورة)/i },
  { id: "data", re: /(بيانات|data|demo|حقيقي|real|source|مصدر)/i },
];

export function mountAssistant(root) {
  const fab = el("button", { class: "fab", id: "fab" });
  fab.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4V5z"/></svg><span>${esc(t("assist.title"))}</span>`;
  const panel = el("div", { class: "assistant hidden", id: "assistant" });
  panel.innerHTML = `
    <header>
      <div style="width:30px;height:30px;border-radius:50%;background:var(--nile-50);display:grid;place-items:center;color:var(--nile-700)">◆</div>
      <div class="grow">
        <div style="font-weight:650;font-size:13.5px">${esc(t("assist.title"))}</div>
        <div class="tiny dim">${esc(getLang() === "ar" ? "بيقرأ البيانات، مش بيخترعها" : "reads the data, never invents it")}</div>
      </div>
      <button class="icon-btn" id="close-assist" aria-label="Close">✕</button>
    </header>
    <div class="log" id="assist-log"></div>
    <footer>
      <input type="text" id="assist-input" placeholder="${esc(t("assist.ph"))}" />
      <button class="btn btn-primary btn-sm" id="assist-send">${esc(t("assist.send"))}</button>
    </footer>`;
  root.append(fab, panel);

  const log = panel.querySelector("#assist-log");
  const input = panel.querySelector("#assist-input");

  function bubble(html, who = "bot") {
    const node = el("div", { class: "msg " + who });
    node.innerHTML = html;
    log.append(node);
    log.scrollTop = log.scrollHeight;
    return node;
  }

  function chips() {
    const box = el("div", { class: "acts" });
    [["assist.q1", t("assist.q1")], ["assist.q2", t("assist.q2")], ["assist.q3", t("assist.q3")], ["assist.q4", t("assist.q4")]]
      .forEach(([, label]) => {
        const b = el("button", {}, label);
        b.addEventListener("click", () => { input.value = label; send(); });
        box.append(b);
      });
    return box;
  }

  function greet() {
    if (log.childElementCount) return;
    const m = bubble(getLang() === "ar"
      ? `أهلاً. أنا بقرأ بلاغات المنصة (${fmtNum(reports().length)} بلاغ) وأقدر أقولك إزاي تبلّغ، أو حالة بلاغ، أو اللي قريب منك.`
      : `Hello. I can read the platform's ${fmtNum(reports().length)} reports: how to submit one, the state of a specific report, or what is near you.`);
    m.append(chips());
  }

  function answer(text) {
    const lang = getLang();
    const all = reports();
    const intent = INTENTS.find((i) => i.re.test(text));

    if (!intent) {
      return lang === "ar"
        ? "مش متأكد إني فهمت. أقدر أساعدك في: طريقة التبليغ، حالة بلاغ برقمه، اللي قريب منك، أو إزاي تكتب وصف كويس."
        : "I am not sure I followed that. I can help with: how to report, the status of a report by its ID, what is near you, or how to write a good description.";
    }

    if (intent.id === "how") {
      return lang === "ar"
        ? `من صفحة «بلّغ»: (١) صوّر المشكلة — الصورة بتتحلّل على جهازك، (٢) حدّد المكان على الخريطة، (٣) اكتب سطرين وابعت. هتاخد رقم بلاغ تقدر تتابعه بيه على الخريطة.`
        : `From the Report page: (1) add a photo — it is classified on your device, (2) drop the pin on the map, (3) write a couple of lines and send. You get a report ID you can follow on the map.`;
    }

    if (intent.id === "status") {
      const m = text.match(/hay[-\s]?(\d{3,})/i);
      if (!m) return lang === "ar" ? "ابعتلي رقم البلاغ (مثال HAY-1005) وأنا أقولك حالته." : "Send me the report ID (for example HAY-1005) and I will tell you its state.";
      const id = "HAY-" + m[1];
      const r = byId(id);
      if (!r) return lang === "ar" ? `مفيش بلاغ بالرقم ${id} في البيانات الحالية.` : `There is no report ${id} in the current data.`;
      const p = priority(r, all);
      const d = districts().find((x) => x.id === r.district_id);
      return lang === "ar"
        ? `${id}: ${catLabel(r.category)} — ${statusLabel(r.status)}، أولوية ${priLabel(p.level)} (${p.score}). في ${d ? d.name_ar : "—"}، اتبلّغ ${fmtDate(r.created_at)}. آخر تحديث: ${statusLabel((r.history[r.history.length - 1] || {}).status || r.status)}.`
        : `${id}: ${catLabel(r.category)} — ${statusLabel(r.status)}, priority ${priLabel(p.level)} (${p.score}). In ${d ? d.name_en : "—"}, reported ${fmtDate(r.created_at)}. Latest step: ${statusLabel((r.history[r.history.length - 1] || {}).status || r.status)}.`;
    }

    if (intent.id === "near") {
      if (!navigator.geolocation) return lang === "ar" ? "المتصفح مش بيدعم تحديد الموقع. افتح الخريطة واختار منطقتك." : "This browser has no location support. Open the map and pick your area.";
      return { askGeo: true };
    }

    if (intent.id === "write") {
      return lang === "ar"
        ? "وصف كويس = إيه المشكلة + قد إيه كبيرة + من إمتى + بتمنع إيه. مثال: «حفرة بعمق نص متر في منتصف شارع جامعة الدول بعد الإشارة، من أسبوعين، والعربيات بتلف حواليها». اللي فيه رقم أو علامة مميزة بيوصل أسرع."
        : "A good description = what is wrong + how big + since when + what it blocks. Example: \"A half-metre deep pothole in the middle of Gameat El Dowal street past the lights, two weeks old; cars swerve around it.\" Numbers and landmarks get it triaged faster.";
    }

    if (intent.id === "cats") {
      const counts = {};
      all.forEach((r) => { if (!r.merged_into) counts[r.category] = (counts[r.category] || 0) + 1; });
      const list = Object.keys(CAT_COLORS).map((c) => `${catLabel(c)} (${counts[c] || 0})`).join(lang === "ar" ? "، " : ", ");
      return lang === "ar" ? `الفئات: ${list}.` : `The categories: ${list}.`;
    }

    if (intent.id === "priority") {
      return lang === "ar"
        ? "الأولوية بتتحسب من ٥ عوامل: الخطورة، عدد المتأثرين، مدة عدم الحل، تكرار البلاغات القريبة، وثقة المعلومة. كل درجة في التطبيق جنبها تفصيلها."
        : "Priority comes from five factors: severity, people affected, time unresolved, repeat reports nearby, and how confident the information is. Every score in the app shows its breakdown.";
    }

    if (intent.id === "data") {
      return lang === "ar"
        ? "كل البلاغات هنا بيانات تجريبية متولّدة حول مراكز أحياء حقيقية في القاهرة — مفيش سجل بلدي. تفاصيل اللي شغال واللي لسه مش مبني في صفحة «إزاي بيشتغل»."
        : "Every report here is generated sample data placed near real Cairo district centres — there is no municipal record. The About page lists what works and what is not built.";
    }
    return lang === "ar" ? "مش لاقي إجابة مؤكدة للسؤال ده." : "I do not have a grounded answer for that one.";
  }

  function nearAnswer(pos) {
    const all = reports();
    const lang = getLang();
    const near = all
      .filter((r) => !r.merged_into)
      .map((r) => ({ r, d: haversine(pos.coords.latitude, pos.coords.longitude, r.lat, r.lng) }))
      .filter((x) => x.d < 2500)
      .sort((a, b) => a.d - b.d)
      .slice(0, 4);
    if (!near.length) return lang === "ar" ? "مفيش بلاغات في نطاق ٢.٥ كم من موقعك في البيانات الحالية." : "No reports within 2.5 km of you in the current data.";
    const lines = near.map(({ r, d }) => `• ${r.id} — ${catLabel(r.category)} · ${statusLabel(r.status)} · ${Math.round(d)} m`).join("<br>");
    return (lang === "ar" ? "أقرب البلاغات لموقعك:<br>" : "Closest reports to you:<br>") + lines;
  }

  function send() {
    const text = input.value.trim();
    if (!text) return;
    bubble(esc(text), "me");
    input.value = "";
    const res = answer(text);
    if (res && res.askGeo) {
      bubble(getLang() === "ar" ? "محتاج إذن الموقع من المتصفح." : "I need the browser's location permission for that.");
      navigator.geolocation.getCurrentPosition(
        (pos) => bubble(nearAnswer(pos)),
        () => bubble(getLang() === "ar" ? "مقدرتش أقرأ موقعك. افتح الخريطة واختار منطقتك." : "I could not read your location. Open the map and pick your area."),
        { timeout: 8000 }
      );
      return;
    }
    bubble(esc(res));
  }

  fab.addEventListener("click", () => {
    panel.classList.toggle("hidden");
    if (!panel.classList.contains("hidden")) { greet(); input.focus(); }
  });
  panel.querySelector("#close-assist").addEventListener("click", () => panel.classList.add("hidden"));
  panel.querySelector("#assist-send").addEventListener("click", send);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
}
