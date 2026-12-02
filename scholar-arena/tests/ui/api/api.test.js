"use strict";
// End-to-end API tests against a REAL running server + MongoDB (black box, over HTTP).
// CI starts the app with an empty database, then runs:  npm run test:api
// Locally:  start MongoDB, run the app, then  SA_BASE_URL=http://localhost:5199 npm run test:api
//
// Tests run in order and share state (users, cookies, ids) on purpose — each one
// builds on the last, the way a student would use the app.
//
// RATE LIMIT BUDGET: /api/auth/{signup,login,recover,forgot-password,reset-password}
// share one per-IP limit (10 per 5 minutes in production). Walking the whole
// recovery-code flow needs more than 10 calls, so start the server with a higher
// limit and tell the tests what it is:
//     AUTH_RATE_LIMIT=30 dotnet run          (server)
//     SA_AUTH_RATE_LIMIT=30 npm run test:api (tests — 30 is also the default here)
// The last test uses up the rest of the budget and proves the next call is refused.
// Run it against a freshly started server.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BASE = (process.env.SA_BASE_URL || "http://127.0.0.1:5080").replace(/\/$/, "");
const RUN = Date.now().toString(36);
const PW = "correct-horse-battery";
const A = { name: "Alice CI", email: `Alice.CI+${RUN}@Example.com`, cookie: "" };
const B = { name: "Bob CI", email: `bob.ci+${RUN}@example.com`, cookie: "" };
const AUTH_LIMIT = Number(process.env.SA_AUTH_RATE_LIMIT || 30);
let authCalls = 0;
let expect429 = false;

async function call(method, p, { user, body, csrf = true, raw = false } = {}) {
  const headers = {};
  if (user && user.cookie) headers.cookie = user.cookie;
  if (csrf && method !== "GET") headers["x-sa-request"] = "1";
  if (body !== undefined) headers["content-type"] = "application/json";
  if (p.startsWith("/api/auth/") && /signup|login|recover|forgot-password|reset-password/.test(p)) authCalls++;
  const res = await fetch(BASE + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  if (res.status === 429 && !expect429)
    throw new Error(`Rate-limited after ${authCalls} auth calls. Start a fresh server with AUTH_RATE_LIMIT=${AUTH_LIMIT} (and SA_AUTH_RATE_LIMIT to match).`);
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch (_) { /* not JSON */ }
  return { status: res.status, body: raw ? text : json, text, setCookies: res.headers.getSetCookie ? res.headers.getSetCookie() : [] };
}
const get = (p, o) => call("GET", p, o);
const post = (p, body, o = {}) => call("POST", p, { ...o, body });
const put = (p, body, o = {}) => call("PUT", p, { ...o, body });
const del = (p, o) => call("DELETE", p, o);
function cookieFrom(r) {
  const c = r.setCookies.find((s) => s.startsWith("ScholarArena.Auth="));
  assert.ok(c, "auth cookie was set");
  return { header: c.split(";")[0], full: c };
}
const OBJECT_ID = /^[0-9a-f]{24}$/;

// ── server + auth ─────────────────────────────────────────────────────────────

test("health check reports a connected database", async () => {
  const r = await get("/api/health");
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.body, { db: "connected" });
});

test("static app shell and login page are served", async () => {
  const index = await get("/", { raw: true });
  assert.equal(index.status, 200);
  assert.match(index.text, /<title>Scholar Arena<\/title>/);
  const login = await get("/login.html", { raw: true });
  assert.equal(login.status, 200);
  assert.match(login.text, /auth-form/);
  const cat = await get("/assets/characters/catalog.json");
  assert.equal(cat.status, 200);
  assert.ok(Array.isArray(cat.body) && cat.body.length > 0);
});

test("every private API rejects anonymous callers with 401", async () => {
  for (const [m, p] of [["GET", "/api/auth/me"], ["GET", "/api/assignments"], ["GET", "/api/classes"], ["GET", "/api/events"],
    ["GET", "/api/game/profile"], ["GET", "/api/game/ledger"], ["GET", "/api/study/availability"], ["GET", "/api/dashboard?localNow=2030-01-07T08:00"],
    ["POST", "/api/assignments"], ["POST", "/api/game/unlock"], ["POST", "/api/academics/gen-quiz"], ["POST", "/api/academics/scholar"]]) {
    const r = await call(m, p, { body: m === "GET" ? undefined : {} });
    assert.equal(r.status, 401, `${m} ${p} → ${r.status}`);
    assert.equal(r.body.error, "Not signed in.");
  }
});

