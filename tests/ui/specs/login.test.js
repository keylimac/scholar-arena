"use strict";
// Login / sign-up page (wwwroot/login.html + js/login.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadPage } = require("../lib/harness");

const signedOut = { user: null };
async function open(api = signedOut) { return loadPage({ page: "login.html", api }); }
const visible = (h, id) => !h.$("#" + id).classList.contains("hide");
const invalid = (h, id) => h.$("#" + id).classList.contains("invalid");

test("starts in log-in mode with sign-up-only fields hidden", async () => {
  const h = await open();
  assert.equal(h.text("#auth-title"), "Welcome back");
  assert.equal(visible(h, "fld-name"), false);
  assert.equal(visible(h, "fld-confirm"), false);
  assert.equal(visible(h, "row-login-opts"), true);
  assert.equal(h.$("#f-pass").getAttribute("autocomplete"), "current-password");
  h.close();
});

test("switching to sign-up shows name + confirm and flips labels; switching back restores", async () => {
  const h = await open();
  await h.click('.tabs [data-tab="signup"]');
  assert.equal(h.text("#auth-title"), "Create your account");
  assert.equal(visible(h, "fld-name"), true);
  assert.equal(visible(h, "fld-confirm"), true);
  assert.equal(visible(h, "row-login-opts"), false);
  assert.equal(h.$("#f-pass").getAttribute("autocomplete"), "new-password");
  assert.match(h.text("#auth-submit"), /Create account/);
  // the rebuilt "Already have an account?" link must still work
  await h.click('#switch [data-tab="login"]');
  assert.equal(h.text("#auth-title"), "Welcome back");
  assert.match(h.text("#auth-submit"), /Log in/);
  h.close();
});

test("bad email and short password are flagged client-side and nothing is sent", async () => {
  const h = await open();
  await h.type("#f-email", "not-an-email");
  await h.type("#f-pass", "short");
  await h.submit("#auth-form");
  assert.equal(invalid(h, "fld-email"), true);
  assert.equal(invalid(h, "fld-pass"), true);
  assert.ok(h.$("#form-err").classList.contains("show"));
  assert.equal(h.text("#form-err-text"), "Please fix the highlighted fields.");
  assert.equal(h.api.callsTo("POST", "/api/auth/").length, 0);
  h.close();
});

test("password length boundary: 7 characters rejected, 8 accepted", async () => {
  const h = await open();
  h.api.on("POST", "/api/auth/login", () => ({ body: { user: { name: "J", email: "a@b.co" } } }));
  await h.type("#f-email", "a@b.co");
  await h.type("#f-pass", "1234567");
  await h.submit("#auth-form");
  assert.equal(invalid(h, "fld-pass"), true);
  assert.equal(h.api.callsTo("POST", "/api/auth/").length, 0);
  await h.type("#f-pass", "12345678");
  await h.submit("#auth-form");
  assert.equal(invalid(h, "fld-pass"), false);
  assert.equal(h.api.callsTo("POST", "/api/auth/login").length, 1);
  h.close();
});

test("password longer than 256 characters is rejected", async () => {
  const h = await open();
  await h.type("#f-email", "a@b.co");
  await h.type("#f-pass", "x".repeat(257));
  await h.submit("#auth-form");
  assert.equal(invalid(h, "fld-pass"), true);
  assert.equal(h.api.callsTo("POST", "/api/auth/").length, 0);
  h.close();
});

test("sign-up requires a name and a matching confirmation", async () => {
  const h = await open();
  await h.click('.tabs [data-tab="signup"]');
  await h.type("#f-email", "new@etsu.edu");
  await h.type("#f-pass", "password123");
  await h.type("#f-confirm", "password124");
  await h.submit("#auth-form");
  assert.equal(invalid(h, "fld-name"), true);
  assert.equal(invalid(h, "fld-confirm"), true);
  assert.equal(invalid(h, "fld-email"), false);
  assert.equal(h.api.callsTo("POST", "/api/auth/").length, 0);
  h.close();
});

test("valid log-in posts trimmed JSON with the remember flag and goes to the app", async () => {
  const h = await open();
  h.api.on("POST", "/api/auth/login", () => ({ body: { user: { name: "Jamie", email: "jamie@etsu.edu" } } }));
  await h.type("#f-email", "  jamie@etsu.edu  ");
  await h.type("#f-pass", "correct-horse");
  h.$("#f-remember").checked = false;
  await h.submit("#auth-form");
  const [call] = h.api.callsTo("POST", "/api/auth/login");
  assert.ok(call, "login request sent");
  assert.equal(call.headers["content-type"], "application/json");
  assert.deepEqual(call.body, { name: "", email: "jamie@etsu.edu", password: "correct-horse", remember: false });
  assert.equal(h.navigations.length, 1, "navigated to the dashboard");
  h.close();
});

