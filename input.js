/***********************
 * STAGING TABLE WORKFLOW (in-memory only)
 ***********************/

let stagingData = [];
let editingId = null; // local temp id

const $ = (id) => document.getElementById(id);

const statusOpts = (v) =>
  ["waiting", "paid", "cancel"]
    .map((s) => `<option ${s === v ? "selected" : ""}>${s}</option>`)
    .join("");

const shipOpts = (v) =>
  ["waiting", "shipped", "hold", "re-sale"]
    .map((s) => `<option ${s === v ? "selected" : ""}>${s}</option>`)
    .join("");

document.addEventListener("DOMContentLoaded", () => {
  const form = $("stockForm");
  if (form) {
    form.addEventListener("submit", (e) => e.preventDefault());
  }

  const addBtn = $("addBtn");
  if (addBtn) {
    addBtn.addEventListener("click", (e) => {
      e.preventDefault();
      addToStaging();
    });
  }

  const applyBtn = $("applyBtn");
  if (applyBtn) {
    applyBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      await applyAll();
    });
  }

  // default select values
  const statusEl = $("status");
  if (statusEl) statusEl.value = "waiting";

  render();
});

// Clear staged rows only when leaving this page (switching pages / back-forward cache)
window.addEventListener("pagehide", () => {
  stagingData = [];
  editingId = null;
});

