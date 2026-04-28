// Frontend API helper for Browniech3rry backend
// Default backend: http://localhost:3001 (change if needed)
window.API_BASE = window.API_BASE || "http://localhost:3001";

window.apiRequest = async function apiRequest(path, options = {}) {
  const url = `${window.API_BASE}${path}`;
  const token = localStorage.getItem("authToken");
  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });

  let json;
  try {
    json = await res.json();
  } catch {
    json = { success: false, data: null, message: "Invalid JSON from server" };
  }

  if (!res.ok || !json?.success) {
    const msg = json?.message || `Request failed (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    err.payload = json;
    throw err;
  }
  return json;
};


