// Admin: create the people who run the platform, and put field crew in a crew.
import { el, esc, toast } from "../util.js?v=202612222127";
import { t, getLang, fmtDate, relTime } from "../i18n.js?v=202612222127";
import { staff, crews, createStaff, setStaffCrew, reports } from "../store.js?v=202612222127";
import { activeRole, can, isBackend, ROLES } from "../auth.js?v=202612222127";

const ROLE_ORDER = ["reviewer", "field", "org_admin", "analyst"];

export function renderAdmin(root, state, go, params) {
  if (!can("canAdmin")) {
    root.innerHTML = `<div class="wrap" style="padding:64px 0"><div class="card" style="padding:28px">
      <h2 style="margin:0 0 8px">${esc(t("admin.noaccess.title"))}</h2>
      <p class="muted small" style="margin:0">${esc(t("admin.noaccess.body"))}</p>
    </div></div>`;
    return;
  }

  let people = [];
  let crewList = [];
  let loaded = false;
  let busy = false;
  let error = "";

  const paint = () => {
    const open = reports().filter((r) => ["submitted", "under_review", "assigned", "in_progress"].includes(r.status)).length;
    root.innerHTML = `<div class="wrap" style="padding:28px 0 80px">
      <div class="row" style="justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap">
        <div>
          <div class="eyebrow">${esc(t("admin.eyebrow"))}</div>
          <h1 style="margin:6px 0 6px">${esc(t("admin.title"))}</h1>
          <p class="muted" style="margin:0;max-width:640px">${esc(t("admin.lede"))}</p>
        </div>
        <a class="btn btn-ghost btn-sm" href="#/ops">${esc(t("admin.toqueue"))} · ${open}</a>
      </div>

      ${error ? `<div class="card" style="margin-top:16px;padding:14px 16px;border-color:#f0c2c2;background:#fff5f5;color:#a12c2c">${esc(error)}</div>` : ""}

      <div class="grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-top:20px">
        <div class="card" style="padding:20px">
          <h3 style="margin:0 0 4px">${esc(t("admin.new.title"))}</h3>
          <p class="muted small" style="margin:0 0 14px">${esc(t("admin.new.body"))}</p>
          <div class="stack" style="display:grid;gap:10px">
            <label class="small muted">${esc(t("admin.new.name"))}
              <input id="a-name" class="input" style="width:100%;margin-top:4px" placeholder="${esc(t("admin.new.nameph"))}" />
            </label>
            <label class="small muted">${esc(t("admin.new.email"))}
              <input id="a-email" class="input" type="email" style="width:100%;margin-top:4px" placeholder="name@organisation.gov.eg" />
            </label>
            <label class="small muted">${esc(t("admin.new.password"))}
              <input id="a-pass" class="input" type="text" style="width:100%;margin-top:4px" placeholder="${esc(t("admin.new.passwordph"))}" />
            </label>
            <label class="small muted">${esc(t("admin.new.role"))}
              <select id="a-role" class="input" style="width:100%;margin-top:4px">
                ${ROLE_ORDER.map((r) => `<option value="${r}" ${r === "reviewer" ? "selected" : ""}>${esc(ROLES[r].label)}</option>`).join("")}
              </select>
            </label>
            <label class="small muted" id="a-crew-wrap" style="display:none">${esc(t("admin.new.crew"))}
              <select id="a-crew" class="input" style="width:100%;margin-top:4px">
                <option value="">—</option>
                ${crewList.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}
              </select>
            </label>
            <button id="a-create" class="btn btn-primary" ${busy ? "disabled" : ""}>${esc(busy ? t("admin.new.working") : t("admin.new.submit"))}</button>
            <p class="tiny muted" style="margin:0">${esc(t("admin.new.note"))}</p>
          </div>
        </div>

        <div class="card" style="padding:20px">
          <h3 style="margin:0 0 4px">${esc(t("admin.list.title"))}</h3>
          <p class="muted small" style="margin:0 0 12px">${esc(t("admin.list.body"))}</p>
          ${!loaded ? `<p class="muted small">${esc(t("admin.loading"))}</p>` : people.length === 0 ? `<p class="muted small">${esc(t("admin.list.empty"))}</p>` : `
          <div style="overflow:auto">
            <table class="dtable">
              <thead><tr>
                <th>${esc(t("admin.col.name"))}</th>
                <th>${esc(t("admin.col.role"))}</th>
                <th>${esc(t("admin.col.crew"))}</th>
                <th>${esc(t("admin.col.joined"))}</th>
              </tr></thead>
              <tbody>
                ${people.map((p) => `<tr>
                  <td>${esc(p.full_name || "—")}<div class="tiny muted">${esc(p.email || "")}</div></td>
                  <td>${esc((ROLES[p.role] || { label: p.role }).label)}</td>
                  <td>${p.role === "field"
                    ? `<select data-crew="${esc(p.id)}" class="input" style="padding:4px 6px">
                         <option value="">—</option>
                         ${crewList.map((c) => `<option value="${esc(c.id)}" ${c.id === p.crew_id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
                       </select>`
                    : `<span class="muted small">${esc((crewList.find((c) => c.id === p.crew_id) || {}).name || "—")}</span>`}</td>
                  <td class="tiny muted">${esc(relTime(p.created_at))}</td>
                </tr>`).join("")}
              </tbody>
            </table>
          </div>`}
        </div>
      </div>

      <div class="card" style="padding:20px;margin-top:16px">
        <h3 style="margin:0 0 6px">${esc(t("admin.help.title"))}</h3>
        <ul class="small muted" style="margin:0;padding-inline-start:18px;line-height:1.7">
          <li>${esc(t("admin.help.1"))}</li>
          <li>${esc(t("admin.help.2"))}</li>
          <li>${esc(t("admin.help.3"))}</li>
        </ul>
      </div>
    </div>`;

    const roleSel = root.querySelector("#a-role");
    const crewWrap = root.querySelector("#a-crew-wrap");
    const syncCrew = () => { crewWrap.style.display = roleSel.value === "field" ? "" : "none"; };
    roleSel.addEventListener("change", syncCrew);
    syncCrew();

    root.querySelector("#a-create").addEventListener("click", async () => {
      if (busy) return;
      const email = root.querySelector("#a-email").value.trim();
      const password = root.querySelector("#a-pass").value;
      const fullName = root.querySelector("#a-name").value.trim();
      const role = roleSel.value;
      const crewId = root.querySelector("#a-crew").value || null;
      if (!email || !password) { toast(t("admin.new.required"), false); return; }
      busy = true; error = ""; paint();
      try {
        await createStaff({ email, password, fullName, role, crewId });
        toast(t("admin.new.done").replace("{email}", email));
        busy = false;
        await loadPeople();
      } catch (e) {
        busy = false;
        error = (e && e.message) || String(e);
        paint();
      }
    });

    root.querySelectorAll("select[data-crew]").forEach((sel) => sel.addEventListener("change", async () => {
      try {
        await setStaffCrew(sel.dataset.crew, sel.value || null);
        toast(t("admin.crew.saved"));
        await loadPeople();
      } catch (e) {
        toast((e && e.message) || String(e), false);
      }
    }));
  };

  const loadPeople = async () => {
    try {
      crewList = await crews();
      people = await staff();
      loaded = true;
      error = "";
    } catch (e) {
      error = isBackend() ? ((e && e.message) || String(e)) : t("admin.offline");
    }
    paint();
  };

  if (!isBackend()) {
    root.innerHTML = `<div class="wrap" style="padding:64px 0"><div class="card" style="padding:28px">
      <h2 style="margin:0 0 8px">${esc(t("admin.offline.title"))}</h2>
      <p class="muted small" style="margin:0">${esc(t("admin.offline"))}</p>
    </div></div>`;
    return;
  }

  paint();
  loadPeople();
}
