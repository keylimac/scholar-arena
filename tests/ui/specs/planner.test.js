"use strict";
// Study Planner tab (js/planner.js): availability windows, recommendations,
// saving/rescheduling/deleting study sessions. Clock frozen at Wed 2026-11-25 10:30.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadPage } = require("../lib/harness");

const seed = () => ({
  windows: [{ day: 0, start: "18:00", end: "20:00" }],
  assignments: [{ id: "a1", title: "Essay", class: "History", due: "2026-11-28" }],
  events: [{ id: "p1", title: "Study: Essay", type: "study", class: "History", date: "2026-11-26", start: "19:00", end: "19:45", source: "planner", assignmentId: "a1" }],
  suggestions: [
    { assignmentId: "a1", title: "Essay", class: "History", date: "2026-11-25", start: "18:00", end: "18:45", reason: "Due in 3 day(s); 60 min of estimated work remaining" },
    { assignmentId: "a1", title: "Essay", class: "History", date: "2026-11-27", start: "18:00", end: "18:15", reason: "Due in 1 day(s)" },
  ],
});
const open = (api = seed()) => loadPage({ hash: "planner", api });
const windowRows = (h) => h.$$("#plan-windows .plan-window").map((e) => e.querySelector("span").textContent);

test("loads saved availability and saved sessions", async () => {
  const h = await open();
  assert.deepEqual(windowRows(h), ["Monday · 18:00–20:00"]);
  const saved = h.$$("#plan-saved [data-planned]");
  assert.equal(saved.length, 1);
  assert.equal(saved[0].querySelector('[data-field="date"]').value, "2026-11-26");
  assert.equal(saved[0].querySelector('[data-field="start"]').value, "19:00");
  h.close();
});

test("adding a window: under 30 minutes and overlaps are rejected; valid windows stay sorted", async () => {
  const h = await open();
  await h.select("#plan-day", "0");
  await h.type("#plan-from", "19:00");
  await h.type("#plan-until", "19:20");
  await h.click("#plan-add");
  assert.ok(h.toasts().some((t) => /at least 30 minutes/.test(t)));
  await h.type("#plan-until", "21:00");
  await h.click("#plan-add");
  assert.ok(h.toasts().some((t) => /overlaps/.test(t)));
  assert.equal(windowRows(h).length, 1);
  await h.select("#plan-day", "2");
  await h.type("#plan-from", "09:00");
  await h.type("#plan-until", "10:30");
  await h.click("#plan-add");
  await h.select("#plan-day", "0");
  await h.type("#plan-from", "07:00");
  await h.type("#plan-until", "08:00");
  await h.click("#plan-add");
  assert.deepEqual(windowRows(h), ["Monday · 07:00–08:00", "Monday · 18:00–20:00", "Wednesday · 09:00–10:30"]);
  h.close();
});

test("an end time before the start time is rejected", async () => {
  const h = await open({ windows: [] });
  await h.type("#plan-from", "20:00");
  await h.type("#plan-until", "18:00");
  await h.click("#plan-add");
  assert.equal(windowRows(h).length, 0);
  h.close();
});

test("removing a window and saving PUTs exactly what is shown", async () => {
  const h = await open();
  await h.select("#plan-day", "4");
  await h.type("#plan-from", "13:00");
  await h.type("#plan-until", "15:00");
  await h.click("#plan-add");
  await h.click('#plan-windows [data-remove="0"]');
  await h.click("#plan-save");
  // Adding/removing a window auto-saves, so check the LAST save matches what's shown.
  const puts = h.api.callsTo("PUT", "/api/study/availability");
  assert.deepEqual(puts[puts.length - 1].body, { windows: [{ day: 4, start: "13:00", end: "15:00" }] });
  assert.ok(h.toasts().includes("Availability saved."));
  h.close();
});

test("a rejected save shows the server's reason", async () => {
  const h = await open();
  h.api.on("PUT", "/api/study/availability", () => ({ status: 400, body: { error: "Availability windows on the same day cannot overlap." } }));
  await h.click("#plan-save");
  assert.ok(h.toasts().includes("Availability windows on the same day cannot overlap."));
  h.close();
});

