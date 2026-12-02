"use strict";
// Forgot / reset password pages (js/password.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadPage } = require("../lib/harness");

const TOKEN = "ab".repeat(32); // 64 hex chars
const msg = (h) => h.text("#message");
const msgOk = (h) => h.$("#message").classList.contains("ok");

test("forgot-password posts the trimmed email and shows the server's neutral message", async () => {
  const h = await loadPage({ page: "forgot-password.html", api: { user: null } });
  h.api.on("POST", "/api/auth/forgot-password", () => ({ body: { message: "If an account exists for this address, a reset link will be sent shortly." } }));
  await h.type("#email", "  student@etsu.edu ");
  await h.submit("#reset-form");
  const [call] = h.api.callsTo("POST", "/api/auth/forgot-password");
  assert.deepEqual(call.body, { email: "student@etsu.edu" });
  assert.match(msg(h), /If an account exists/);
  assert.equal(msgOk(h), true);
  assert.equal(h.$("#reset-form button").disabled, false);
  h.close();
});

test("forgot-password shows the server error (e.g. email not configured)", async () => {
  const h = await loadPage({ page: "forgot-password.html", api: { user: null } });
  h.api.on("POST", "/api/auth/forgot-password", () => ({ status: 503, body: { error: "Password-reset email is not configured." } }));
  await h.type("#email", "student@etsu.edu");
  await h.submit("#reset-form");
  assert.equal(msg(h), "Password-reset email is not configured.");
  assert.equal(msgOk(h), false);
  h.close();
});

test("reset page with a malformed token disables the form", async () => {
  const h = await loadPage({ page: "reset-password.html", search: "?token=not-hex", api: { user: null } });
  assert.match(msg(h), /invalid/i);
  assert.equal(h.$("#reset-form button").disabled, true);
  h.close();
});

test("reset page strips the token from the address bar", async () => {
  const h = await loadPage({ page: "reset-password.html", search: "?token=" + TOKEN, api: { user: null } });
  assert.equal(h.win.location.search, "");
  assert.equal(h.$("#reset-form button").disabled, false);
  h.close();
});

test("mismatched passwords are caught before any request", async () => {
  const h = await loadPage({ page: "reset-password.html", search: "?token=" + TOKEN, api: { user: null } });
  await h.type("#password", "new-password-1");
  await h.type("#confirm", "new-password-2");
  await h.submit("#reset-form");
  assert.equal(msg(h), "Passwords do not match.");
  assert.equal(h.api.callsTo("POST", "/api/auth/reset-password").length, 0);
  h.close();
});

test("successful reset sends token + both passwords and hides the form", async () => {
  const h = await loadPage({ page: "reset-password.html", search: "?token=" + TOKEN, api: { user: null } });
  h.api.on("POST", "/api/auth/reset-password", () => ({ body: { ok: true } }));
  await h.type("#password", "new-password-123");
  await h.type("#confirm", "new-password-123");
  await h.submit("#reset-form");
  const [call] = h.api.callsTo("POST", "/api/auth/reset-password");
  assert.deepEqual(call.body, { token: TOKEN, password: "new-password-123", confirm: "new-password-123" });
  assert.match(msg(h), /Password changed/);
  assert.equal(h.$("#reset-form").hidden, true);
  h.close();
});

test("expired link error from the server is shown and the form stays usable", async () => {
  const h = await loadPage({ page: "reset-password.html", search: "?token=" + TOKEN, api: { user: null } });
  h.api.on("POST", "/api/auth/reset-password", () => ({ status: 400, body: { error: "Invalid or expired reset link." } }));
  await h.type("#password", "new-password-123");
  await h.type("#confirm", "new-password-123");
  await h.submit("#reset-form");
  assert.equal(msg(h), "Invalid or expired reset link.");
  assert.equal(h.$("#reset-form").hidden, false);
  assert.equal(h.$("#reset-form button").disabled, false);
  h.close();
});
