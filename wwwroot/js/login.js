/* ═══════════════════════════════════════════════════════
   SCHOLAR ARENA — login / sign-up interactions
   Every control is wired to real behavior. Submit posts to
   the MongoDB-backed auth API (POST /api/auth/login|signup);
   on success the server issues an HttpOnly login cookie. Set MONGODB_URI/MONGODB_DB
   on the server to point at the real database.
   ═══════════════════════════════════════════════════════ */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var form = $("auth-form");
  var mode = "login"; // "login" | "signup"

  var ui = {
    title: $("auth-title"), sub: $("auth-sub"), submit: $("auth-submit"),
    switch: $("switch"), formErr: $("form-err"), formErrText: $("form-err-text"),
    passMsg: $("pass-msg")
  };

  // ── tab / mode switching ──
  // One form does double duty for "Log in" and "Create account". setMode flips between the
  // two: it toggles the active tab, shows/hides the signup-only fields (anything marked
  // data-only="signup", like Name + Confirm password), and swaps all the labels and button
  // text. We also set the right autocomplete hint so browsers offer the correct password.
  function setMode(m) {
    mode = m;
    document.querySelectorAll('.tabs [data-tab]').forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-tab") === m);
    });
    document.querySelectorAll('[data-only]').forEach(function (el) {
      el.classList.toggle("hide", el.getAttribute("data-only") !== m);
    });
    if (m === "signup") {
      ui.title.textContent = "Create your account";
      ui.sub.textContent = "Join Scholar Arena and start winning the week.";
      ui.submit.childNodes[0].nodeValue = "Create account ";
      ui.switch.innerHTML = 'Already have an account? <button type="button" data-tab="login">Log in</button>';
      $("f-pass").setAttribute("autocomplete", "new-password");
    } else {
      ui.title.textContent = "Welcome back";
      ui.sub.textContent = "Log in to your Scholar Arena workspace.";
      ui.submit.childNodes[0].nodeValue = "Log in ";
      ui.switch.innerHTML = 'New to Scholar Arena? <button type="button" data-tab="signup">Create an account</button>';
      $("f-pass").setAttribute("autocomplete", "current-password");
    }
    clearErrors();
    wireSwitch();
  }
  // The "switch mode" links live inside markup that setMode rewrites, so the old buttons get
  // thrown away each time. We re-attach their click handlers here, and setMode calls this
  // again after every rebuild so the new links stay clickable.
  function wireSwitch() {
    document.querySelectorAll('[data-tab]').forEach(function (b) {
      b.onclick = function () { setMode(b.getAttribute("data-tab")); };
    });
  }

  // ── password visibility ──
  $("peek").onclick = function () {
    var p = $("f-pass"), hidden = p.type === "password";
    p.type = hidden ? "text" : "password";
    this.setAttribute("aria-label", hidden ? "Hide password" : "Show password");
  };

  // Password reset is a separate form so the student can return to login.
  $("forgot").onclick = function () { window.location.href = "/forgot-password.html"; };

  // ── validation helpers ──
  // markField toggles the red "invalid" styling on one field; clearErrors resets them all
  // and restores the default password hint; showFormMsg shows the banner at the top of the
  // form (kind "info" is the neutral blue style, anything else reads as an error).
  function markField(fldId, bad) {
    var fld = $(fldId);
    fld.classList.toggle("invalid", bad);
    var input = fld.querySelector(".input");
    if (input) input.classList.toggle("invalid", bad);
  }
  function clearErrors() {
    ["fld-name", "fld-email", "fld-pass", "fld-confirm"].forEach(function (id) { markField(id, false); });
    ui.formErr.classList.remove("show");
    ui.passMsg.textContent = mode === "signup" ? "Password must be 8–256 characters." : "Enter your password.";
  }
  function showFormMsg(text, kind) {
    ui.formErrText.textContent = text;
    ui.formErr.classList.toggle("info", kind === "info");
    ui.formErr.classList.add("show");
  }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // Disable the submit button and swap its label to a "…ing" state while the request is in
  // flight, so the user can't double-submit. Pass false to restore the normal label.
  // (childNodes[0] is the text node; the button also holds an icon node after it.)
  function setLoading(on) {
    ui.submit.disabled = on;
    ui.submit.style.opacity = on ? ".7" : "1";
    ui.submit.childNodes[0].nodeValue = on
      ? (mode === "signup" ? "Creating… " : "Logging in… ")
      : (mode === "signup" ? "Create account " : "Log in ");
  }

  // ── submit ──
  // The heart of the page. Steps: (1) validate the fields client-side and bail early with
  // highlights if anything's off; (2) POST to /api/auth/login or /signup; (3) on failure,
  // show the server's error and highlight the likely culprit (409 = email taken on signup,
  // 401 = wrong email/password on login); (4) on success, the server issues
  // an HttpOnly cookie and we redirect to the dashboard at "/".
  form.onsubmit = async function (e) {
    e.preventDefault();
    clearErrors();

    var name = $("f-name").value.trim();
    var email = $("f-email").value.trim();
    var pass = $("f-pass").value;
    var confirm = $("f-confirm").value;
    var bad = false;

    if (mode === "signup" && !name) { markField("fld-name", true); bad = true; }
    if (!EMAIL_RE.test(email)) { markField("fld-email", true); bad = true; }
    if (pass.length < 8 || pass.length > 256) {
      markField("fld-pass", true); bad = true;
      ui.passMsg.textContent = "Password must be 8–256 characters.";
    }
    if (mode === "signup" && confirm !== pass) { markField("fld-confirm", true); bad = true; }

    if (bad) { showFormMsg("Please fix the highlighted fields.", "error"); return; }

    var remember = mode === "signup" ? true : $("f-remember").checked;
    setLoading(true);
    try {
      var r = await fetch("/api/auth/" + (mode === "signup" ? "signup" : "login"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name, email: email, password: pass, remember: remember })
      });
      var j = await r.json().catch(function () { return {}; });

      if (!r.ok) {
        showFormMsg(j.error || "Something went wrong. Please try again.", "error");
        if (r.status === 409) markField("fld-email", true);
        if (r.status === 401) { markField("fld-email", true); markField("fld-pass", true); }
        setLoading(false);
        return;
      }

      // Recovery code typed as the password: go to the reset screen
      if (j.resetToken) {
        window.location.href = "/reset-password.html?token=" + encodeURIComponent(j.resetToken);
        return;
      }
      // New accounts (and older ones with no code yet) see their recovery code first
      if (j.recoveryCode && typeof showRecoveryCode === "function") {
        showRecoveryCode(j.recoveryCode, function () { window.location.href = "/"; });
        return;
      }
      // The server issues an HttpOnly cookie; never keep an auth token in localStorage.
      window.location.href = "/";
    } catch (_) {
      showFormMsg("Can't reach the server. Is it running?", "error");
      setLoading(false);
    }
  };

  // Fallback display name when the server didn't give us one: turn "jane.doe@x.com" into
  // "Jane Doe" by splitting off the local part, replacing separators with spaces, and
  // capitalizing each word.
  function nameFromEmail(email) {
    var local = (email.split("@")[0] || "Student").replace(/[._-]+/g, " ").trim();
    return local.replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  // ── boot ──
  wireSwitch();
  // An existing, server-verified session may skip login.
  fetch("/api/auth/me", { cache: "no-store" }).then(function (r) {
    if (r.ok) window.location.replace("/");
  }).catch(function () {});
})();
