"use strict";
// App shell (index.html + js/app.js): auth gate, top bar economy, router,
// dashboard, popovers, the SA.api helper, and page wiring.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadPage, WWW } = require("../lib/harness");

test("signed-out visitor is redirected to the login page", async () => {
  const h = await loadPage({ api: { user: null } });
  assert.equal(h.navigations.length, 1);
  assert.equal(h.api.callsTo("GET", "/api/game/profile").length, 0, "no data requested before auth");
  h.close();
});

test("top bar shows coins, level and XP progress from the server profile", async () => {
  // 260 XP: L1→2 costs 100, L2→3 costs 150 → Level 3 with 10/200 into it (5%).
  const h = await loadPage({ api: { profile: { xp: 260, coins: 1234 } } });
  assert.equal(h.text("#coin-bal"), "1,234");
  assert.equal(h.text("#lvl-num"), "Level 3");
  assert.equal(h.$("#xp-fill").style.width, "5%");
  assert.equal(h.text("#avatar"), "JS");
  assert.equal(h.text("#dash-name"), "Jamie");
  h.close();
});

test("dashboard stat cards count owned companions against the full catalog", async () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(WWW, "assets/characters/catalog.json"), "utf8"));
  const h = await loadPage({ api: { profile: { owned: ["bucky", "rigby", "mason"] } } });
  assert.match(h.text("#dash-stats"), new RegExp("3 / " + catalog.length + "\\s*Companions"));
  assert.match(h.text("#companion"), /Bucky/);
  h.close();
});

test("level badge image follows the tier bands and caps at 50", async () => {
  const h = await loadPage();
  const SA = h.win.SA;
  assert.equal(SA.levelBadge(1), "/img/levels/level-01-bronze.png");
  assert.equal(SA.levelBadge(10), "/img/levels/level-10-bronze.png");
  assert.equal(SA.levelBadge(11), "/img/levels/level-11-silver.png");
  assert.equal(SA.levelBadge(30), "/img/levels/level-30-gold.png");
  assert.equal(SA.levelBadge(40), "/img/levels/level-40-royal.png");
  assert.equal(SA.levelBadge(77), "/img/levels/level-50-legendary.png");
  assert.equal(SA.levelBadge(0), "/img/levels/level-01-bronze.png");
  for (const lv of [1, 9, 10, 11, 25, 39, 41, 50]) {
    assert.ok(fs.existsSync(path.join(WWW, SA.levelBadge(lv))), "badge file exists for level " + lv);
  }
  h.close();
});

test("dashboard 'Coming up' sends local time and renders the server's summary", async () => {
  const dashboard = {
    today: "2026-11-25", days: 7,
    classes: [{ id: "c1", name: "Calculus", code: "MATH 1910", color: "#7B5BC6", date: "2026-11-25", start: "10:00", end: "11:15", location: "Math 3", inProgress: true }],
    assignments: [{ id: "a1", title: "Lab report", class: "Biology", due: "2026-11-24", overdue: true, daysUntilDue: -1, color: "#2FA36B", subtasksDone: 1, subtasksTotal: 3 }],
    studySessions: [{ id: "e1", title: "Study: Essay", class: "History", date: "2026-11-26", start: "18:00", minutes: 45 }],
    timeline: [],
    summary: { classesToday: 1, assignmentsDueToday: 0, assignmentsDueThisRange: 2, overdueAssignments: 1, studySessionsPlanned: 1, studyMinutesPlanned: 45 },
  };
  const h = await loadPage({ api: { dashboard } });
  const [call] = h.api.callsTo("GET", "/api/dashboard");
  assert.equal(call.query.localNow, "2026-11-25T10:30");
  assert.equal(call.query.days, "7");
  const box = h.text("#dash-upcoming");
  assert.match(box, /1 class left today/);
  assert.match(box, /2 assignments due this week/);
  assert.match(box, /1 overdue/);
  assert.match(box, /1 study session \(0\.8 h\)/);
  assert.match(box, /Calculus.*Now/);
  assert.match(box, /Lab report.*1\/3 steps.*Overdue · Yesterday/);
  assert.match(box, /Study: Essay.*45 min.*Tomorrow 6:00 PM/);
  h.close();
});

test("dashboard shows a storage-offline message on 503", async () => {
  const h = await loadPage();
  h.api.on("GET", "/api/dashboard", () => ({ status: 503, body: { error: "Storage unavailable." } }));
  await h.goto("dashboard");
  assert.match(h.text("#dash-upcoming"), /Storage offline/);
  h.close();
});

test("router: nav clicks switch the visible tab, title and URL hash; unknown hashes fall back to the dashboard", async () => {
  const h = await loadPage();
  await h.click('#nav [data-tab="calendar"]');
  assert.equal(h.text("#page-title"), "Calendar");
  assert.equal(h.win.location.hash, "#calendar");
  assert.ok(h.$('.tab[data-tab="calendar"]').classList.contains("on"));
  assert.ok(!h.$('.tab[data-tab="dashboard"]').classList.contains("on"));
  assert.ok(h.$('#nav [data-tab="calendar"]').classList.contains("active"));
  await h.goto("does-not-exist");
  assert.equal(h.text("#page-title"), "Dashboard");
  h.close();
});