test("valid sign-up posts to /api/auth/signup with remember=true (server sent no code → straight to the app)", async () => {
  const h = await open();
  h.api.on("POST", "/api/auth/signup", () => ({ body: { user: { name: "New", email: "new@etsu.edu" } } }));
  await h.click('.tabs [data-tab="signup"]');
  await h.type("#f-name", "New Student");
  await h.type("#f-email", "new@etsu.edu");
  await h.type("#f-pass", "password123");
  await h.type("#f-confirm", "password123");
  await h.submit("#auth-form");
  const [call] = h.api.callsTo("POST", "/api/auth/signup");
  assert.deepEqual(call.body, { name: "New Student", email: "new@etsu.edu", password: "password123", remember: true });
  assert.equal(h.navigations.length, 1);
  h.close();
});

test("401 shows the server message, flags email + password, and re-enables the button", async () => {
  const h = await open();
  h.api.on("POST", "/api/auth/login", () => ({ status: 401, body: { error: "Invalid email or password." } }));
  await h.type("#f-email", "jamie@etsu.edu");
  await h.type("#f-pass", "wrong-password");
  await h.submit("#auth-form");
  assert.equal(h.text("#form-err-text"), "Invalid email or password.");
  assert.equal(invalid(h, "fld-email"), true);
  assert.equal(invalid(h, "fld-pass"), true);
  assert.equal(h.$("#auth-submit").disabled, false);
  assert.equal(h.navigations.length, 0);
  h.close();
});

test("409 on sign-up flags the email field", async () => {
  const h = await open();
  h.api.on("POST", "/api/auth/signup", () => ({ status: 409, body: { error: "An account with that email already exists." } }));
  await h.click('.tabs [data-tab="signup"]');
  await h.type("#f-name", "Dup");
  await h.type("#f-email", "dup@etsu.edu");
  await h.type("#f-pass", "password123");
  await h.type("#f-confirm", "password123");
  await h.submit("#auth-form");
  assert.equal(h.text("#form-err-text"), "An account with that email already exists.");
  assert.equal(invalid(h, "fld-email"), true);
  assert.equal(invalid(h, "fld-pass"), false);
  h.close();
});

