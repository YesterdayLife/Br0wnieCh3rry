const $ = id => document.getElementById(id);

let currentData = [];
const editedRows = new Map(); // id -> draft record (full payload)
const originalRows = new Map(); // id -> original record snapshot
const editingIds = new Set(); // ids currently in "edit row" mode
let sortState = { column: null, direction: "asc" };

/* init */
document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll("input, select").forEach((el) =>
    el.addEventListener("input", () => {
      void searchData();
    })
  );

  attachSortHandlers();
  updateSortIcons();

  const clearBtn = document.getElementById("clearSearchBtn");
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      clearSearch();
    });
  }

  ensureBulkApplyBar();
  updateBulkApplyBar();

  void refreshSummary();
  void searchData();
});

function clearSearch() {
  editingIds.clear();
  editedRows.clear();
  originalRows.clear();
  const elName = $("name");
  const elDate = $("date");
  const elCode = $("code");
  const elPrice = $("price");
  const elStatus = $("status");
  const elShipping = $("shipping");

  if (elName) elName.value = "";
  if (elDate) elDate.value = "";
  if (elCode) elCode.value = "";
  if (elPrice) elPrice.value = "";
  if (elStatus) elStatus.value = "";
  if (elShipping) elShipping.value = "";

  void searchData();
}

/* search */
async function searchData() {
  const params = new URLSearchParams();
  const name = $("name").value.trim();
  const date = $("date").value;
  const code = $("code").value.trim();
  const price = $("price").value.trim();
  const status = $("status").value;
  const shipping = $("shipping").value;

  if (name) params.set("name", name);
  if (date) params.set("date", date);
  if (code) params.set("code", code);
  if (status) params.set("status", status);
  if (shipping) params.set("shipping", shipping);

  try {
    const q = params.toString();
    const json = await window.apiRequest(`/api/records${q ? `?${q}` : ""}`);
    let rows = Array.isArray(json.data) ? json.data : [];

    // Frontend-only filter for price (backend spec doesn't require price filter)
    if (price) rows = rows.filter((r) => String(r.price) === String(price));

    currentData = applySort(rows);
    // Keep edits only for rows still visible; otherwise clear.
    const visibleIds = new Set(currentData.map((r) => r.id));
    for (const id of Array.from(editedRows.keys())) {
      if (!visibleIds.has(id)) editedRows.delete(id);
    }
    for (const id of Array.from(originalRows.keys())) {
      if (!visibleIds.has(id)) originalRows.delete(id);
    }
    for (const id of Array.from(editingIds.values())) {
      if (!visibleIds.has(id)) editingIds.delete(id);
    }

    render(currentData);
    updateBulkApplyBar();
    updateSortIcons();
  } catch (e) {
    console.error(e);
    alert(e.message || "โหลดข้อมูลไม่สำเร็จ");
  }
}

/* render */
function render(data){
 const tb = $("result");
 tb.innerHTML = "";

 if(!data.length){
  tb.innerHTML = `<tr><td colspan="7" class="text-center">No data</td></tr>`;
  return;
 }

 data.forEach(d => {
  tb.innerHTML += editingIds.has(d.id) ? editRowHtml(d) : rowHtml(d);
 });
}

/* normal row */
function rowHtml(d){
 const isEdited = editedRows.has(d.id);
 return `
 <tr>
  <td>${d.name}</td>
  <td>${d.date}</td>
  <td>${d.code}</td>
  <td>${d.price}</td>
  <td>
   <select class="form-select form-select-sm"
    onchange="stageField(${d.id},'status',this.value)">
    ${statusOpts(d.status)}
   </select>
  </td>
  <td>
   <select class="form-select form-select-sm"
    onchange="stageField(${d.id},'shipping',this.value)">
    ${shipOpts(d.shipping)}
   </select>
  </td>
  <td>
   <button type="button" class="btn btn-sm ${editingIds.has(d.id) ? "btn-secondary" : "btn-warning"}"
     onclick="${editingIds.has(d.id) ? `cancelEdit(${d.id})` : `editRow(${d.id})`}">
     ${editingIds.has(d.id) ? "Cancel" : "Edit"}
   </button>
   <button type="button" class="btn btn-sm ${isEdited ? "btn-outline-success" : "btn-danger"}"
     onclick="${isEdited ? `revertRow(${d.id})` : `deleteRow(${d.id})`}">
     ${isEdited ? "Revert" : "Delete"}
   </button>
  </td>
 </tr>`;
}

