"use strict";
// Calendar tab (js/calendar.js): month/week/day views, navigation, what lands
// on each day (events incl. daily/weekly repeats, assignment due dates, class
// meetings), class filters, event form, due-date editing, weekly goal.
// Clock frozen at Wed 2026-11-25 (Nov 1 2026 is a Sunday).
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadPage } = require("../lib/harness");

const seed = () => ({
  events: [
    { id: "e1", title: "Study group", type: "study", date: "2026-11-25", start: "16:00", end: "17:00" },
    { id: "e2", title: "Gym", type: "personal", date: "2026-11-18", start: "07:00", end: "08:00", repeat: "weekly" }, // Wednesdays from 11/18
    { id: "e3", title: "Vitamins", type: "personal", date: "2026-11-24", repeat: "daily" },                          // every day from 11/24
    { id: "e4", title: "Bio exam", type: "exam", class: "Biology", date: "2026-11-27", start: "09:00", end: "10:00" },
  ],
  assignments: [
    { id: "a1", title: "Essay", class: "History", due: "2026-11-25", dueTime: "23:00", description: "keep me", reminder: "1h", subtasks: [{ id: "s1", text: "x", done: false }], estimatedMinutes: 120, importance: 3 },
    { id: "a2", title: "Lab report", class: "Biology", due: "2026-11-27", status: "completed" },
  ],
  classes: [
    { id: "c1", name: "Biology", color: "#2FA36B", days: ["Mon", "Wed", "Fri"], start: "13:00", end: "13:50" },
    { id: "c2", name: "History", color: "#E7A700", days: ["Tue", "Thu"], start: "11:00", end: "12:15" },
    { id: "c3", name: "Archived", days: ["Wed"], start: "08:00", end: "09:00", archived: true },
  ],
  weekly: { count: 2, goal: 5, claimed: false },
});
const open = (api = seed()) => loadPage({ hash: "calendar", api });
const cell = (h, iso) => h.$(`.cal-cell[data-d="${iso}"]`);
const pills = (h, iso) => [...cell(h, iso).querySelectorAll(".pm")].map((p) => p.textContent);
const agendaTitles = (h) => h.$$("#cal-agenda .ag-item b").map((b) => b.textContent);

test("month view: header, Monday-first 6×7 grid, today highlighted and selected", async () => {
  const h = await open();
  assert.equal(h.text("#cal-my"), "November 2026");
  const cells = h.$$(".cal-cell");
  assert.equal(cells.length, 42);
  assert.equal(cells[0].getAttribute("data-d"), "2026-10-26", "grid starts on the Monday before Nov 1");
  assert.equal(cells[41].getAttribute("data-d"), "2026-12-06");
  assert.ok(cells[0].classList.contains("out"));
  assert.ok(cell(h, "2026-11-25").classList.contains("today"));
  assert.ok(cell(h, "2026-11-25").classList.contains("sel"));
  // Header must line up with the Monday-first grid (it used to start on SUN over a Monday column).
  assert.deepEqual(h.$$(".cal-dow span").map((s) => s.textContent), ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]);
  h.close();
});

test("a day collects events, repeats, assignment due dates and class meetings, sorted by time", async () => {
  const h = await open();
  // Wed 11/25: Gym 07:00 (weekly), Biology 13:00 (class), Study group 16:00, Essay 23:00 (due), Vitamins (no time → last)
  assert.deepEqual(agendaTitles(h), ["Gym", "Biology", "Study group", "Essay", "Vitamins"]);
  assert.ok(!agendaTitles(h).includes("Archived"), "archived classes never show");
  h.close();
});

