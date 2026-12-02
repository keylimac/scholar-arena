"use strict";
// In-memory stand-in for the ASP.NET backend, used by the UI tests.
// It answers the same routes the browser code calls (see Program.cs) with the
// same JSON shapes, keeps simple state, and records every request so a test can
// assert exactly what the UI sent. Static files (catalog.json, etc.) are served
// from the real wwwroot folder.
const fs = require("node:fs");
const path = require("node:path");

const WWW = path.resolve(__dirname, "../../../wwwroot");

function xpToAdvance(level) { return 100 + 50 * (level - 1); }
function progress(totalXp) {
  let level = 1, consumed = 0;
  for (;;) {
    const need = xpToAdvance(level);
    if (totalXp - consumed >= need) { consumed += need; level++; }
    else return { level, into: totalXp - consumed, need };
  }
}

let idCounter = 0;
const newId = (p) => `${p}${++idCounter}`;

class FakeApi {
  constructor(seed = {}) {
    this.calls = [];
    this.overrides = [];
    this.user = seed.user === undefined ? { name: "Jamie Smith", email: "jamie@etsu.edu" } : seed.user;
    const p = Object.assign({ xp: 0, coins: 0, equipped: "bucky", owned: ["bucky"] }, seed.profile || {});
    this.profile = Object.assign(p, progress(p.xp));
    this.ledger = seed.ledger || [];
    this.assignments = (seed.assignments || []).map((a) => Object.assign(
      { id: newId("a"), title: "", class: "", due: null, dueTime: null, description: "", subtasks: [],
        reminder: "none", estimatedMinutes: 60, importance: 2, status: "active" }, a));
    this.classes = (seed.classes || []).map((c) => Object.assign(
      { id: newId("c"), name: "", code: "", color: "#2F7DC4", instructor: "", location: "", days: [],
        start: null, end: null, workload: 3, archived: false, notes: [], resources: [], grades: [] }, c));
    this.events = (seed.events || []).map((e) => Object.assign(
      { id: newId("e"), title: "", type: "event", class: "", date: "", start: null, end: null,
        repeat: "none", reminder: "none", source: "manual", notes: "" }, e));
    this.windows = seed.windows || [];
    this.weekly = seed.weekly || { count: 0, goal: 5, claimed: false, weekStart: "2026-11-23" };
    this.dashboard = seed.dashboard || null;
    this.suggestions = seed.suggestions || [];
    this.previewRows = seed.previewRows || null;
    this.syllabusPreview = seed.syllabusPreview || null;
    this.syllabusError = seed.syllabusError || null;
    this.rewarded = new Set();
    // Accounts for the auth routes: { email: { name, password, code } }. Codes are
    // stored the way the server compares them (see normCode).
    this.accounts = Object.assign({}, seed.accounts || {});
    this.resetTokens = new Map(); // token -> email
    this.nextCode = seed.nextCode || "NEWC-ODE2-3456-789A";
  }

