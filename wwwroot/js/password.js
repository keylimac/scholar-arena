(function () {
  "use strict";
  var form = document.getElementById("reset-form"), mode = form.dataset.mode;
  var message = document.getElementById("message"), button = form.querySelector("button[type=submit]");
  var token = new URLSearchParams(location.search).get("token") || "";
  function report(text, ok) { message.textContent = text; message.className = "msg show" + (ok ? " ok" : ""); }
  if (mode === "reset") {
    // Prevent third-party scripts from inheriting a token in the address bar.
    history.replaceState(null, "", location.pathname);
    if (!/^[a-f0-9]{64}$/i.test(token)) { report("This reset link is invalid or has expired. Start again from Forgot password.", false); button.disabled = true; }
  }
  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    var body, path, leaving = false;
    if (mode === "forgot") {
      path = "/api/auth/forgot-password"; body = { email: document.getElementById("email").value.trim() };
    } else if (mode === "recover") {
      path = "/api/auth/recover";
      body = { email: document.getElementById("email").value.trim(), code: document.getElementById("code").value.trim() };
    } else {
      path = "/api/auth/reset-password";
      var password = document.getElementById("password").value, confirm = document.getElementById("confirm").value;
      if (password !== confirm) { report("Passwords do not match.", false); return; }
      body = { token: token, password: password, confirm: confirm };
    }
    button.disabled = true;
    try {
      var response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok) { report(data.error || "Request failed. Try again.", false); return; }
      if (mode === "forgot") report(data.message || "Check your email for a reset link.", true);
      else if (mode === "recover") {
        leaving = true;
        location.href = "/reset-password.html?token=" + encodeURIComponent(data.resetToken || "");
      } else {
        report("Password changed. You can now sign in with the new password.", true);
        form.hidden = true;
        // The old code no longer works, so show the new one
        if (data.recoveryCode && typeof showRecoveryCode === "function")
          showRecoveryCode(data.recoveryCode, function () { location.href = "/login.html"; });
      }
    } catch (_) { report("Cannot reach the server.", false); }
    // Re-enable after any failure (e.g. a mistyped recovery code) so the student can retry;
    // stay disabled only while leaving for the reset page or once the form is done.
    finally { if (!form.hidden && !leaving) button.disabled = false; }
  });
})();
