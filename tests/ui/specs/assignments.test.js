"use strict";
// Assignments tab (js/assignments.js): list, filters, sorting, due chips,
// add/edit form + DTO, complete/reopen rewards, duplicate, delete, escaping.
// The clock is frozen at Wed 2026-11-25 10:30.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadPage } = require("../lib/harness");

const seed = () => ({
  profile: { xp: 0, coins: 0 },
  assignments: [
    { id: "a1", title: "Lab report", class: "Biology", due: "2026-11-23", importance: 2 },           // 2d overdue
    { id: "a2", title: "Essay draft", class: "History", due: "2026-11-25", dueTime: "17:00", importance: 3 }, // due today
    { id: "a3", title: "Problem set", class: "Calculus", due: "2026-11-26", importance: 1 },          // tomorrow
    { id: "a4", title: "Reading", class: "History", due: "2026-12-10" },                             // later
    { id: "a5", title: "Old quiz", class: "Biology", due: "2026-11-20", status: "completed" },
    { id: "a6", title: "Someday", class: "", due: null, subtasks: [{ id: "s1", text: "think", done: true }, { id: "s2", text: "do", done: false }] },
  ],
});
const open = (api = seed()) => loadPage({ hash: "assignments", api });
const titles = (h) => h.$$("#a-list .arow .atitle").map((e) => e.textContent);
const row = (h, id) => h.$(`#a-list .arow[data-id="${id}"]`);

test("lists every assignment sorted by due date, undated last", async () => {
  const h = await open();
  assert.deepEqual(titles(h), ["Old quiz", "Lab report", "Essay draft", "Problem set", "Reading", "Someday"]);
  h.close();
});

test("due chips: overdue, due today with time, tomorrow, plain date, done", async () => {
  const h = await open();
  assert.equal(row(h, "a1").querySelector(".chip.over").textContent, "2d overdue");
  assert.equal(row(h, "a2").querySelector(".chip.due").textContent, "Due today · 5:00 PM");
  assert.equal(row(h, "a3").querySelector(".chip.due").textContent, "Tomorrow");
  assert.match(row(h, "a4").textContent, /Dec 10/);
  assert.match(row(h, "a5").textContent, /Done/);
  assert.ok(row(h, "a5").classList.contains("done"));
  assert.match(row(h, "a6").textContent, /1\/2 subtasks/);
  h.close();
});

test("importance pills: High and Low shown, Medium hidden, none on completed", async () => {
  const h = await open();
  assert.ok(row(h, "a2").querySelector(".imp-high"));
  assert.ok(row(h, "a3").querySelector(".imp-low"));
  assert.equal(row(h, "a1").querySelector(".imp-high,.imp-low"), null);
  h.close();
});

test("tabs: Upcoming hides completed, Completed shows only completed", async () => {
  const h = await open();
  await h.click('#a-tabs [data-tab="upcoming"]');
  assert.ok(!titles(h).includes("Old quiz"));
  assert.equal(titles(h).length, 5);
  await h.click('#a-tabs [data-tab="completed"]');
  assert.deepEqual(titles(h), ["Old quiz"]);
  h.close();
});

test("search, class filter and due filters narrow the list", async () => {
  const h = await open();
  await h.type("#a-q", "ESSAY");
  assert.deepEqual(titles(h), ["Essay draft"]);
  await h.type("#a-q", "");
  await h.select("#a-cls", "History");
  assert.deepEqual(titles(h), ["Essay draft", "Reading"]);
  await h.select("#a-cls", "");
  await h.select("#a-due", "overdue");
  assert.deepEqual(titles(h), ["Old quiz", "Lab report"]); // completed rows ignore the due filter
  await h.select("#a-due", "today");
  assert.deepEqual(titles(h), ["Old quiz", "Essay draft"]);
  await h.select("#a-due", "week");
  assert.deepEqual(titles(h), ["Old quiz", "Essay draft", "Problem set"]);
  h.close();
});