test("sign-up validates name and email on the server", async () => {
  let r = await post("/api/auth/signup", { name: "  ", email: "x@example.com", password: PW });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "Name is required.");
  r = await post("/api/auth/signup", { name: "X", email: "not-an-email", password: PW });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "Enter a valid email address.");
});

const CODE_RE = /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/;

test("sign-up creates the account, normalises the email, sets a secure cookie and returns the one-time recovery code", async () => {
  const r = await post("/api/auth/signup", { name: A.name, email: A.email, password: PW });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(Object.keys(r.body).sort(), ["recoveryCode", "user"]);
  assert.deepEqual(r.body.user, { name: A.name, email: A.email.toLowerCase() });
  assert.match(r.body.recoveryCode, CODE_RE, "the sign-up popup needs this code");
  assert.doesNotMatch(JSON.stringify(r.body.user), /hash|password/i, "no password material in the response");
  assert.doesNotMatch(r.text, /recoveryHash|passwordHash/i);
  const c = cookieFrom(r);
  assert.match(c.full, /httponly/i);
  assert.match(c.full, /samesite=strict/i);
  A.cookie = c.header;
  A.code = r.body.recoveryCode;

  const rb = await post("/api/auth/signup", { name: B.name, email: B.email, password: PW });
  assert.equal(rb.status, 200, rb.text);
  assert.match(rb.body.recoveryCode, CODE_RE);
  assert.notEqual(rb.body.recoveryCode, A.code, "every account gets its own code");
  B.cookie = cookieFrom(rb).header;
  B.code = rb.body.recoveryCode;
});

test("the same email in different case cannot sign up twice", async () => {
  const r = await post("/api/auth/signup", { name: "Dup", email: A.email.toUpperCase(), password: PW });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "An account with that email already exists.");
});

test("log-in gives one generic error for a wrong password and an unknown email", async () => {
  const wrong = await post("/api/auth/login", { email: A.email, password: PW + "x" });
  const unknown = await post("/api/auth/login", { email: `nobody+${RUN}@example.com`, password: PW });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.body.error, "Invalid email or password.");
  assert.equal(unknown.body.error, wrong.body.error, "must not reveal which emails exist");
  assert.equal(wrong.setCookies.length, 0);
});

test("log-in accepts a differently-cased, padded email and /me returns the account", async () => {
  const r = await post("/api/auth/login", { email: "  " + A.email.toUpperCase() + " ", password: PW, remember: true });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.recoveryCode, undefined, "the code is shown once, at sign-up — not on every log-in");
  A.cookie = cookieFrom(r).header;
  const me = await get("/api/auth/me", { user: A });
  assert.equal(me.status, 200);
  assert.deepEqual(me.body, { user: { email: A.email.toLowerCase(), name: A.name } });
});

// ── forgot password = one-time recovery code (Scholar Arena sends no reset emails) ──
//   forgot-password.html: email + code → POST /api/auth/recover → { resetToken }
//   reset-password.html:  token + new password → POST /api/auth/reset-password → { ok, recoveryCode }
// (Typing the code as the password on the login page also returns { resetToken }.)

const NEW_PW = "new-horse-battery-2";

test("recover: a wrong code, another student's code and an unknown email all get the same refusal", async () => {
  const mismatch = "That email and recovery code don't match.";
  const wrong = await post("/api/auth/recover", { email: A.email, code: "AAAA-BBBB-CCCC-DDDD" });
  const others = await post("/api/auth/recover", { email: A.email, code: B.code });
  const unknown = await post("/api/auth/recover", { email: `nobody+${RUN}@example.com`, code: A.code });
  for (const r of [wrong, others, unknown]) {
    assert.equal(r.status, 401, r.text);
    assert.deepEqual(r.body, { error: mismatch }, "no token and no hint about which part was wrong");
    assert.equal(r.setCookies.length, 0);
  }
  const blank = await post("/api/auth/recover", { email: A.email, code: "  " });
  assert.equal(blank.status, 400);
  assert.equal(blank.body.error, mismatch);
});