/* edit row */
function editRowHtml(d){
 const draft = editedRows.get(d.id) || d;
 return `
 <tr>
  <td><input class="form-control form-control-sm" value="${escapeAttr(draft.name)}"
    oninput="stageField(${d.id},'name',this.value)"></td>
  <td><input type="date" class="form-control form-control-sm" value="${escapeAttr(draft.date)}"
    oninput="stageField(${d.id},'date',this.value)"></td>
  <td><input class="form-control form-control-sm" value="${escapeAttr(draft.code)}"
    oninput="stageField(${d.id},'code',this.value)"></td>
  <td><input type="number" class="form-control form-control-sm" value="${escapeAttr(String(draft.price))}"
    oninput="stageField(${d.id},'price',this.value)"></td>
  <td>
   <select class="form-select form-select-sm"
    onchange="stageField(${d.id},'status',this.value)">
    ${statusOpts(draft.status)}
   </select>
  </td>
  <td>
   <select class="form-select form-select-sm"
    onchange="stageField(${d.id},'shipping',this.value)">
    ${shipOpts(draft.shipping)}
   </select>
  </td>
  <td>
   <button type="button" class="btn btn-sm btn-secondary" onclick="cancelEdit(${d.id})">Close</button>
  </td>
 </tr>`;
}

/* actions */
function editRow(id){
  editingIds.add(id);
  // ensure we have an original snapshot
  if (!originalRows.has(id)) {
    const row = currentData.find((r) => r.id === id);
    if (row) originalRows.set(id, { ...row });
  }
  render(currentData);
  updateBulkApplyBar();
}

function cancelEdit(id){
  editingIds.delete(id);
  render(currentData);
  updateBulkApplyBar();
}

function revertRow(id) {
  // revert draft to original snapshot (and remove from editedRows)
  const orig = originalRows.get(id);
  if (orig) {
    const i = currentData.findIndex((r) => r.id === id);
    if (i >= 0) currentData[i] = { ...orig };
  }
  editedRows.delete(id);
  originalRows.delete(id);
  render(currentData);
  updateBulkApplyBar();
}

function stageField(id, field, value){
  const i = currentData.findIndex((r) => r.id === id);
  if (i < 0) return;

  const base = editedRows.get(id) || currentData[i];
  if (!originalRows.has(id)) originalRows.set(id, { ...currentData[i] });

  const draft = { ...base };
  if (field === "price") {
    draft.price = value === "" ? NaN : Number(value);
  } else {
    draft[field] = value;
  }

  editedRows.set(id, draft);
  currentData[i] = { ...draft };
  // keep current sort order after edits
  currentData = applySort(currentData);
  render(currentData);
  updateBulkApplyBar();
  updateSortIcons();
}

/* options */
const statusOpts = v =>
 ["waiting","paid","cancel"]
 .map(s => `<option ${s===v?"selected":""}>${s}</option>`).join("");

const shipOpts = v =>
 ["waiting","shipped","hold","re-sale"]
 .map(s => `<option ${s===v?"selected":""}>${s}</option>`).join("");

// hamburger logic moved to menu.js

function deleteRow(id) {
  void deleteRowAsync(id);
}

async function deleteRowAsync(id) {
  if (!confirm("คุณต้องการลบข้อมูลนี้หรือไม่?")) return;
  try {
    await window.apiRequest(`/api/records/${id}`, { method: "DELETE" });
    editingIds.delete(id);
    editedRows.delete(id);
    originalRows.delete(id);
    await searchData();
    await refreshSummary();
  } catch (e) {
    console.error(e);
    alert(e.message || "ลบไม่สำเร็จ");
  }
}

function ensureBulkApplyBar() {
  if (document.getElementById("bulkApplyBar")) return;

  const tableCardTitle = Array.from(document.querySelectorAll(".card-section-title")).find((el) =>
    (el.textContent || "").includes("Order Records")
  );
  const container = tableCardTitle ? tableCardTitle.parentElement : null;
  if (!container) return;

  const bar = document.createElement("div");
  bar.id = "bulkApplyBar";
  bar.className = "d-flex justify-content-end align-items-center gap-2 mb-2";
  bar.innerHTML = `
    <span id="bulkApplyStatus" class="text-muted small me-auto"></span>
    <button type="button" class="btn btn-outline-secondary btn-sm" id="discardAllBtn" disabled>
      Cancel all
    </button>
    <button type="button" class="btn btn-success btn-sm" id="applyAllBtn" disabled>
      Apply (0 changes)
    </button>
  `;

  container.insertBefore(bar, container.children[1] || null);

  const applyBtn = document.getElementById("applyAllBtn");
  const discardBtn = document.getElementById("discardAllBtn");
  if (applyBtn) applyBtn.addEventListener("click", () => void applyEdits());
  if (discardBtn) discardBtn.addEventListener("click", () => cancelAllEdits());
}