function newTempId() {
  return `${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function getFormRecord() {
  return {
    tempId: newTempId(),
    name: $("name").value.trim(),
    date: $("date").value,
    code: $("code").value.trim(),
    price: +$("price").value,
    status: $("status").value || "waiting",
    shipping: $("shipping").value || "waiting",
  };
}

function validateStagedRecord(r) {
  if (!r.name || !r.code) return "กรุณากรอก Name และ Code";
  if (!r.date) return "กรุณากรอก Date";
  if (!Number.isFinite(r.price)) return "กรุณากรอก Price";
  return null;
}

function addToStaging() {
  hideMessage();

  const keepDate = $("date").value;
  const rec = getFormRecord();
  const err = validateStagedRecord(rec);
  if (err) {
    alert(err);
    return;
  }

  stagingData.unshift(rec);
  clearInputKeepDate(keepDate);
  render();
}

function render() {
  const tb = $("result");
  if (!tb) return;

  tb.innerHTML = "";
  if (!stagingData.length) {
    tb.innerHTML = `<tr><td colspan="7" class="text-center">No staged records</td></tr>`;
  } else {
    stagingData.forEach((d) => {
      tb.innerHTML += editingId === d.tempId ? editRowHtml(d) : rowHtml(d);
    });
  }

  updatePendingUI();
}

function updatePendingUI() {
  const badge = $("pendingCountBadge");
  const applyBtn = $("applyBtn");

  const count = stagingData.length;
  if (badge) {
    badge.textContent = `${count} records pending`;
    badge.style.display = count ? "inline-block" : "none";
  }
  if (applyBtn) {
    applyBtn.disabled = count === 0;
  }
}

function rowHtml(d) {
  return `
  <tr class="table-warning">
    <td>${escapeHtml(d.name)}</td>
    <td>${escapeHtml(d.date)}</td>
    <td>${escapeHtml(d.code)}</td>
    <td>${escapeHtml(String(d.price))}</td>
    <td>
      <select class="form-select form-select-sm"
        onchange="updateInline('${d.tempId}', 'status', this.value)">
        ${statusOpts(d.status)}
      </select>
    </td>
    <td>
      <select class="form-select form-select-sm"
        onchange="updateInline('${d.tempId}', 'shipping', this.value)">
        ${shipOpts(d.shipping)}
      </select>
    </td>
    <td>
      <button type="button" class="btn btn-sm btn-warning" onclick="editRow('${d.tempId}')">Edit</button>
      <button type="button" class="btn btn-sm btn-danger" onclick="deleteRow('${d.tempId}')">Delete</button>
    </td>
  </tr>`;
}

function editRowHtml(d) {
  return `
  <tr class="table-warning">
    <td><input id="e_name" class="form-control form-control-sm" value="${escapeAttr(d.name)}"></td>
    <td><input id="e_date" type="date" class="form-control form-control-sm" value="${escapeAttr(d.date)}"></td>
    <td><input id="e_code" class="form-control form-control-sm" value="${escapeAttr(d.code)}"></td>
    <td><input id="e_price" type="number" class="form-control form-control-sm" value="${escapeAttr(String(d.price))}"></td>
    <td>
      <select id="e_status" class="form-select form-select-sm">
        ${statusOpts(d.status)}
      </select>
    </td>
    <td>
      <select id="e_shipping" class="form-select form-select-sm">
        ${shipOpts(d.shipping)}
      </select>
    </td>
    <td>
      <button type="button" class="btn btn-sm btn-success" onclick="saveRow('${d.tempId}')">Apply</button>
      <button type="button" class="btn btn-sm btn-secondary" onclick="cancelEdit()">Cancel</button>
    </td>
  </tr>`;
}

function editRow(tempId) {
  hideMessage();
  editingId = tempId;
  render();
}

function cancelEdit() {
  editingId = null;
  render();
}

function saveRow(tempId) {
  hideMessage();

  const i = stagingData.findIndex((d) => d.tempId === tempId);
  if (i < 0) return;

  const next = {
    ...stagingData[i],
    name: $("e_name").value.trim(),
    date: $("e_date").value,
    code: $("e_code").value.trim(),
    price: +$("e_price").value,
    status: $("e_status").value,
    shipping: $("e_shipping").value,
  };

  const err = validateStagedRecord(next);
  if (err) {
    alert(err);
    return;
  }

  stagingData[i] = next;
  editingId = null;
  render();
}

function deleteRow(tempId) {
  hideMessage();
  if (!confirm("คุณต้องการลบข้อมูลนี้หรือไม่?")) return;
  stagingData = stagingData.filter((d) => d.tempId !== tempId);
  if (editingId === tempId) editingId = null;
  render();
}

function updateInline(tempId, field, value) {
  const i = stagingData.findIndex((d) => d.tempId === tempId);
  if (i < 0) return;
  stagingData[i][field] = value;
}

async function applyAll() {
  hideMessage();

  if (!stagingData.length) return;
  if (editingId) {
    alert("Please finish editing (Apply/Cancel) before saving all records.");
    return;
  }

  const applyBtn = $("applyBtn");
  if (applyBtn) applyBtn.disabled = true;

  const toSend = stagingData.slice().reverse(); // keep original add order if desired
  const failed = [];
  let savedCount = 0;

  for (const r of toSend) {
    try {
      await window.apiRequest("/api/records", {
        method: "POST",
        body: JSON.stringify({
          name: r.name,
          date: r.date,
          code: r.code,
          price: r.price,
          status: r.status,
          shipping: r.shipping,
        }),
      });
      savedCount += 1;
    } catch (e) {
      console.error(e);
      failed.push(r);
    }
  }

  // keep only failed rows staged (so user can retry)
  stagingData = failed.reverse();
  render();

  if (savedCount > 0 && failed.length === 0) {
    showMessage("success", `${savedCount} records saved!`);
  } else if (savedCount > 0 && failed.length > 0) {
    showMessage(
      "warning",
      `${savedCount} records saved, ${failed.length} failed. Please review and try Apply again.`
    );
  } else {
    showMessage("danger", `Failed to save ${failed.length} records. Please try again.`);
  }
}

function clearInputKeepDate(dateValue) {
  $("name").value = "";
  $("code").value = "";
  $("price").value = "";
  $("status").value = "waiting";
  $("shipping").value = "waiting";
  $("date").value = dateValue;
}

function showMessage(kind, text) {
  const box = $("applyMessage");
  if (!box) return;
  box.className = `alert alert-${kind} mt-3`;
  box.textContent = text;
  box.style.display = "block";
}

function hideMessage() {
  const box = $("applyMessage");
  if (!box) return;
  box.style.display = "none";
  box.textContent = "";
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