test("recover: the right code works in any case without dashes, returns a reset token and does NOT sign in", async () => {
  const r = await post("/api/auth/recover", { email: A.email.toUpperCase(), code: A.code.toLowerCase().replace(/-/g, " ") });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(Object.keys(r.body), ["resetToken"]);
  assert.match(r.body.resetToken, /^[0-9a-f]{64}$/);
  assert.equal(r.setCookies.length, 0, "a recovery code is not a login");
  A.token = r.body.resetToken;
});

test("reset-password: mismatched or too-short passwords are refused without using up the token", async () => {
  const r = await post("/api/auth/reset-password", { token: A.token, password: NEW_PW, confirm: NEW_PW + "x" });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "Use a matching password of 8–256 characters.");
});

test("reset-password: sets the new password, returns a NEW recovery code, and the token works only once", async () => {
  const r = await post("/api/auth/reset-password", { token: A.token, password: NEW_PW, confirm: NEW_PW });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.ok, true);
  assert.match(r.body.recoveryCode, CODE_RE, "reset page shows the replacement code in the popup");
  assert.notEqual(r.body.recoveryCode, A.code);
  A.oldCode = A.code;
  A.code = r.body.recoveryCode;

  const again = await post("/api/auth/reset-password", { token: A.token, password: "another-pass-3", confirm: "another-pass-3" });
  assert.equal(again.status, 400);
  assert.equal(again.body.error, "Invalid or expired reset link.");
});

test("after a reset: old sessions are signed out and the old password and old code stop working; the new password works", async () => {
  assert.equal((await get("/api/auth/me", { user: A })).status, 401, "cookie from before the reset is revoked");
  assert.equal((await get("/api/auth/me", { user: B })).status, 200, "other students are unaffected");

  const oldPw = await post("/api/auth/login", { email: A.email, password: PW });
  assert.equal(oldPw.status, 401);
  const oldCode = await post("/api/auth/recover", { email: A.email, code: A.oldCode });
  assert.equal(oldCode.status, 401, "recovery codes are single-use");

  const r = await post("/api/auth/login", { email: A.email, password: NEW_PW });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.body, { user: { name: A.name, email: A.email.toLowerCase() } });
  A.cookie = cookieFrom(r).header;
  assert.equal((await get("/api/auth/me", { user: A })).status, 200);
});

test("typing the recovery code as the password at log-in returns a reset token instead of a session", async () => {
  const r = await post("/api/auth/login", { email: A.email, password: A.code });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(Object.keys(r.body), ["resetToken"]);
  assert.match(r.body.resetToken, /^[0-9a-f]{64}$/);
  assert.equal(r.setCookies.length, 0);
});

test("the unused email-reset endpoint fails safely; malformed reset tokens are rejected", async () => {
  const f = await post("/api/auth/forgot-password", { email: A.email });
  if (f.status === 200) {
    // Email is configured on this server: the reply must not reveal whether the account exists.
    assert.equal(f.body.message, "If an account exists for this address, a reset link will be sent shortly.");
  } else {
    assert.equal(f.status, 503, f.text);
  }
  const r = await post("/api/auth/reset-password", { token: "abc", password: PW, confirm: PW });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "Invalid or expired reset link.");
});

test("state-changing requests without the X-SA-Request header are refused (CSRF guard)", async () => {
  const r = await post("/api/assignments", { title: "Sneaky" }, { user: A, csrf: false });
  assert.equal(r.status, 403);
  assert.equal(r.body.error, "Request verification failed.");
  const list = await get("/api/assignments", { user: A });
  assert.ok(!list.body.some((a) => a.title === "Sneaky"));
});

test("a forged cookie is not accepted", async () => {
  const r = await get("/api/auth/me", { user: { cookie: "ScholarArena.Auth=forged-value" } });
  assert.equal(r.status, 401);
});

// ── assignments + rewards ─────────────────────────────────────────────────────

const ids = {};

test("assignments: title is required", async () => {
  const r = await post("/api/assignments", { title: "   " }, { user: A });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "Title is required.");
});

test("assignments: create trims, drops blank subtasks and clamps minutes/importance", async () => {
  const r = await post("/api/assignments", {
    title: "  Essay  ", class: " History ", due: "2026-12-01", dueTime: "23:59",
    subtasks: [{ text: "outline" }, { text: "   " }], estimatedMinutes: 5, importance: 9,
  }, { user: A });
  assert.equal(r.status, 200, r.text);
  const a = r.body;
  assert.match(a.id, OBJECT_ID);
  assert.equal(a.title, "Essay");
  assert.equal(a.class, "History");
  assert.equal(a.status, "active");
  assert.equal(a.subtasks.length, 1);
  assert.ok(a.subtasks[0].id, "subtask got an id");
  assert.equal(a.estimatedMinutes, 15);
  assert.equal(a.importance, 3);
  ids.essay = a.id;
  const list = await get("/api/assignments", { user: A });
  assert.ok(list.body.some((x) => x.id === ids.essay));
});