test("generate asks for 7 days from today in local time and lists suggestions", async () => {
  const h = await open();
  await h.click("#plan-generate");
  const [call] = h.api.callsTo("POST", "/api/study/recommendations");
  assert.deepEqual(call.body, { startDate: "2026-11-25", days: 7, localNow: "2026-11-25T10:30" });
  const rows = h.$$("#plan-suggestions [data-suggestion]");
  assert.equal(rows.length, 2);
  assert.match(rows[0].textContent, /Due in 3 day\(s\)/);
  assert.equal(h.$("#plan-generate").disabled, false);
  h.close();
});

test("generate with no free time says so", async () => {
  const api = seed(); api.suggestions = [];
  const h = await open(api);
  await h.click("#plan-generate");
  assert.ok(h.toasts().some((t) => /No free time found/.test(t)));
  h.close();
});

test("accepting a suggestion saves the edited time, removes it from the list and refreshes saved sessions", async () => {
  const h = await open();
  await h.click("#plan-generate");
  const row = h.$('#plan-suggestions [data-suggestion="0"]');
  await h.type(row.querySelector('[data-field="start"]'), "18:30");
  await h.type(row.querySelector('[data-field="end"]'), "19:15");
  await h.click(row.querySelector("[data-accept]"));
  const [call] = h.api.callsTo("POST", "/api/study/planned", true);
  assert.deepEqual(call.body, { assignmentId: "a1", date: "2026-11-25", start: "18:30", end: "19:15" });
  assert.equal(h.$$("#plan-suggestions [data-suggestion]").length, 1);
  assert.equal(h.$$("#plan-saved [data-planned]").length, 2);
  assert.ok(h.toasts().includes("Saved to calendar."));
  h.close();
});

test("a conflicting suggestion shows the server's 409 reason and stays in the list", async () => {
  const h = await open();
  h.api.on("POST", "/api/study/planned", () => ({ status: 409, body: { error: "That time conflicts with a class or calendar event." } }));
  await h.click("#plan-generate");
  await h.click('#plan-suggestions [data-accept="0"]');
  assert.ok(h.toasts().some((t) => /conflicts/.test(t)));
  assert.equal(h.$$("#plan-suggestions [data-suggestion]").length, 2);
  h.close();
});

test("rescheduling a saved session PUTs the new date/time", async () => {
  const h = await open();
  const row = h.$('#plan-saved [data-planned="0"]');
  await h.type(row.querySelector('[data-field="date"]'), "2026-11-27");
  await h.click(row.querySelector("[data-update]"));
  const [call] = h.api.callsTo("PUT", "/api/study/planned/p1");
  assert.deepEqual(call.body, { assignmentId: "a1", date: "2026-11-27", start: "19:00", end: "19:45" });
  assert.ok(h.toasts().includes("Study session updated."));
  h.close();
});

test("deleting a saved session asks first; cancelling does nothing", async () => {
  const h = await open({ ...seed() });
  h.setConfirm(false);
  await h.click('#plan-saved [data-delete="0"]');
  assert.equal(h.api.callsTo("DELETE", "/api/study/planned").length, 0);
  h.setConfirm(true);
  await h.click('#plan-saved [data-delete="0"]');
  assert.equal(h.api.callsTo("DELETE", "/api/study/planned/p1").length, 1);
  assert.match(h.text("#plan-saved"), /No saved sessions yet/);
  assert.equal(h.confirms.length, 2);
  h.close();
});

test("adding or removing a window saves straight away, without pressing Save", async () => {
  const h = await open();
  await h.select("#plan-day", "4");
  await h.type("#plan-from", "13:00");
  await h.type("#plan-until", "15:00");
  await h.click("#plan-add");
  let puts = h.api.callsTo("PUT", "/api/study/availability");
  assert.equal(puts.length, 1, "auto-saved after adding");
  assert.ok(puts[0].body.windows.some((w) => w.day === 4 && w.start === "13:00" && w.end === "15:00"));
  const before = puts[0].body.windows.length;
  await h.click('#plan-windows [data-remove="0"]');
  puts = h.api.callsTo("PUT", "/api/study/availability");
  assert.equal(puts.length, 2, "auto-saved after removing");
  assert.equal(puts[1].body.windows.length, before - 1);
  h.close();
});
