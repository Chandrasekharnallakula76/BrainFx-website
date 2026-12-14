/* BrainFX — Directory profiles admin, wired to the BrainFX Website Backend API.
 * Endpoints: GET/POST /api/profiles, GET/PUT/DELETE /api/profiles/:id,
 *            PATCH /api/profiles/:id/status  ({status: pending|approved|rejected})
 * Response envelope: { success, data, pagination }. No auth header required.
 */
// Owner sign-in is shared with admin.html (same browser session flag).
if (localStorage.getItem("brainfxOwnerAdminSession") !== "open") {
  window.location.replace("admin.html");
}
const AP_API =
  (typeof window !== "undefined" && window.BRAINFX_API) ||
  "https://brainfx-website-backend-610993990979.us-east4.run.app";

const ap$ = (sel, root = document) => root.querySelector(sel);
const apEscape = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const apArr = (v) => (Array.isArray(v) ? v.join(", ") : v || "");
const apList = (v) =>
  String(v || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const apInitials = (name) =>
  String(name || "BF")
    .replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase() || "BF";

const apState = {
  page: 1,
  limit: 8,
  status: "",
  q: "",
  pages: 1,
  total: 0,
  rows: [],
  editingId: null,
  editingOrig: null,
  deletingId: null,
};

/* ----------------------------------------------------------------- toast */
let apToastTimer;
function apToast(message) {
  const t = ap$("#apToast");
  if (!t) return;
  t.textContent = message;
  t.classList.add("show");
  clearTimeout(apToastTimer);
  apToastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

/* ----------------------------------------------------------------- load */
async function apLoad() {
  const params = new URLSearchParams({
    page: apState.page,
    limit: apState.limit,
  });
  if (apState.status) params.set("status", apState.status);
  if (apState.q) params.set("search", apState.q);
  const body = ap$("#apTableBody");
  let data;
  try {
    const res = await fetch(`${AP_API}/api/profiles?${params}`, {
      headers: { Accept: "application/json" },
    });
    data = await res.json();
  } catch (error) {
    body.innerHTML = `<tr><td colspan="6" class="ap-empty">Cannot reach the API at ${apEscape(AP_API)}. Start the backend and reload.</td></tr>`;
    return;
  }
  apState.rows = ((data && data.data) || []).map((r) => ({
    ...r,
    _id: r._id || r.id,
  }));
  const pg = (data && data.pagination) || {};
  apState.pages = pg.pages || 1;
  apState.total = pg.total || apState.rows.length;
  apRenderTable();
  apRenderPager();
}

/* ---------------------------------------------------------------- table */
function apStatusPill(status) {
  const s = (status || "pending").toLowerCase();
  const cls =
    s === "approved" ? "ap-green" : s === "rejected" ? "ap-red" : "ap-amber";
  return `<span class="ap-pill ${cls}">${apEscape(s)}</span>`;
}
function apRenderTable() {
  const body = ap$("#apTableBody");
  if (!apState.rows.length) {
    body.innerHTML = `<tr><td colspan="6" class="ap-empty">No profiles yet. New requests from the Join Network form will appear here.</td></tr>`;
    return;
  }
  body.innerHTML = apState.rows
    .map((p) => {
      const name = p.displayName || p.contactName || "—";
      const type =
        /clinic/i.test(p.profileType || "") &&
        !/individual|clinician/i.test(p.profileType || "")
          ? "clinic"
          : "individual";
      return `
    <tr>
      <td>
        <div class="ap-name-cell">
          <span class="ap-avatar">${apEscape(apInitials(name))}</span>
          <div><strong>${apEscape(name)}</strong><span class="ap-sub">${apEscape(apArr(p.specialties).slice(0, 48))}</span></div>
        </div>
      </td>
      <td><span class="ap-pill ap-blue">${apEscape(type)}</span></td>
      <td>${apEscape(p.role)}</td>
      <td>${apEscape([p.city, p.province].filter(Boolean).join(", "))}</td>
      <td>${apStatusPill(p.status)}</td>
      <td class="ap-actions-cell">
        <button class="ap-icon-btn" type="button" data-edit="${apEscape(p._id)}" title="Edit">Edit</button>
        <button class="ap-icon-btn ap-danger" type="button" data-delete="${apEscape(p._id)}" title="Delete">Delete</button>
      </td>
    </tr>`;
    })
    .join("");
}

/* ------------------------------------------------------------- pagination */
function apRenderPager() {
  const from = apState.total === 0 ? 0 : (apState.page - 1) * apState.limit + 1;
  const to = Math.min(apState.page * apState.limit, apState.total);
  ap$("#apPageInfo").textContent = `${from}–${to} of ${apState.total}`;
  ap$("#apPageNow").textContent = `Page ${apState.page} of ${apState.pages}`;
  ap$("#apPrev").disabled = apState.page <= 1;
  ap$("#apNext").disabled = apState.page >= apState.pages;
}

/* -------------------------------------------------------------- edit modal */
// [formFieldId, backend key, kind]  kind: text | list | select
const AP_FIELDS = [
  ["displayName", "displayName", "text"],
  ["profileType", "profileType", "select"],
  ["role", "role", "text"],
  ["contactName", "contactName", "text"],
  ["email", "email", "text"],
  ["phone", "phone", "text"],
  ["city", "city", "text"],
  ["province", "province", "text"],
  ["availability", "availability", "text"],
  ["calendlyLink", "calendlyLink", "text"],
  ["specialties", "specialties", "list"],
  ["languages", "languages", "list"],
  ["education", "education", "text"],
  ["experience", "experience", "text"],
  ["services", "services", "text"],
  ["shortDescription", "shortDescription", "text"],
];

function apFillForm(p) {
  AP_FIELDS.forEach(([id, key, kind]) => {
    const el = ap$(`#apf_${id}`);
    if (!el) return;
    if (id === "profileType") {
      el.value =
        /clinic/i.test(p.profileType || "") &&
        !/individual|clinician/i.test(p.profileType || "")
          ? "clinic"
          : "individual";
      return;
    }
    let value = p[key];
    if (kind === "list") value = apArr(value);
    el.value = value == null ? "" : value;
  });
  ap$("#apf_status").value = (p.status || "pending").toLowerCase();
}
function apOpenEdit(id) {
  const p = apState.rows.find((r) => r._id === id);
  if (!p) return;
  apState.editingId = id;
  apState.editingOrig = p;
  apFillForm(p);
  ap$("#apEditTitle").textContent = "Edit profile request";
  ap$("#apEditSub").textContent = p.displayName || p.contactName || "";
  ap$("#apEditModal").classList.add("open");
}
function apOpenAdd() {
  apState.editingId = null;
  apState.editingOrig = null;
  apFillForm({ profileType: "individual", status: "approved" });
  ap$("#apEditTitle").textContent = "Add profile";
  ap$("#apEditSub").textContent = "Create a new profile";
  ap$("#apEditModal").classList.add("open");
}
function apCloseEdit() {
  ap$("#apEditModal").classList.remove("open");
}

async function apSave(event) {
  event.preventDefault();
  const payload = {};
  AP_FIELDS.forEach(([id, key, kind]) => {
    const el = ap$(`#apf_${id}`);
    payload[key] = kind === "list" ? apList(el.value) : el.value;
  });
  const status = ap$("#apf_status").value;
  const saveBtn = ap$("#apSaveBtn");
  saveBtn.disabled = true;
  saveBtn.textContent = "Saving...";
  try {
    const editing = apState.editingId;
    let id = editing;
    if (editing) {
      const res = await fetch(`${AP_API}/api/profiles/${editing}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        apToast(apErr(data));
        return;
      }
    } else {
      const res = await fetch(`${AP_API}/api/profiles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        apToast(apErr(data));
        return;
      }
      id = data.data && (data.data._id || data.data.id);
    }
    // Apply status via the dedicated endpoint when it changed (or on create).
    const origStatus =
      (apState.editingOrig && apState.editingOrig.status) || "pending";
    if (id && status && status !== origStatus) {
      await fetch(`${AP_API}/api/profiles/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
    }
    apCloseEdit();
    apToast(editing ? "Profile updated" : "Profile created");
    await apLoad();
  } catch (error) {
    apToast("Cannot reach the API.");
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Save profile";
  }
}
function apErr(data) {
  if (data && data.errors && Array.isArray(data.errors))
    return data.errors.map((e) => e.message || e.msg || e).join(", ");
  return (data && data.message) || "Could not save profile.";
}

/* ------------------------------------------------------------ delete modal */
function apOpenDelete(id) {
  const p = apState.rows.find((r) => r._id === id);
  if (!p) return;
  apState.deletingId = id;
  ap$("#apDeleteName").textContent =
    p.displayName || p.contactName || "this profile";
  ap$("#apDeleteModal").classList.add("open");
}
function apCloseDelete() {
  ap$("#apDeleteModal").classList.remove("open");
}
async function apConfirmDelete() {
  const id = apState.deletingId;
  if (!id) return;
  const btn = ap$("#apDeleteConfirm");
  btn.disabled = true;
  btn.textContent = "Deleting...";
  try {
    const res = await fetch(`${AP_API}/api/profiles/${id}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      apCloseDelete();
      apToast("Profile deleted");
      if (apState.rows.length === 1 && apState.page > 1) apState.page -= 1;
      await apLoad();
    } else {
      apToast((data && data.message) || "Could not delete profile.");
    }
  } catch (error) {
    apToast("Cannot reach the API.");
  } finally {
    btn.disabled = false;
    btn.textContent = "Delete profile";
  }
}

/* --------------------------------------------------------------- events */
document.addEventListener("click", (event) => {
  const edit = event.target.closest("[data-edit]");
  if (edit) apOpenEdit(edit.dataset.edit);
  const del = event.target.closest("[data-delete]");
  if (del) apOpenDelete(del.dataset.delete);
  const filter = event.target.closest("[data-status-filter]");
  if (filter) {
    apState.status = filter.dataset.statusFilter;
    apState.page = 1;
    document
      .querySelectorAll("[data-status-filter]")
      .forEach((b) => b.classList.toggle("on", b === filter));
    apLoad();
  }
  if (event.target.matches(".modal-scrim")) {
    apCloseEdit();
    apCloseDelete();
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    apCloseEdit();
    apCloseDelete();
  }
});

let apSearchTimer;
window.addEventListener("DOMContentLoaded", () => {
  ap$("#apPrev").addEventListener("click", () => {
    if (apState.page > 1) {
      apState.page--;
      apLoad();
    }
  });
  ap$("#apNext").addEventListener("click", () => {
    if (apState.page < apState.pages) {
      apState.page++;
      apLoad();
    }
  });
  ap$("#apSearch").addEventListener("input", (e) => {
    clearTimeout(apSearchTimer);
    apSearchTimer = setTimeout(() => {
      apState.q = e.target.value.trim();
      apState.page = 1;
      apLoad();
    }, 300);
  });
  ap$("#apAddBtn").addEventListener("click", apOpenAdd);
  ap$("#apEditForm").addEventListener("submit", apSave);
  ap$("#apEditCancel").addEventListener("click", apCloseEdit);
  ap$("#apDeleteCancel").addEventListener("click", apCloseDelete);
  ap$("#apDeleteConfirm").addEventListener("click", apConfirmDelete);
  const logout = ap$("#apLogout");
  if (logout)
    logout.addEventListener("click", () => {
      localStorage.removeItem("brainfxOwnerAdminSession");
      window.location.href = "admin.html";
    });
  apLoad();
});