test("assignments are private: another student can't list, edit, complete, copy or delete them", async () => {
  const list = await get("/api/assignments", { user: B });
  assert.equal(list.status, 200);
  assert.ok(!list.body.some((x) => x.id === ids.essay));
  assert.equal((await put(`/api/assignments/${ids.essay}`, { title: "Hijacked" }, { user: B })).status, 404);
  assert.equal((await post(`/api/assignments/${ids.essay}/complete`, undefined, { user: B })).status, 404);
  assert.equal((await post(`/api/assignments/${ids.essay}/duplicate`, undefined, { user: B })).status, 404);
  assert.equal((await del(`/api/assignments/${ids.essay}`, { user: B })).status, 404);
  const still = await get("/api/assignments", { user: A });
  assert.equal(still.body.find((x) => x.id === ids.essay).title, "Essay");
});

test("completing pays +50 XP / +25 coins exactly once, even after reopening", async () => {
  let r = await post(`/api/assignments/${ids.essay}/complete`, undefined, { user: A });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.assignment.status, "completed");
  assert.equal(r.body.reward.awarded, true);
  assert.equal(r.body.reward.xp, 50);
  assert.equal(r.body.reward.coins, 25);
  assert.deepEqual(r.body.profile, { coins: 25, xp: 50, level: 1, into: 50, need: 100 });

  r = await post(`/api/assignments/${ids.essay}/complete`, undefined, { user: A });
  assert.equal(r.body.reward.awarded, false);
  assert.equal(r.body.reward.reason, "duplicate");

  r = await post(`/api/assignments/${ids.essay}/reopen`, undefined, { user: A });
  assert.equal(r.body.status, "active");
  r = await post(`/api/assignments/${ids.essay}/complete`, undefined, { user: A });
  assert.equal(r.body.reward.awarded, false, "reopen → complete must not pay again");
  assert.equal(r.body.profile.coins, 25);
});

test("a duplicate is a new task: it pays, and crossing level 2 adds the +25 level bonus", async () => {
  const d = await post(`/api/assignments/${ids.essay}/duplicate`, undefined, { user: A });
  assert.equal(d.status, 200);
  assert.equal(d.body.title, "Essay (copy)");
  assert.notEqual(d.body.id, ids.essay);
  assert.equal(d.body.status, "active");
  assert.ok(d.body.subtasks.every((s) => s.done === false));
  ids.copy = d.body.id;
  const r = await post(`/api/assignments/${ids.copy}/complete`, undefined, { user: A });
  assert.equal(r.body.reward.awarded, true);
  assert.equal(r.body.reward.oldLevel, 1);
  assert.equal(r.body.reward.newLevel, 2);
  assert.equal(r.body.reward.levelBonus, 25);
  assert.deepEqual(r.body.profile, { coins: 75, xp: 100, level: 2, into: 0, need: 150 });
});

test("edit and delete work for the owner; deleting twice is a 404", async () => {
  const e = await put(`/api/assignments/${ids.copy}`, { title: "Essay v2", importance: 1, estimatedMinutes: 999 }, { user: A });
  assert.equal(e.status, 200, e.text);
  assert.equal(e.body.title, "Essay v2");
  assert.equal(e.body.importance, 1);
  assert.equal(e.body.estimatedMinutes, 600);
  assert.equal((await del(`/api/assignments/${ids.copy}`, { user: A })).status, 200);
  assert.equal((await del(`/api/assignments/${ids.copy}`, { user: A })).status, 404);
});

// ── economy ───────────────────────────────────────────────────────────────────

test("new students start with the free starter companion; profiles are per student", async () => {
  const b = await get("/api/game/profile", { user: B });
  assert.equal(b.status, 200);
  assert.equal(b.body.coins, 0);
  assert.equal(b.body.xp, 0);
  assert.equal(b.body.level, 1);
  assert.deepEqual(b.body.owned, ["bucky"]);
  assert.equal(b.body.equipped, "bucky");
  const a = await get("/api/game/profile", { user: A });
  assert.equal(a.body.coins, 75);
});

