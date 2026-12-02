"use strict";
// Forgot / reset password (forgot-password.html + reset-password.html + js/password.js).
//
// Scholar Arena does NOT email reset links. Every account gets a one-time recovery
// code, shown once in a popup when the account is created (and again after each
// reset). To reset a password the student:
//   1. opens Forgot password, types their email + recovery code  → POST /api/auth/recover
//   2. the server answers { resetToken }; the page goes to reset-password.html?token=…
//   3. they choose a new password                                  → POST /api/auth/reset-password
//   4. the server answers { ok, recoveryCode } and the popup shows the NEW code
//      (the old one stops working), then Continue goes back to login.
// (Typing the recovery code as the password on the login page is a shortcut into
// step 2 — that's covered in login.test.js.)
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadPage } = require("../lib/harness");

const TOKEN = "ab".repeat(32); // 64 hex chars
const CODE = "K7QM-2XTP-W9NA-4RDE";
const msg = (h) => h.text("#message");
const msgOk = (h) => h.$("#message").classList.contains("ok");
const account = { "student@etsu.edu": { name: "Student", password: "old-password-1", code: CODE } };

async function forgotPage(api = {}) {
  return loadPage({ page: "forgot-password.html", api: Object.assign({ user: null, accounts: account }, api) });
}
async function resetPage(search = "?token=" + TOKEN, api = {}) {
  return loadPage({ page: "reset-password.html", search, api: Object.assign({ user: null }, api) });
}

// ── step 1: forgot-password.html (email + recovery code) ──────────────────────

test("forgot page asks for email AND recovery code, not just an email", async () => {
  const h = await forgotPage();
  assert.equal(h.$("#reset-form").dataset.mode, "recover");
  assert.ok(h.$("#email"), "email field");
  assert.ok(h.$("#code"), "recovery code field");
  assert.equal(h.$("#code").getAttribute("autocomplete"), "off", "browsers must not autofill/save the code");
  assert.ok(h.$('a[href="/login.html"]'), "a way back to login");
  h.close();
});

test("forgot page never calls the email endpoint", async () => {
  const h = await forgotPage();
  await h.type("#email", "student@etsu.edu");
  await h.type("#code", CODE);
  await h.submit("#reset-form");
  assert.equal(h.api.callsTo("POST", "/api/auth/forgot-password").length, 0);
  assert.equal(h.api.callsTo("POST", "/api/auth/recover").length, 1);
  h.close();
});

test("a correct email + code posts trimmed values and opens the reset page with the token", async () => {
  const h = await forgotPage();
  await h.type("#email", "  student@etsu.edu ");
  await h.type("#code", "  " + CODE + "  ");
  await h.submit("#reset-form");
  const [call] = h.api.callsTo("POST", "/api/auth/recover");
  assert.deepEqual(call.body, { email: "student@etsu.edu", code: CODE });
  assert.equal(call.headers["content-type"], "application/json");
  assert.equal(h.navigations.length, 1, "navigated away");
  assert.deepEqual(h.navigatedTo, ["http://localhost/reset-password.html?token=" + TOKEN]);
  assert.equal(h.$("#reset-form button").disabled, true, "stays disabled while leaving (no double submit)");
  h.close();
});

test("the code is accepted in lower case without dashes (server normalises it)", async () => {
  const h = await forgotPage();
  await h.type("#email", "student@etsu.edu");
  await h.type("#code", "k7qm 2xtp w9na 4rde");
  await h.submit("#reset-form");
  assert.equal(h.api.callsTo("POST", "/api/auth/recover")[0].body.code, "k7qm 2xtp w9na 4rde", "sent as typed");
  assert.equal(h.navigations.length, 1);
  h.close();
});

test("a wrong code shows the server's message, stays on the page and lets the student try again", async () => {
  const h = await forgotPage();
  await h.type("#email", "student@etsu.edu");
  await h.type("#code", "AAAA-BBBB-CCCC-DDDD");
  await h.submit("#reset-form");
  assert.equal(msg(h), "That email and recovery code don't match.");
  assert.equal(msgOk(h), false);
  assert.equal(h.navigations.length, 0);
  assert.equal(h.$("#reset-form button").disabled, false, "Continue must be clickable again after a typo");

  await h.type("#code", CODE);
  await h.submit("#reset-form");
  assert.equal(h.api.callsTo("POST", "/api/auth/recover").length, 2);
  assert.equal(h.navigations.length, 1);
  h.close();
});

test("an unknown email gets the same message as a wrong code (no account probing)", async () => {
  const h = await forgotPage();
  await h.type("#email", "nobody@etsu.edu");
  await h.type("#code", CODE);
  await h.submit("#reset-form");
  assert.equal(msg(h), "That email and recovery code don't match.");
  h.close();
});

test("rate limiting / server outage shows a generic retry message", async () => {
  const h = await forgotPage();
  h.api.on("POST", "/api/auth/recover", () => ({ status: 429, body: undefined }));
  await h.type("#email", "student@etsu.edu");
  await h.type("#code", CODE);
  await h.submit("#reset-form");
  assert.equal(msg(h), "Request failed. Try again.");
  assert.equal(h.$("#reset-form button").disabled, false);
  h.close();
});