test("opening the app on a deep link lands on that tab", async () => {
  const h = await loadPage({ hash: "assignments" });
  assert.equal(h.text("#page-title"), "Assignments");
  assert.ok(h.api.callsTo("GET", "/api/assignments").length >= 1);
  h.close();
});

test("index.html wiring: every nav tab has a section, and every script it loads exists", async () => {
  const h = await loadPage();
  for (const b of h.$$("#nav [data-tab]")) {
    const tab = b.getAttribute("data-tab");
    assert.ok(h.$(`.tab[data-tab="${tab}"]`), "section for " + tab);
  }
  assert.equal(h.scripts[0], "/js/app.js", "app.js must load first");
  for (const src of h.scripts) assert.ok(fs.existsSync(path.join(WWW, src)), src + " exists");
  for (const b of h.$$("[data-goto]")) {
    const tab = b.getAttribute("data-goto");
    assert.ok(h.$(`#nav [data-tab="${tab}"]`), "data-goto target " + tab + " is a real tab");
  }
  h.close();
});

test("SA.api adds the X-SA-Request header and JSON body on mutations only", async () => {
  const h = await loadPage();
  await h.win.SA.api("/api/assignments");
  await h.win.SA.api("/api/assignments", { method: "POST", body: { title: "T" } });
  const get = h.api.callsTo("GET", "/api/assignments").at(-1);
  const post = h.api.callsTo("POST", "/api/assignments").at(-1);
  assert.equal(get.headers["x-sa-request"], undefined);
  assert.equal(post.headers["x-sa-request"], "1");
  assert.equal(post.headers["content-type"], "application/json");
  assert.deepEqual(post.body, { title: "T" });
  h.close();
});

test("SA.api sends the user to login when a session expires (401)", async () => {
  const h = await loadPage();
  h.api.on("GET", "/api/assignments", () => ({ status: 401, body: { error: "Not signed in." } }));
  const r = await h.win.SA.api("/api/assignments");
  assert.equal(r.status, 401);
  assert.equal(h.navigations.length, 1);
  h.close();
});

test("SA.esc neutralises HTML", async () => {
  const h = await loadPage();
  assert.equal(h.win.SA.esc('<img src=x onerror="x">&'), "&lt;img src=x onerror=&quot;x&quot;&gt;&amp;");
  assert.equal(h.win.SA.esc(null), "");
  h.close();
});

test("coin history lists ledger rows and hides zero-coin level bonuses", async () => {
  const h = await loadPage({ api: {
    profile: { coins: 15 },
    ledger: [
      { kind: "reward", label: "Completed: Lab", coins: 25, day: "2026-11-24" },
      { kind: "purchase", label: "Unlocked Rigby", coins: -10, day: "2026-11-24" },
      { kind: "level-bonus", label: "Reached level 2", coins: 0, day: "2026-11-24" },
    ] } });
  await h.click("#coin-pill");
  const pop = h.$("#pop-coins");
  assert.ok(!pop.classList.contains("hidden"));
  const rows = h.$$(".row", pop).map((r) => r.textContent);
  assert.equal(rows.length, 2);
  assert.match(rows[0], /Completed: Lab.*\+25/);
  assert.match(rows[1], /Unlocked Rigby.*-10/);
  await h.click("#coin-pill"); // toggles closed
  assert.ok(pop.classList.contains("hidden"));
  h.close();
});

test("XP popover milestones match the real level table in levels.json", async () => {
  const levels = JSON.parse(fs.readFileSync(path.join(WWW, "../levels.json"), "utf8"));
  const h = await loadPage({ api: { profile: { xp: 300 } } });
  await h.click("#lvl-pill");
  const rows = h.$$("#pop-xp .row").map((r) => r.textContent);
  for (const L of [2, 3, 4, 5, 6, 7]) {
    const row = rows.find((t) => t.startsWith("Level " + L));
    assert.ok(row, "milestone row for level " + L);
    const want = levels.find((x) => x.level === L).totalXp.toLocaleString("en-US");
    assert.ok(row.includes(want + " total XP"), `level ${L} shows ${want} total XP (got "${row}")`);
  }
  assert.match(rows.find((t) => t.startsWith("Level 3")), /✓/);
  assert.match(rows.find((t) => t.startsWith("Level 4")), /150 to go/);
  h.close();
});

test("sign out posts to /api/auth/logout and leaves the app", async () => {
  const h = await loadPage();
  await h.click("#avatar");
  assert.match(h.text("#menu-profile"), /jamie@etsu\.edu/);
  await h.click("#signout");
  assert.equal(h.api.callsTo("POST", "/api/auth/logout").length, 1);
  assert.equal(h.api.callsTo("POST", "/api/auth/logout")[0].headers["x-sa-request"], "1");
  assert.equal(h.navigations.length, 1);
  h.close();
});

test("game storage outage still renders a usable starter profile with a warning", async () => {
  const { FakeApi } = require("../lib/fake-api");
  const fake = new FakeApi();
  fake.on("GET", "/api/game/profile", () => ({ status: 503, body: { error: "Game storage unavailable." } }));
  const h = await loadPage({ api: fake });
  assert.equal(h.text("#lvl-num"), "Level 1");
  assert.equal(h.text("#coin-bal"), "0");
  assert.ok(h.toasts().some((t) => /Game storage offline/.test(t)));
  h.close();
});