test("shop: server enforces price, ownership and unknown ids", async () => {
  let r = await post("/api/game/unlock", { characterId: "rigby" }, { user: A }); // costs 100, has 75
  assert.equal(r.body.ok, false);
  assert.equal(r.body.reason, "insufficient");
  assert.equal(r.body.need, 25);
  r = await post("/api/game/unlock", { characterId: "not-a-character" }, { user: A });
  assert.equal(r.status, 400);
  r = await post("/api/game/equip", { characterId: "rigby" }, { user: A });
  assert.equal(r.status, 409);
  assert.equal(r.body.reason, "not-owned");

  // earn 25 more coins with another assignment, then buy and equip
  const t = await post("/api/assignments", { title: "Worksheet" }, { user: A });
  await post(`/api/assignments/${t.body.id}/complete`, undefined, { user: A });
  r = await post("/api/game/unlock", { characterId: "rigby" }, { user: A });
  assert.deepEqual(r.body, { ok: true, reason: "ok", price: 100, coins: 0, need: 0 });
  r = await post("/api/game/unlock", { characterId: "rigby" }, { user: A });
  assert.equal(r.body.reason, "owned", "can't buy twice");
  r = await post("/api/game/equip", { characterId: "rigby" }, { user: A });
  assert.deepEqual(r.body, { ok: true, equipped: "rigby" });
  const p = await get("/api/game/profile", { user: A });
  assert.deepEqual(p.body.owned, ["bucky", "rigby"]);
  assert.equal(p.body.equipped, "rigby");
  assert.equal(p.body.coins, 0);
});

test("ledger records rewards, level bonuses and purchases, and filters by kind", async () => {
  const all = await get("/api/game/ledger", { user: A });
  assert.equal(all.status, 200);
  const kinds = all.body.map((x) => x.kind);
  assert.ok(kinds.includes("reward") && kinds.includes("level-bonus") && kinds.includes("purchase"));
  const sum = all.body.reduce((n, x) => n + x.coins, 0);
  assert.equal(sum, 0, "ledger coins add up to the profile balance");
  const purchases = await get("/api/game/ledger?kind=purchase", { user: A });
  assert.deepEqual(purchases.body.map((x) => [x.label, x.coins]), [["Unlocked Rigby", -100]]);
  const bLedger = await get("/api/game/ledger", { user: B });
  assert.deepEqual(bLedger.body, []);
});

test("study rewards: below-threshold claims pay nothing; a valid one pays once", async () => {
  let r = await post("/api/study/session", { refId: "s-" + RUN, seconds: 600 }, { user: B });
  assert.deepEqual(r.body.reward, { awarded: false, reason: "below-threshold" });
  r = await post("/api/study/session", { refId: "s-" + RUN, seconds: 1200 }, { user: B });
  assert.equal(r.body.reward.awarded, true);
  assert.equal(r.body.reward.xp, 20);
  r = await post("/api/study/session", { refId: "s-" + RUN, seconds: 1200 }, { user: B });
  assert.equal(r.body.reward.reason, "duplicate");
  r = await post("/api/study/quiz-done", { refId: "q-" + RUN, questionCount: 4 }, { user: B });
  assert.equal(r.body.reward.reason, "below-threshold");
  r = await post("/api/study/flashcards-done", { refId: "f-" + RUN, reviewed: 9 }, { user: B });
  assert.equal(r.body.reward.reason, "below-threshold");
});

test("weekly goal can't be claimed early", async () => {
  const w = await get("/api/study/weekly", { user: B });
  assert.equal(w.body.count, 1);
  assert.equal(w.body.goal, 5);
  assert.equal(w.body.claimed, false);
  const c = await post("/api/study/weekly", undefined, { user: B });
  assert.equal(c.body.reward.awarded, false);
  assert.equal(c.body.reward.reason, "not-met");
});

// ── classes + schedule import ─────────────────────────────────────────────────