function updateBulkApplyBar() {
  const applyBtn = document.getElementById("applyAllBtn");
  const discardBtn = document.getElementById("discardAllBtn");
  const status = document.getElementById("bulkApplyStatus");

  const count = editedRows.size;
  if (applyBtn) {
    applyBtn.textContent = `Apply (${count} changes)`;
    applyBtn.disabled = count === 0;
  }
  if (discardBtn) discardBtn.disabled = count === 0;
  if (status) {
    status.textContent = count ? `${count} row(s) edited (not saved yet)` : "";
  }
}

function cancelAllEdits() {
  for (const [id, orig] of originalRows.entries()) {
    const i = currentData.findIndex((r) => r.id === id);
    if (i >= 0) currentData[i] = { ...orig };
  }
  editedRows.clear();
  originalRows.clear();
  editingIds.clear();
  render(currentData);
  updateBulkApplyBar();
}

async function applyEdits() {
  if (editedRows.size === 0) return;

  const applyBtn = document.getElementById("applyAllBtn");
  const discardBtn = document.getElementById("discardAllBtn");
  if (applyBtn) applyBtn.disabled = true;
  if (discardBtn) discardBtn.disabled = true;

  const tasks = [];
  for (const [id, d] of editedRows.entries()) {
    tasks.push(
      window
        .apiRequest(`/api/records/${id}`, {
          method: "PUT",
          body: JSON.stringify({
            name: d.name,
            date: d.date,
            code: d.code,
            price: d.price,
            status: d.status,
            shipping: d.shipping,
          }),
        })
        .then(
          () => ({ id, ok: true }),
          (err) => ({ id, ok: false, err })
        )
    );
  }

  const results = await Promise.all(tasks);
  const failed = results.filter((r) => !r.ok);

  // Clear successful edits; keep failed ones so user can retry
  for (const r of results) {
    if (r.ok) {
      editedRows.delete(r.id);
      originalRows.delete(r.id);
      editingIds.delete(r.id);
    }
  }

  updateBulkApplyBar();

  if (failed.length) {
    console.error("Failed updates:", failed);
    alert(`Updated ${results.length - failed.length} row(s). Failed ${failed.length} row(s).`);
  }

  // Re-fetch to ensure UI matches DB (and keep filters)
  await searchData();
  await refreshSummary();
}

async function refreshSummary() {
  try {
    const json = await window.apiRequest("/api/summary");
    const s = json.data || {};
    const total = s.total ?? 0;
    const paid = s.paid ?? 0;
    const waiting = s.waiting ?? 0;
    const shipped = s.shipped ?? 0;

    const elTotal = document.getElementById("totalCount");
    const elPaid = document.getElementById("paidCount");
    const elWaiting = document.getElementById("waitingCount");
    const elShipped = document.getElementById("shippedCount");

    if (elTotal) elTotal.textContent = total;
    if (elPaid) elPaid.textContent = paid;
    if (elWaiting) elWaiting.textContent = waiting;
    if (elShipped) elShipped.textContent = shipped;
  } catch (e) {
    console.error(e);
  }
}

function attachSortHandlers() {
  document.querySelectorAll("th.sortable[data-column]").forEach((th) => {
    th.addEventListener("click", () => {
      const col = th.getAttribute("data-column");
      if (!col) return;
      if (sortState.column === col) {
        sortState.direction = sortState.direction === "asc" ? "desc" : "asc";
      } else {
        sortState.column = col;
        sortState.direction = "asc";
      }
      currentData = applySort(currentData);
      render(currentData);
      updateSortIcons();
    });
  });
}

function applySort(data) {
  if (!sortState.column) return [...data];
  return sortData(data, sortState.column, sortState.direction);
}

function sortData(data, column, direction) {
  return [...data].sort((a, b) => {
    let valA = a[column];
    let valB = b[column];

    if (column === "date") {
      valA = new Date(valA);
      valB = new Date(valB);
    } else if (column === "price") {
      valA = Number(valA);
      valB = Number(valB);
    } else {
      valA = String(valA ?? "").toLowerCase();
      valB = String(valB ?? "").toLowerCase();
    }

    if (valA < valB) return direction === "asc" ? -1 : 1;
    if (valA > valB) return direction === "asc" ? 1 : -1;
    return 0;
  });
}

function updateSortIcons() {
  document.querySelectorAll("th.sortable[data-column]").forEach((th) => {
    const col = th.getAttribute("data-column");
    const icon = th.querySelector(".sort-icon");
    th.classList.remove("sorted-active");
    if (!icon) return;

    if (!sortState.column || sortState.column !== col) {
      icon.textContent = "↕";
      return;
    }

    th.classList.add("sorted-active");
    icon.textContent = sortState.direction === "asc" ? "↑" : "↓";
  });
}

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(s) {
  return escapeHtml(s).replaceAll("\n", " ");
}