test("class dropdown lists each distinct class once, alphabetically", async () => {
  const h = await open();
  const opts = h.$$("#a-cls option").map((o) => o.textContent);
  assert.deepEqual(opts, ["All classes", "Biology", "Calculus", "History"]);
  h.close();
});

test("sort by importance puts High first, then Medium, then Low, ties by due date", async () => {
  const h = await open();
  await h.click('#a-tabs [data-tab="upcoming"]');
  await h.select("#a-sort", "importance");
  assert.deepEqual(titles(h), ["Essay draft", "Lab report", "Reading", "Someday", "Problem set"]);
  h.close();
});

test("empty states differ for 'no assignments' vs 'no matches'", async () => {
  const h = await open({ assignments: [] });
  assert.match(h.text("#a-list"), /No assignments yet/);
  h.close();
  const h2 = await open();
  await h2.type("#a-q", "zzz");
  assert.match(h2.text("#a-list"), /No assignments match these filters/);
  h2.close();
});

test("add form: a blank title blocks saving", async () => {
  const h = await open();
  await h.click("#a-add");
  await h.click("#f-save");
  assert.ok(h.$("#f-title").classList.contains("bad"));
  assert.equal(h.api.callsTo("POST", "/api/assignments").length, 0);
  h.close();
});

test("add form: estimated minutes outside 15–600 is rejected", async () => {
  const h = await open();
  await h.click("#a-add");
  await h.type("#f-title", "Too long");
  await h.type("#f-effort", "900");
  await h.click("#f-save");
  assert.equal(h.api.callsTo("POST", "/api/assignments").length, 0);
  assert.ok(h.toasts().some((t) => /15–600 minutes/.test(t)));
  h.close();
});

test("add form: sends a complete DTO (blank subtasks dropped, numbers typed) and refreshes the list", async () => {
  const h = await open({ assignments: [] });
  await h.click("#a-add");
  await h.type("#f-title", "Chem lab");
  await h.type("#f-class", "Chemistry");
  await h.type("#f-due", "2026-12-01");
  await h.type("#f-time", "09:15");
  await h.type("#f-effort", "90");
  await h.select("#f-imp", "3");
  await h.select("#f-rem", "1d");
  await h.type("#f-desc", "Bring goggles");
  await h.click("#f-addsub");
  await h.click("#f-addsub");
  const subInputs = h.$$("#f-subs input.stext");
  await h.type(subInputs[0], "Pre-lab questions");
  await h.type(subInputs[1], "   ");
  await h.click("#f-save");
  const [call] = h.api.callsTo("POST", "/api/assignments");
  assert.deepEqual(call.body, {
    title: "Chem lab", class: "Chemistry", due: "2026-12-01", dueTime: "09:15", description: "Bring goggles",
    reminder: "1d", subtasks: [{ id: "", text: "Pre-lab questions", done: false }], estimatedMinutes: 90, importance: 3,
  });
  assert.equal(h.$(".ov"), null, "modal closed");
  assert.deepEqual(titles(h), ["Chem lab"]);
  assert.ok(h.toasts().includes("Assignment added."));
  h.close();
});

test("server validation errors are shown and the modal stays open", async () => {
  const h = await open();
  h.api.on("POST", "/api/assignments", () => ({ status: 400, body: { error: "Title is required." } }));
  await h.click("#a-add");
  await h.type("#f-title", "x");
  await h.click("#f-save");
  assert.ok(h.toasts().includes("Title is required."));
  assert.ok(h.$(".ov"), "modal still open");
  assert.equal(h.$("#f-save").disabled, false);
  h.close();
});

test("edit via the ⋮ menu pre-fills the form and PUTs to the assignment", async () => {
  const h = await open();
  await h.click(row(h, "a2").querySelector('[data-act="menu"]'));
  await h.click('#a-float [data-m="edit"]');
  assert.equal(h.$("#f-title").value, "Essay draft");
  assert.equal(h.$("#f-time").value, "17:00");
  assert.equal(h.$("#f-imp").value, "3");
  await h.type("#f-title", "Essay final");
  await h.click("#f-save");
  const [call] = h.api.callsTo("PUT", "/api/assignments/a2");
  assert.equal(call.body.title, "Essay final");
  assert.equal(call.body.class, "History");
  assert.ok(titles(h).includes("Essay final"));
  h.close();
});