test("repeats: weekly only on the start weekday from the start date; daily every day from the start", async () => {
  const h = await open();
  assert.ok(pills(h, "2026-11-18").includes("Gym"), "first weekly occurrence");
  assert.ok(pills(h, "2026-12-02").includes("Gym"));
  assert.ok(!pills(h, "2026-11-11").includes("Gym"), "never before the start date");
  assert.ok(!pills(h, "2026-11-19").some((p) => p === "Gym"), "not on other weekdays");
  await h.click(cell(h, "2026-11-23"));
  assert.ok(!agendaTitles(h).includes("Vitamins"), "daily repeat not before start");
  await h.click(cell(h, "2026-12-01"));
  assert.ok(agendaTitles(h).includes("Vitamins"));
  h.close();
});

test("month cells cap at 3 pills and show '+N more'", async () => {
  const h = await open();
  assert.equal(pills(h, "2026-11-25").length, 3);
  assert.equal(cell(h, "2026-11-25").querySelector(".more").textContent, "+2 more");
  h.close();
});

test("completed assignments are shown struck through", async () => {
  const h = await open();
  await h.click(cell(h, "2026-11-27"));
  const lab = h.$$("#cal-agenda .ag-item").find((el) => /Lab report/.test(el.textContent));
  assert.match(lab.querySelector("b").getAttribute("style"), /line-through/);
  h.close();
});

test("prev/next walk months across the year boundary; Today returns", async () => {
  const h = await open();
  await h.click("#cal-next");
  assert.equal(h.text("#cal-my"), "December 2026");
  await h.click("#cal-next");
  assert.equal(h.text("#cal-my"), "January 2027");
  await h.click("#cal-prev");
  await h.click("#cal-prev");
  await h.click("#cal-prev");
  assert.equal(h.text("#cal-my"), "October 2026");
  await h.click("#cal-today");
  assert.equal(h.text("#cal-my"), "November 2026");
  h.close();
});

test("week view shows Mon–Sun of the current week and steps 7 days", async () => {
  const h = await open();
  await h.click('.cal-controls [data-v="week"]');
  const heads = h.$$(".cal-week .wh").map((e) => e.textContent);
  assert.deepEqual(heads, ["Mon 23", "Tue 24", "Wed 25", "Thu 26", "Fri 27", "Sat 28", "Sun 29"]);
  assert.ok(h.$('.cal-week .wh[data-d="2026-11-25"]').classList.contains("today"));
  await h.click("#cal-next");
  assert.equal(h.$$(".cal-week .wh")[0].textContent, "Mon 30");
  h.close();
});

test("day view shows one day's agenda, steps 1 day, and hides the sidebar agenda", async () => {
  const h = await open();
  await h.click('.cal-controls [data-v="day"]');
  assert.match(h.text("#cal-main .ad"), /Wednesday, November 25/);
  assert.equal(h.$("#cal-agenda").style.display, "none");
  await h.click("#cal-next");
  assert.match(h.text("#cal-main .ad"), /Thursday, November 26/);
  assert.match(h.text("#cal-main"), /History/);
  h.close();
});

test("class filter chips hide that class's events, due dates and meetings", async () => {
  const h = await open();
  assert.deepEqual(h.$$(".catfilters [data-f]").map((b) => b.getAttribute("data-f")), ["Biology", "History"]);
  await h.click('.catfilters [data-f="Biology"]');
  assert.ok(h.$('.catfilters [data-f="Biology"]').classList.contains("off"));
  assert.ok(!agendaTitles(h).includes("Biology"));
  await h.click(cell(h, "2026-11-27"));
  assert.ok(!agendaTitles(h).includes("Bio exam"));
  assert.ok(!agendaTitles(h).includes("Lab report"));
  await h.click('.catfilters [data-f="Biology"]');
  assert.ok(agendaTitles(h).includes("Bio exam"));
  h.close();
});

test("event form requires a title and a date", async () => {
  const h = await open();
  await h.click("#cal-add");
  assert.equal(h.$("#ev-d").value, "2026-11-25", "defaults to the selected day");
  await h.click("#ev-save");
  assert.ok(h.$("#ev-t").classList.contains("bad"));
  await h.type("#ev-t", "Club");
  await h.type("#ev-d", "");
  await h.click("#ev-save");
  assert.ok(h.$("#ev-d").classList.contains("bad"));
  assert.equal(h.api.callsTo("POST", "/api/events").length, 0);
  h.close();
});