  // Mirrors UserStore.NormalizeCode: case, dashes and spaces don't matter.
  static normCode(c) { return String(c || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase(); }

  // POST /api/auth/* — same shapes and messages as Program.cs.
  authRoute(req) {
    const { path: p, body = {} } = req;
    const email = String(body.email || "").trim().toLowerCase();
    if (p === "/api/auth/signup") {
      if (this.accounts[email]) return { status: 409, body: { error: "An account with that email already exists." } };
      const code = this.nextCode;
      this.accounts[email] = { name: body.name, password: body.password, code };
      this.user = { name: body.name, email };
      return { body: { user: this.user, recoveryCode: code } };
    }
    if (p === "/api/auth/login") {
      const acct = this.accounts[email];
      if (acct && acct.password === body.password) {
        this.user = { name: acct.name, email };
        return { body: { user: this.user } };
      }
      if (acct && acct.code && FakeApi.normCode(acct.code) === FakeApi.normCode(body.password)) {
        const token = "c0de".repeat(16); this.resetTokens.set(token, email);
        return { body: { resetToken: token } };
      }
      return { status: 401, body: { error: "Invalid email or password." } };
    }
    if (p === "/api/auth/recover") {
      const acct = this.accounts[email];
      if (!acct || !acct.code || FakeApi.normCode(acct.code) !== FakeApi.normCode(body.code))
        return { status: 401, body: { error: "That email and recovery code don't match." } };
      const token = "ab".repeat(32); this.resetTokens.set(token, email);
      return { body: { resetToken: token } };
    }
    if (p === "/api/auth/reset-password") {
      const who = this.resetTokens.get(body.token);
      if (!who) return { status: 400, body: { error: "Invalid or expired reset link." } };
      this.resetTokens.delete(body.token);
      const code = this.nextCode;
      Object.assign(this.accounts[who], { password: body.password, code });
      return { body: { ok: true, recoveryCode: code } };
    }
    return null;
  }

  // Replace one route's behaviour for a test: fn(req) => { status, body } | undefined (fall through).
  on(method, pattern, fn) { this.overrides.unshift({ method, pattern, fn }); return this; }

  // Requests whose path starts with `pathPrefix` (pass exact=true to match the whole path).
  callsTo(method, pathPrefix, exact = false) {
    return this.calls.filter((c) => c.method === method && (exact ? c.path === pathPrefix : c.path.startsWith(pathPrefix)));
  }

  // fetch() replacement installed into the jsdom window.
  fetch = async (input, opts = {}) => {
    const url = new URL(String(input), "http://localhost/");
    const method = (opts.method || "GET").toUpperCase();
    const headers = {};
    for (const [k, v] of Object.entries(opts.headers || {})) headers[k.toLowerCase()] = v;
    let body = opts.body;
    if (typeof body === "string" && body.length) { try { body = JSON.parse(body); } catch (_) { /* keep text */ } }
    const req = { method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers, body };
    this.calls.push(req);

    for (const o of this.overrides) {
      if (o.method !== method) continue;
      const m = typeof o.pattern === "string" ? (url.pathname === o.pattern ? [] : null) : url.pathname.match(o.pattern);
      if (!m) continue;
      const out = await o.fn(req, m);
      if (out) return respond(out.status ?? 200, out.body);
    }
    if (!url.pathname.startsWith("/api/")) return this.static(url.pathname);
    const out = this.route(req);
    return respond(out.status ?? 200, out.body);
  };

  static(p) {
    const file = path.join(WWW, decodeURIComponent(p));
    if (!file.startsWith(WWW) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return respond(404, "Not found");
    return respond(200, fs.readFileSync(file, "utf8"), true);
  }

  needsAuth(req) {
    if (!this.user) return { status: 401, body: { error: "Not signed in." } };
    if (req.method !== "GET" && req.headers["x-sa-request"] !== "1") return { status: 403, body: { error: "Request verification failed." } };
    return null;
  }

  route(req) {
    const { method, path: p, body } = req;
    if (p === "/api/auth/me") return this.user ? { body: { user: this.user } } : { status: 401, body: { error: "Not signed in." } };
    if (p === "/api/auth/logout" && method === "POST") { this.user = null; return { body: { ok: true } }; }
    if (method === "POST" && p.startsWith("/api/auth/")) { const out = this.authRoute(req); if (out) return out; }
    const denied = this.needsAuth(req); if (denied) return denied;

    // game
    if (p === "/api/game/profile") return { body: Object.assign({ email: this.user.email }, this.profile) };
    if (p === "/api/game/ledger") return { body: this.ledger };
    if (p === "/api/game/equip") {
      if (!this.profile.owned.includes(body.characterId)) return { status: 409, body: { ok: false, reason: "not-owned" } };
      this.profile.equipped = body.characterId; return { body: { ok: true, equipped: body.characterId } };
    }
    if (p === "/api/game/unlock") {
      const cat = JSON.parse(fs.readFileSync(path.join(WWW, "assets/characters/catalog.json"), "utf8"));
      const c = cat.find((x) => x.id === body.characterId);
      if (!c) return { status: 400, body: { error: "Unknown character." } };
      if (this.profile.owned.includes(c.id)) return { body: { ok: false, reason: "owned", price: c.price, coins: this.profile.coins, need: 0 } };
      if (this.profile.coins < c.price) return { body: { ok: false, reason: "insufficient", price: c.price, coins: this.profile.coins, need: c.price - this.profile.coins } };
      this.profile.coins -= c.price; this.profile.owned.push(c.id);
      return { body: { ok: true, reason: "ok", price: c.price, coins: this.profile.coins, need: 0 } };
    }

    // assignments
    if (p === "/api/assignments" && method === "GET") return { body: this.assignments };
    if (p === "/api/assignments" && method === "POST") {
      if (!body.title || !String(body.title).trim()) return { status: 400, body: { error: "Title is required." } };
      const a = Object.assign({ id: newId("a"), status: "active" }, body,
        { subtasks: (body.subtasks || []).map((s) => Object.assign({}, s, { id: s.id || newId("s") })) });
      this.assignments.push(a); return { body: a };
    }
    let m = p.match(/^\/api\/assignments\/([^/]+)(?:\/(complete|reopen|duplicate))?$/);
    if (m) {
      const a = this.assignments.find((x) => x.id === m[1]);
      if (!a) return { status: 404, body: { error: "Not found." } };
      if (m[2] === "complete") {
        a.status = "completed";
        const first = !this.rewarded.has(a.id); this.rewarded.add(a.id);
        const oldLevel = this.profile.level;
        if (first) { this.profile.xp += 50; this.profile.coins += 25; Object.assign(this.profile, progress(this.profile.xp)); }
        const reward = first
          ? { awarded: true, reason: "ok", xp: 50, coins: 25, levelBonus: 0, oldLevel, newLevel: this.profile.level }
          : { awarded: false, reason: "duplicate", xp: 0, coins: 0, levelBonus: 0, oldLevel, newLevel: oldLevel };
        return { body: { assignment: a, reward, profile: { coins: this.profile.coins, xp: this.profile.xp, level: this.profile.level, into: this.profile.into, need: this.profile.need } } };
      }
      if (m[2] === "reopen") { a.status = "active"; return { body: a }; }
      if (m[2] === "duplicate") {
        const c = Object.assign({}, a, { id: newId("a"), title: a.title + " (copy)", status: "active" });
        this.assignments.push(c); return { body: c };
      }
      if (method === "PUT") { Object.assign(a, body); return { body: a }; }
      if (method === "DELETE") { this.assignments = this.assignments.filter((x) => x !== a); return { body: { ok: true } }; }
    }

    // classes
    if (p === "/api/classes" && method === "GET") return { body: this.classes };
    if (p === "/api/classes" && method === "POST") {
      if (!body.name || !String(body.name).trim()) return { status: 400, body: { error: "Class name is required." } };
      const c = Object.assign({ id: newId("c") }, body); this.classes.push(c); return { body: c };
    }
    if (p === "/api/classes/import/preview") {
      return { body: { rows: this.previewRows || [], errors: [] } };
    }
    if (p === "/api/syllabus/preview") {
      if (this.syllabusError) return { status: 400, body: { error: this.syllabusError } };
      return { body: this.syllabusPreview || { items: [], errors: [] } };
    }
    if (p === "/api/syllabus/import") {
      const made = [], events = [];
      for (const i of body.items) {
        if (i.kind === "exam" || i.kind === "quiz") { const e = { id: newId("e"), type: "exam", title: i.title, date: i.date, start: i.time || null, class: body.className }; this.events.push(e); events.push(e); }
        else { const a = { id: newId("a"), title: i.title, class: body.className, due: i.date, dueTime: i.time || null, status: "active" }; this.assignments.push(a); made.push(a); }
      }
      let classCreated = null;
      if (body.newClass) { classCreated = Object.assign({ id: newId("c"), archived: false, notes: [], resources: [], grades: [] }, body.newClass); this.classes.push(classCreated); }
      return { body: { assignments: made, events, classCreated, skipped: [] } };
    }
    if (p === "/api/classes/import") {
      const created = body.classes.map((c) => Object.assign({ id: newId("c"), archived: false, notes: [], resources: [], grades: [] }, c));
      this.classes.push(...created); return { body: { created, skipped: [] } };
    }
    m = p.match(/^\/api\/classes\/([^/]+)$/);
    if (m) {
      const c = this.classes.find((x) => x.id === m[1]);
      if (!c) return { status: 404, body: { error: "Not found." } };
      if (method === "PUT") {
        const fill = (list) => (list || []).map((x) => Object.assign({}, x, { id: x.id || newId("n") }));
        Object.assign(c, body, { notes: fill(body.notes), resources: fill(body.resources), grades: fill(body.grades) });
        return { body: JSON.parse(JSON.stringify(c)) };
      }
      if (method === "DELETE") { this.classes = this.classes.filter((x) => x !== c); return { body: { ok: true } }; }
    }

    // events
    if (p === "/api/events" && method === "GET") return { body: this.events };
    if (p === "/api/events" && method === "POST") {
      if (!body.title || !body.date) return { status: 400, body: { error: "Title and date are required." } };
      const e = Object.assign({ id: newId("e"), source: "manual" }, body); this.events.push(e); return { body: e };
    }
    m = p.match(/^\/api\/events\/([^/]+)$/);
    if (m) {
      const e = this.events.find((x) => x.id === m[1]);
      if (!e) return { status: 404, body: { error: "Not found." } };
      if (method === "PUT") { Object.assign(e, body); return { body: e }; }
      if (method === "DELETE") { this.events = this.events.filter((x) => x !== e); return { body: { ok: true } }; }
    }

    // dashboard + study
    if (p === "/api/dashboard") {
      return { body: this.dashboard || { today: req.query.localNow.slice(0, 10), days: 7, classes: [], assignments: [], studySessions: [], timeline: [],
        summary: { classesToday: 0, assignmentsDueToday: 0, assignmentsDueThisRange: 0, overdueAssignments: 0, studySessionsPlanned: 0, studyMinutesPlanned: 0 } } };
    }
    if (p === "/api/study/weekly" && method === "GET") return { body: this.weekly };
    if (p === "/api/study/weekly" && method === "POST") {
      if (this.weekly.count < this.weekly.goal) return { body: { reward: { awarded: false, reason: "not-met" } } };
      this.weekly.claimed = true; this.profile.xp += 100; this.profile.coins += 50; Object.assign(this.profile, progress(this.profile.xp));
      return { body: { reward: { awarded: true, xp: 100, coins: 50, oldLevel: 1, newLevel: this.profile.level }, profile: this.profile } };
    }
    if (p === "/api/study/availability" && method === "GET") return { body: { windows: this.windows } };
    if (p === "/api/study/availability" && method === "PUT") { this.windows = body.windows; return { body: { windows: this.windows } }; }
    if (p === "/api/study/recommendations") return { body: { suggestions: this.suggestions } };
    if (p === "/api/study/planned" && method === "GET") return { body: this.events.filter((e) => e.source === "planner") };
    if (p === "/api/study/planned" && method === "POST") {
      const a = this.assignments.find((x) => x.id === body.assignmentId);
      const e = { id: newId("e"), title: "Study: " + (a ? a.title : "?"), type: "study", class: a ? a.class : "", date: body.date,
        start: body.start, end: body.end, repeat: "none", reminder: "none", source: "planner", assignmentId: body.assignmentId, notes: "" };
      this.events.push(e); return { body: e };
    }
    m = p.match(/^\/api\/study\/planned\/([^/]+)$/);
    if (m) {
      const e = this.events.find((x) => x.id === decodeURIComponent(m[1]) && x.source === "planner");
      if (!e) return { status: 404, body: { error: "Not found." } };
      if (method === "PUT") { Object.assign(e, { date: body.date, start: body.start, end: body.end }); return { body: e }; }
      if (method === "DELETE") { this.events = this.events.filter((x) => x !== e); return { body: { ok: true } }; }
    }
    if (p.startsWith("/api/study/")) return { body: { reward: { awarded: false, reason: "below-threshold" } } };
    return { status: 404, body: { error: "No fake route for " + method + " " + p } };
  }
}

function respond(status, body, raw = false) {
  const text = raw ? body : (body === undefined ? "" : JSON.stringify(body));
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => JSON.parse(text),
    text: async () => text,
  };
}

module.exports = { FakeApi, progress, xpToAdvance };
