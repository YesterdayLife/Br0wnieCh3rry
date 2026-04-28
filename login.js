// ===== GOOGLE BUTTON (UI only — Firebase to be connected later) =====
document.getElementById("googleBtn").addEventListener("click", function () {
  alert("Google Sign-In จะเปิดใช้งานเร็วๆ นี้ กรุณา Sign in ด้วย User ID และ Password ก่อนนะครับ 🙏");
});

// ===== LOGIN FORM =====
const form = document.getElementById("loginForm");
const userIdInput = document.getElementById("userId");
const passwordInput = document.getElementById("password");
const errorEl = document.getElementById("error");

form.addEventListener("submit", async function (e) {
  e.preventDefault();
  errorEl.textContent = "";

  const userId = userIdInput.value.trim();
  const password = passwordInput.value.trim();

  if (!userId || !password) {
    errorEl.textContent = "กรุณากรอก User ID และ Password";
    return;
  }

  try {
    const json = await window.apiRequest("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ userId, password }),
    });

    localStorage.setItem("authToken", json.data.token);
    localStorage.setItem("userId", json.data.user.userId);
    localStorage.setItem("loggedIn", "true"); // backward-compat for any old checks

    window.location.href = "customer-data.html";
  } catch (err) {
    errorEl.textContent = err.message || "User ID หรือ Password ไม่ถูกต้อง";
    passwordInput.value = "";
    passwordInput.focus();
  }
});