test("completing pays out once: reward toast + top bar update, second time says already rewarded", async () => {
  const h = await open();
  await h.click(row(h, "a1").querySelector('[data-act="toggle"]'));
  assert.equal(h.api.callsTo("POST", "/api/assignments/a1/complete").length, 1);
  assert.ok(h.toasts().some((t) => t.includes("+50 XP") && t.includes("+25 coins")));
  assert.equal(h.text("#coin-bal"), "25");
  assert.ok(row(h, "a1").classList.contains("done"));
  // reopen, then complete again
  await h.click(row(h, "a1").querySelector('[data-act="toggle"]'));
  assert.equal(h.api.callsTo("POST", "/api/assignments/a1/reopen").length, 1);
  await h.click(row(h, "a1").querySelector('[data-act="toggle"]'));
  assert.ok(h.toasts().some((t) => /already rewarded/.test(t)));
  assert.equal(h.text("#coin-bal"), "25", "no second payout");
  h.close();
});

test("details modal shows the assignment and can complete it", async () => {
  const h = await open();
  await h.click(row(h, "a6").querySelector(".atitle"));
  assert.match(h.text(".modal-head"), /Someday/);
  assert.match(h.text(".modal-body"), /No due date/);
  assert.equal(h.$$(".modal-body .subrow").length, 2);
  await h.click("[data-complete]");
  assert.equal(h.api.callsTo("POST", "/api/assignments/a6/complete").length, 1);
  h.close();
});

test("ticking a subtask in details PUTs the updated subtask list", async () => {
  const h = await open();
  await h.click(row(h, "a6").querySelector(".atitle"));
  await h.click('.subrow[data-sid="s2"] [data-sub]');
  const [call] = h.api.callsTo("PUT", "/api/assignments/a6");
  assert.deepEqual(call.body.subtasks, [{ id: "s1", text: "think", done: true }, { id: "s2", text: "do", done: true }]);
  h.close();
});

test("duplicate and delete (with confirmation) call the right endpoints", async () => {
  const h = await open();
  await h.click(row(h, "a3").querySelector('[data-act="menu"]'));
  await h.click('#a-float [data-m="dup"]');
  assert.equal(h.api.callsTo("POST", "/api/assignments/a3/duplicate").length, 1);
  assert.ok(titles(h).includes("Problem set (copy)"));
  await h.click(row(h, "a3").querySelector('[data-act="menu"]'));
  await h.click('#a-float [data-m="del"]');
  assert.match(h.text(".modal-body"), /permanently deleted/);
  await h.click("[data-ok]");
  assert.equal(h.api.callsTo("DELETE", "/api/assignments/a3").length, 1);
  assert.ok(!titles(h).includes("Problem set"));
  h.close();
});

test("user-entered text is escaped, never injected as HTML", async () => {
  const h = await open({ assignments: [{ id: "x1", title: '<img src=x id="pwned">', class: "<b>bold</b>", due: "2026-11-30" }] });
  assert.equal(h.$("#pwned"), null);
  assert.equal(h.$("#a-list b"), null);
  assert.equal(titles(h)[0], '<img src=x id="pwned">');
  h.close();
});

test("storage outage shows a toast and an empty list instead of crashing", async () => {
  const { FakeApi } = require("../lib/fake-api");
  const api = new FakeApi(seed());
  api.on("GET", "/api/assignments", () => ({ status: 503, body: { error: "Storage unavailable." } }));
  const h = await loadPage({ hash: "assignments", api });
  assert.ok(h.toasts().some((t) => /Storage offline/.test(t)));
  assert.match(h.text("#a-list"), /No assignments yet/);
  h.close();
});