test("new event sends the full DTO and appears on the calendar", async () => {
  const h = await open();
  await h.click(cell(h, "2026-11-30"));
  await h.click("#cal-add");
  await h.type("#ev-t", "Office hours");
  await h.select("#ev-type", "study");
  await h.select("#ev-c", "History");
  await h.select("#ev-rep", "weekly");
  await h.type("#ev-s", "14:00");
  await h.type("#ev-e", "15:00");
  await h.select("#ev-rem", "10m");
  await h.type("#ev-n", "Room 4");
  await h.click("#ev-save");
  const [call] = h.api.callsTo("POST", "/api/events");
  assert.deepEqual(call.body, { title: "Office hours", type: "study", class: "History", date: "2026-11-30", start: "14:00", end: "15:00", repeat: "weekly", reminder: "10m", notes: "Room 4" });
  assert.ok(pills(h, "2026-11-30").includes("Office hours"));
  await h.click("#cal-next");
  assert.ok(pills(h, "2026-12-07").includes("Office hours"), "weekly repeat rendered next week");
  assert.ok(!pills(h, "2026-12-08").includes("Office hours"));
  h.close();
});

test("clicking an event opens it for editing; save PUTs, delete asks then DELETEs", async () => {
  const h = await open();
  const item = h.$$("#cal-agenda .ag-item").find((el) => /Study group/.test(el.textContent));
  await h.click(item);
  assert.equal(h.$("#ev-t").value, "Study group");
  assert.ok(h.$("#ev-study"), "study events offer 'Start study session'");
  await h.type("#ev-t", "Study group (moved)");
  await h.click("#ev-save");
  assert.equal(h.api.callsTo("PUT", "/api/events/e1")[0].body.title, "Study group (moved)");
  const again = h.$$("#cal-agenda .ag-item").find((el) => /moved/.test(el.textContent));
  await h.click(again);
  await h.click("#ev-del");
  await h.click("[data-ok]");
  assert.equal(h.api.callsTo("DELETE", "/api/events/e1").length, 1);
  assert.ok(!agendaTitles(h).some((t) => /Study group/.test(t)));
  h.close();
});

test("editing an assignment's due date PUTs the whole assignment, keeping other fields", async () => {
  const h = await open();
  const item = h.$$("#cal-agenda .ag-item").find((el) => /Essay/.test(el.textContent));
  await h.click(item);
  await h.type("#ad-d", "2026-11-28");
  await h.type("#ad-t", "12:00");
  await h.click("#ad-save");
  const [call] = h.api.callsTo("PUT", "/api/assignments/a1");
  assert.deepEqual(call.body, { title: "Essay", class: "History", due: "2026-11-28", dueTime: "12:00", description: "keep me",
    reminder: "1h", subtasks: [{ id: "s1", text: "x", done: false }], estimatedMinutes: 120, importance: 3 });
  assert.ok(pills(h, "2026-11-28").includes("Essay"));
  h.close();
});

test("weekly goal: progress shown; claim only appears when the goal is met", async () => {
  const h = await open();
  assert.match(h.text("#cal-week"), /2 \/ 5 sessions/);
  assert.match(h.text("#cal-week"), /Finish 3 more study sessions/);
  assert.equal(h.$("#wg-claim"), null);
  h.close();
  const api = seed(); api.weekly = { count: 5, goal: 5, claimed: false };
  const h2 = await open(api);
  await h2.click("#wg-claim");
  assert.equal(h2.api.callsTo("POST", "/api/study/weekly").length, 1);
  assert.ok(h2.toasts().some((t) => /\+100 XP/.test(t)));
  assert.match(h2.text("#cal-week"), /Claimed this week/);
  assert.equal(h2.text("#coin-bal"), "50");
  h2.close();
});