test("network failure shows a can't-reach-server message", async () => {
  const h = await open();
  h.api.on("POST", "/api/auth/login", () => { throw new Error("offline"); });
  await h.type("#f-email", "jamie@etsu.edu");
  await h.type("#f-pass", "password123");
  await h.submit("#auth-form");
  assert.match(h.text("#form-err-text"), /Can't reach the server/);
  assert.equal(h.$("#auth-submit").disabled, false);
  h.close();
});

test("an already signed-in visitor is sent straight to the app", async () => {
  const h = await loadPage({ page: "login.html" }); // default FakeApi has a signed-in user
  assert.equal(h.navigations.length, 1);
  h.close();
});

test("the eye button toggles password visibility", async () => {
  const h = await open();
  assert.equal(h.$("#f-pass").type, "password");
  await h.click("#peek");
  assert.equal(h.$("#f-pass").type, "text");
  assert.equal(h.$("#peek").getAttribute("aria-label"), "Hide password");
  await h.click("#peek");
  assert.equal(h.$("#f-pass").type, "password");
  h.close();
});

// ── one-time recovery code (this replaces emailed reset links) ────────────────

const CODE = "K7QM-2XTP-W9NA-4RDE";
async function signUp(h, email = "new@etsu.edu") {
  await h.click('.tabs [data-tab="signup"]');
  await h.type("#f-name", "New Student");
  await h.type("#f-email", email);
  await h.type("#f-pass", "password123");
  await h.type("#f-confirm", "password123");
  await h.submit("#auth-form");
}
async function tickSaved(h) {
  h.$("#rc-ack").checked = true;
  h.$("#rc-ack").dispatchEvent(new h.win.Event("change"));
  await h.settle();
}

test("login page loads the recovery-code popup script before login.js", async () => {
  const h = await open();
  const srcs = h.scripts.map((s) => s.replace(/\?.*$/, ""));
  assert.ok(srcs.indexOf("/js/recovery-modal.js") >= 0, "recovery-modal.js is included");
  assert.ok(srcs.indexOf("/js/recovery-modal.js") < srcs.indexOf("/js/login.js"), "and loads first");
  assert.equal(typeof h.win.showRecoveryCode, "function");
  h.close();
});

test("sign-up shows the one-time recovery code from the server and waits before entering the app", async () => {
  const h = await open({ user: null, nextCode: CODE });
  await signUp(h);
  assert.equal(h.api.callsTo("POST", "/api/auth/signup").length, 1);
  assert.ok(h.$(".rc-back"), "popup is open");
  assert.equal(h.$(".rc-back").getAttribute("role"), "dialog");
  assert.equal(h.text("#rc-title"), "Save your recovery code");
  assert.equal(h.text("#rc-val"), CODE);
  assert.equal(h.navigations.length, 0, "must NOT go to the dashboard while the code is showing");
  h.close();
});

test("recovery popup: Continue is locked until 'I have saved this code' is ticked, then opens the app", async () => {
  const h = await open({ user: null, nextCode: CODE });
  await signUp(h);
  assert.equal(h.$("#rc-go").disabled, true);
  await h.click("#rc-go"); // clicking a disabled button does nothing
  assert.equal(h.navigations.length, 0);
  await tickSaved(h);
  assert.equal(h.$("#rc-go").disabled, false);
  h.$("#rc-ack").checked = false;
  h.$("#rc-ack").dispatchEvent(new h.win.Event("change"));
  assert.equal(h.$("#rc-go").disabled, true, "unticking locks it again");
  await tickSaved(h);
  await h.click("#rc-go");
  assert.equal(h.$(".rc-back"), null, "popup removed");
  assert.deepEqual(h.navigatedTo, ["http://localhost/"]);
  h.close();
});

test("recovery popup: Copy puts the code on the clipboard and says so", async () => {
  const h = await open({ user: null, nextCode: CODE });
  const copied = [];
  Object.defineProperty(h.win, "isSecureContext", { value: true, configurable: true });
  Object.defineProperty(h.win.navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  await signUp(h);
  await h.click("#rc-copy");
  assert.deepEqual(copied, [CODE]);
  assert.equal(h.text("#rc-copy"), "Copied!");
  h.close();
});

test("the code is shown as text, never as HTML", async () => {
  const h = await open({ user: null });
  h.api.on("POST", "/api/auth/signup", () => ({ body: { user: { name: "X", email: "x@etsu.edu" }, recoveryCode: "<img src=x onerror=alert(1)>" } }));
  await signUp(h);
  assert.equal(h.$("#rc-val img"), null);
  assert.equal(h.$("#rc-val").textContent, "<img src=x onerror=alert(1)>");
  h.close();
});

test("an older account that gets its first code at log-in sees the popup too", async () => {
  const h = await open();
  h.api.on("POST", "/api/auth/login", () => ({ body: { user: { name: "Old", email: "old@etsu.edu" }, recoveryCode: CODE } }));
  await h.type("#f-email", "old@etsu.edu");
  await h.type("#f-pass", "password123");
  await h.submit("#auth-form");
  assert.equal(h.text("#rc-val"), CODE);
  assert.equal(h.navigations.length, 0);
  h.close();
});

test("a normal log-in (no code in the reply) shows no popup", async () => {
  const h = await open({ user: null, accounts: { "jamie@etsu.edu": { name: "Jamie", password: "password123", code: CODE } } });
  await h.type("#f-email", "jamie@etsu.edu");
  await h.type("#f-pass", "password123");
  await h.submit("#auth-form");
  assert.equal(h.$(".rc-back"), null);
  assert.deepEqual(h.navigatedTo, ["http://localhost/"]);
  h.close();
});

test("typing the recovery code as the password goes to the reset page instead of logging in", async () => {
  const h = await open({ user: null, accounts: { "jamie@etsu.edu": { name: "Jamie", password: "password123", code: CODE } } });
  await h.type("#f-email", "jamie@etsu.edu");
  await h.type("#f-pass", CODE);
  await h.submit("#auth-form");
  const [call] = h.api.callsTo("POST", "/api/auth/login");
  assert.equal(call.body.password, CODE, "the code is sent in the password field");
  assert.equal(h.navigatedTo.length, 1);
  const to = new URL(h.navigatedTo[0]);
  assert.equal(to.pathname, "/reset-password.html");
  assert.match(to.searchParams.get("token"), /^[0-9a-f]{64}$/);
  assert.equal(h.$(".rc-back"), null);
  h.close();
});

test("'Forgot password?' opens the recovery-code page", async () => {
  const h = await open();
  await h.click("#forgot");
  assert.deepEqual(h.navigatedTo, ["http://localhost/forgot-password.html"]);
  h.close();
});
