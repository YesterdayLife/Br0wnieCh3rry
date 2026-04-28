const signupForm = document.getElementById("signupForm");
const errorEl = document.getElementById("error");
const successEl = document.getElementById("success");

// ===== GOOGLE BUTTON (UI only) =====
document.getElementById("googleSignupBtn").addEventListener("click", function () {
  alert("Google Sign-Up จะเปิดใช้งานเร็วๆ นี้ กรุณาสมัครด้วย Email ก่อนนะครับ 🙏");
});

// ===== SIGNUP FORM =====
signupForm.addEventListener("submit", async function (e) {
  e.preventDefault();
  errorEl.textContent = "";
  successEl.textContent = "";

  const userId = document.getElementById("signupUserId").value.trim();
  const email = document.getElementById("signupEmail").value.trim();
  const password = document.getElementById("signupPassword").value;
  const confirm = document.getElementById("confirmPassword").value;

  // Validation
  if (!userId || !email || !password || !confirm) {
    errorEl.textContent = "กรุณากรอกข้อมูลให้ครบทุกช่อง";
    return;
  }

  if (password.length < 6) {
    errorEl.textContent = "Password ต้องมีอย่างน้อย 6 ตัวอักษร";
    return;
  }

  if (password !== confirm) {
    errorEl.textContent = "Password ไม่ตรงกัน กรุณาตรวจสอบอีกครั้ง";
    return;
  }

  try {
    await window.apiRequest("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ userId, email, password }),
    });

    successEl.textContent = "สมัครสมาชิกสำเร็จ! กำลังพาไปหน้า Login...";
    setTimeout(() => {
      window.location.href = "login.html";
    }, 1800);
  } catch (err) {
    errorEl.textContent = err.message || "สมัครสมาชิกไม่สำเร็จ";
  }
});