test("network failure says the server can't be reached and re-enables Continue", async () => {
  const h = await forgotPage();
  h.api.on("POST", "/api/auth/recover", () => { throw new Error("offline"); });
  await h.type("#email", "student@etsu.edu");
  await h.type("#code", CODE);
  await h.submit("#reset-form");
  assert.equal(msg(h), "Cannot reach the server.");
  assert.equal(h.$("#reset-form button").disabled, false);
  h.close();
});

// ── step 3: reset-password.html (choose a new password) ───────────────────────

test("reset page with a missing or malformed token disables the form", async () => {
  for (const search of ["", "?token=not-hex", "?token=" + "ab".repeat(31)]) {
    const h = await resetPage(search);
    assert.match(msg(h), /invalid/i, `token "${search}"`);
    assert.equal(h.$("#reset-form button").disabled, true);
    h.close();
  }
});

test("reset page strips the token from the address bar", async () => {
  const h = await resetPage();
  assert.equal(h.win.location.search, "");
  assert.equal(h.$("#reset-form button").disabled, false);
  h.close();
});

test("mismatched passwords are caught before any request", async () => {
  const h = await resetPage();
  await h.type("#password", "new-password-1");
  await h.type("#confirm", "new-password-2");
  await h.submit("#reset-form");
  assert.equal(msg(h), "Passwords do not match.");
  assert.equal(h.api.callsTo("POST", "/api/auth/reset-password").length, 0);
  h.close();
});

test("successful reset sends token + both passwords, hides the form and shows the NEW recovery code", async () => {
  const h = await resetPage();
  h.api.on("POST", "/api/auth/reset-password", () => ({ body: { ok: true, recoveryCode: "NEWC-ODE2-3456-789A" } }));
  await h.type("#password", "new-password-123");
  await h.type("#confirm", "new-password-123");
  await h.submit("#reset-form");
  const [call] = h.api.callsTo("POST", "/api/auth/reset-password");
  assert.deepEqual(call.body, { token: TOKEN, password: "new-password-123", confirm: "new-password-123" });
  assert.match(msg(h), /Password changed/);
  assert.equal(h.$("#reset-form").hidden, true);

  // the popup with the replacement code
  assert.ok(h.$(".rc-back"), "recovery-code popup is open");
  assert.equal(h.text("#rc-val"), "NEWC-ODE2-3456-789A");
  assert.equal(h.$("#rc-go").disabled, true, "can't continue before confirming it was saved");
  assert.equal(h.navigations.length, 0, "doesn't leave while the code is on screen");
  h.$("#rc-ack").checked = true;
  h.$("#rc-ack").dispatchEvent(new h.win.Event("change"));
  await h.click("#rc-go");
  assert.equal(h.$(".rc-back"), null, "popup closed");
  assert.deepEqual(h.navigatedTo, ["http://localhost/login.html"]);
  h.close();
});

test("expired or used token error from the server is shown and the form stays usable", async () => {
  const h = await resetPage();
  h.api.on("POST", "/api/auth/reset-password", () => ({ status: 400, body: { error: "Invalid or expired reset link." } }));
  await h.type("#password", "new-password-123");
  await h.type("#confirm", "new-password-123");
  await h.submit("#reset-form");
  assert.equal(msg(h), "Invalid or expired reset link.");
  assert.equal(h.$("#reset-form").hidden, false);
  assert.equal(h.$("#reset-form button").disabled, false);
  assert.equal(h.$(".rc-back"), null, "no popup on failure");
  h.close();
});

test("server-side password rule errors are shown as-is", async () => {
  const h = await resetPage();
  h.api.on("POST", "/api/auth/reset-password", () => ({ status: 400, body: { error: "Use a matching password of 8–256 characters." } }));
  await h.type("#password", "short");
  await h.type("#confirm", "short");
  await h.submit("#reset-form");
  assert.equal(msg(h), "Use a matching password of 8–256 characters.");
  h.close();
});

// ── the whole journey against the fake backend ───────────────────────────────

test("end to end: recover with the code, reset, and the old code no longer works", async () => {
  const accounts = { "student@etsu.edu": { name: "Student", password: "old-password-1", code: CODE } };
  const f = await forgotPage({ accounts });
  await f.type("#email", "student@etsu.edu");
  await f.type("#code", CODE);
  await f.submit("#reset-form");
  const target = new URL(f.navigatedTo[0]);
  assert.equal(target.pathname, "/reset-password.html");
  f.close();

  // carry the same fake server over to the reset page
  const r = await loadPage({ page: "reset-password.html", search: target.search, api: f.api });
  await r.type("#password", "brand-new-pass");
  await r.type("#confirm", "brand-new-pass");
  await r.submit("#reset-form");
  assert.match(r.text("#message"), /Password changed/);
  assert.equal(r.text("#rc-val"), "NEWC-ODE2-3456-789A");
  assert.equal(f.api.accounts["student@etsu.edu"].password, "brand-new-pass");
  r.close();

  const again = await loadPage({ page: "forgot-password.html", api: f.api });
  await again.type("#email", "student@etsu.edu");
  await again.type("#code", CODE);
  await again.submit("#reset-form");
  assert.equal(again.text("#message"), "That email and recovery code don't match.", "old code is single-use");
  again.close();
});
