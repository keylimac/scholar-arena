(function () {
  "use strict";
  var form = document.getElementById("reset-form"), mode = form.dataset.mode;
  var message = document.getElementById("message"), button = form.querySelector("button[type=submit]");
  var token = new URLSearchParams(location.search).get("token") || "";
  function report(text, ok) { message.textContent = text; message.className = "msg show" + (ok ? " ok" : ""); }
  if (mode === "reset") {
    // Prevent third-party scripts from inheriting a token in the address bar.
    history.replaceState(null, "", location.pathname);
    if (!/^[a-f0-9]{64}$/i.test(token)) { report("This reset link is invalid. Request a new one.", false); button.disabled = true; }
  }
  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    var body, path;
    if (mode === "forgot") {
      path = "/api/auth/forgot-password"; body = { email: document.getElementById("email").value.trim() };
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
      else {
        report("Password changed. You can now sign in with the new password.", true);
        form.hidden = true;
      }
    } catch (_) { report("Cannot reach the server.", false); }
    finally { if (!form.hidden) button.disabled = false; }
  });
})();