test("classes: name required, default colour, grades saved, private to the owner", async () => {
  let r = await post("/api/classes", { name: " " }, { user: A });
  assert.equal(r.status, 400);
  r = await post("/api/classes", { name: "Night Lab", days: ["Mon"], start: "18:00", end: "19:00" }, { user: A });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.color, "#2F7DC4");
  ids.nightLab = r.body.id;
  const body = { ...r.body, grades: [{ name: "Midterm", score: 90, max: 100, weight: 2 }], notes: [{ title: "Week 1", body: "Safety" }] };
  r = await put(`/api/classes/${ids.nightLab}`, body, { user: A });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.grades[0].name, "Midterm");
  assert.equal(r.body.notes[0].title, "Week 1");
  assert.equal((await put(`/api/classes/${ids.nightLab}`, { name: "Hijacked" }, { user: B })).status, 404);
  assert.equal((await del(`/api/classes/${ids.nightLab}`, { user: B })).status, 404);
  const bList = await get("/api/classes", { user: B });
  assert.ok(!bList.body.some((c) => c.id === ids.nightLab));
});

test("schedule import: preview the sample CSV, import it, and re-importing creates no duplicates", async () => {
  const csv = fs.readFileSync(path.resolve(__dirname, "../../../docs/samples/sample-schedule.csv"), "utf8");
  let r = await post("/api/classes/import/preview", { fileName: "sample-schedule.csv", content: csv }, { user: B });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.rows.length, 4);
  assert.deepEqual(r.body.errors, []);
  assert.ok(r.body.rows.every((x) => !x.duplicate));
  const rows = r.body.rows;

  r = await post("/api/classes/import", { classes: rows }, { user: B });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.created.length, 4);
  assert.equal((await get("/api/classes", { user: B })).body.length, 4);

  r = await post("/api/classes/import/preview", { fileName: "sample-schedule.csv", content: csv }, { user: B });
  assert.ok(r.body.rows.every((x) => x.duplicate), "second preview flags every row as already added");
  r = await post("/api/classes/import", { classes: rows }, { user: B });
  assert.equal(r.body.created.length, 0);
  assert.equal(r.body.skipped.length, 4);
  assert.equal((await get("/api/classes", { user: B })).body.length, 4);
});

test("schedule import rejects unsupported files and empty imports", async () => {
  let r = await post("/api/classes/import/preview", { fileName: "schedule.pdf", content: "x" }, { user: B });
  assert.equal(r.status, 400);
  r = await post("/api/classes/import", { classes: [] }, { user: B });
  assert.equal(r.status, 400);
});

// ── calendar events, study planner, dashboard ─────────────────────────────────

test("events: title and date required; create and list", async () => {
  assert.equal((await post("/api/events", { title: "Club", date: "" }, { user: A })).status, 400);
  assert.equal((await post("/api/events", { title: " ", date: "2030-01-09" }, { user: A })).status, 400);
  const r = await post("/api/events", { title: "Club", type: "event", date: "2030-01-09", start: "18:00", end: "19:00", repeat: "weekly" }, { user: A });
  assert.equal(r.status, 200, r.text);
  ids.club = r.body.id;
  const list = await get("/api/events", { user: A });
  assert.ok(list.body.some((e) => e.id === ids.club && e.repeat === "weekly"));
  assert.ok(!(await get("/api/events", { user: B })).body.some((e) => e.id === ids.club));
});

test("availability: overlapping windows rejected; valid windows saved", async () => {
  let r = await put("/api/study/availability", { windows: [{ day: 0, start: "18:00", end: "20:00" }, { day: 0, start: "19:00", end: "21:00" }] }, { user: A });
  assert.equal(r.status, 400);
  const windows = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ day: d, start: "18:00", end: "21:00" }));
  r = await put("/api/study/availability", { windows }, { user: A });
  assert.equal(r.status, 200, r.text);
  r = await get("/api/study/availability", { user: A });
  assert.deepEqual(r.body.windows, windows);
});

test("recommendations fit availability and avoid classes and events", async () => {
  const f = await post("/api/assignments", { title: "Final project", class: "Night Lab", due: "2030-01-11", estimatedMinutes: 120 }, { user: A });
  ids.final = f.body.id;
  let r = await post("/api/study/recommendations", { startDate: "2030-01-07", days: 30, localNow: "2030-01-07T08:00" }, { user: A });
  assert.equal(r.status, 400);
  r = await post("/api/study/recommendations", { startDate: "2030-01-07", days: 7, localNow: "2030-01-07T08:00" }, { user: A });
  assert.equal(r.status, 200, r.text);
  const s = r.body.suggestions;
  assert.ok(s.length > 0, "got suggestions");
  for (const x of s) {
    assert.equal(x.assignmentId, ids.final);
    assert.ok(x.start >= "18:00" && x.end <= "21:00", `${x.date} ${x.start}-${x.end} inside availability`);
    if (x.date === "2030-01-07") assert.ok(x.start >= "19:10", "Monday Night Lab (18:00–19:00) + 10 min buffer is avoided");
    if (x.date === "2030-01-09") assert.ok(x.start >= "19:10" || x.end <= "17:50", "Wednesday club is avoided");
  }
});

test("planned sessions: conflicts rejected, save/move/delete, and only planner sessions are listed", async () => {
  let r = await post("/api/study/planned", { assignmentId: ids.final, date: "2030-01-07", start: "18:15", end: "19:00" }, { user: A });
  assert.equal(r.status, 409, "overlaps Monday Night Lab");
  r = await post("/api/study/planned", { assignmentId: ids.final, date: "2030-01-07", start: "19:30", end: "21:35" }, { user: A });
  assert.equal(r.status, 400, "longer than 120 minutes");
  r = await post("/api/study/planned", { assignmentId: ids.final, date: "2030-01-07", start: "19:30", end: "20:15" }, { user: B });
  assert.equal(r.status, 404, "can't plan against someone else's assignment");
  r = await post("/api/study/planned", { assignmentId: ids.final, date: "2030-01-07", start: "19:30", end: "20:15" }, { user: A });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.source, "planner");
  assert.equal(r.body.title, "Study: Final project");
  ids.session = r.body.id;
  r = await put(`/api/study/planned/${ids.session}`, { date: "2030-01-08", start: "19:00", end: "19:45" }, { user: A });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.date, "2030-01-08");
  const planned = await get("/api/study/planned", { user: A });
  assert.deepEqual(planned.body.map((e) => e.id), [ids.session]);
  assert.equal((await del(`/api/study/planned/${ids.club}`, { user: A })).status, 404, "manual events can't be deleted as planner sessions");
  assert.equal((await del(`/api/study/planned/${ids.session}`, { user: B })).status, 404);
  r = await del(`/api/study/planned/${ids.session}`, { user: A });
  assert.deepEqual(r.body, { ok: true });
});

test("dashboard validates its inputs and aggregates the student's week", async () => {
  assert.equal((await get("/api/dashboard", { user: A })).status, 400);
  assert.equal((await get("/api/dashboard?localNow=2030-01-07T08:00&days=99", { user: A })).status, 400);
  const r = await get("/api/dashboard?localNow=2030-01-07T08:00&days=7", { user: A });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.today, "2030-01-07");
  assert.ok(r.body.assignments.some((a) => a.id === ids.final));
  assert.ok(r.body.classes.some((c) => c.name === "Night Lab" && c.date === "2030-01-07"));
  assert.equal(typeof r.body.summary.assignmentsDueThisRange, "number");
});

test("AI endpoints validate input before calling the model", async () => {
  assert.equal((await post("/api/academics/gen-quiz", {}, { user: A })).status, 400);
  assert.equal((await post("/api/academics/gen-deck", { subject: " " }, { user: A })).status, 400);
  assert.equal((await post("/api/academics/scholar", { message: "" }, { user: A })).status, 400);
});

// ── logout + rate limit (keep last) ───────────────────────────────────────────

test("logout clears the auth cookie", async () => {
  const r = await post("/api/auth/logout", undefined, { user: B });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true });
  const c = r.setCookies.find((s) => s.startsWith("ScholarArena.Auth="));
  assert.ok(c, "cookie cleared");
  assert.match(c, /expires=Thu, 01 Jan 1970/i);
});

test.todo("logout should revoke the session server-side (backlog R03: an old cookie still works after logout until it expires)");

test("auth endpoints are rate-limited: the call after the per-IP budget is refused", async () => {
  assert.ok(authCalls <= AUTH_LIMIT, `used ${authCalls} auth calls but SA_AUTH_RATE_LIMIT is ${AUTH_LIMIT}`);
  while (authCalls < AUTH_LIMIT) {
    const ok = await post("/api/auth/login", { email: A.email, password: "not-the-password" });
    assert.equal(ok.status, 401, `refused too early, after ${authCalls} calls`);
  }
  expect429 = true;
  const r = await post("/api/auth/login", { email: A.email, password: NEW_PW });
  assert.equal(r.status, 429);
  const rec = await post("/api/auth/recover", { email: A.email, code: A.code });
  assert.equal(rec.status, 429, "recovery shares the same limit, so codes can't be brute-forced");
});
