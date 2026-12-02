"use strict";
// My Classes tab (js/classes.js): cards, today's schedule, class form, the
// workspace sub-tabs (classwork, notes, resources, grades) and schedule import.
// Clock frozen at Wed 2026-11-25.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadPage } = require("../lib/harness");

const seed = () => ({
  classes: [
    { id: "c1", name: "Biology", code: "BIOL 1110", color: "#2FA36B", days: ["Mon", "Wed", "Fri"], start: "13:00", end: "13:50", location: "Sci 120",
      notes: [{ id: "n1", title: "Cells", body: "Mitochondria" }],
      grades: [
        { id: "g1", name: "Midterm", category: "Exams", score: 90, max: 100, weight: 2 },
        { id: "g2", name: "Quiz 1", category: "Quizzes", score: 14, max: 20, weight: 1 },
      ] },
    { id: "c2", name: "Calculus", code: "MATH 1910", color: "#7B5BC6", days: ["Wed"], start: "09:00", end: "09:50", workload: 5 },
    { id: "c3", name: "History", days: ["Tue", "Thu"], start: "11:00", end: "12:15" },
    { id: "c4", name: "Old Art", days: ["Wed"], start: "15:00", end: "16:00", archived: true },
  ],
  assignments: [
    { id: "a1", title: "Lab 3", class: "Biology", due: "2026-11-27" },
    { id: "a2", title: "Lab 2", class: "Biology", due: "2026-11-20", status: "completed" },
  ],
});
const open = (api = seed()) => loadPage({ hash: "classes", api });
const card = (h, id) => h.$(`[data-card="${id}"]`);
async function openWorkspace(h, id, sub) {
  await h.click(card(h, id));
  if (sub) await h.click(`.ws-tabs [data-sub="${sub}"]`);
}

test("cards: active classes first, archived in their own section, with active-assignment counts", async () => {
  const h = await open();
  const grids = h.$$(".class-grid");
  assert.equal(grids.length, 2);
  assert.deepEqual(h.$$(".classcard .cn", grids[0]).map((e) => e.textContent), ["Biology", "Calculus", "History"]);
  assert.deepEqual(h.$$(".classcard .cn", grids[1]).map((e) => e.textContent), ["Old Art"]);
  assert.match(card(h, "c1").textContent, /1 active/);
  assert.match(card(h, "c1").textContent, /Mon\/Wed\/Fri · 1:00 PM/);
  h.close();
});

test("today's schedule lists only non-archived classes meeting today, by start time", async () => {
  const h = await open();
  const rows = h.$$(".sched .srow b").map((e) => e.textContent);
  assert.deepEqual(rows, ["Calculus", "Biology"]);
  assert.match(h.text(".sched"), /9:00 AM–9:50 AM/);
  h.close();
});

test("empty state when there are no classes", async () => {
  const h = await open({ classes: [] });
  assert.match(h.text('.tab[data-tab="classes"]'), /No classes yet/);
  assert.match(h.text(".sched"), /No classes meet today/);
  h.close();
});

test("add-class form requires a name", async () => {
  const h = await open();
  await h.click("#c-add");
  await h.click("#cf-save");
  assert.ok(h.$("#cf-name").classList.contains("bad"));
  assert.equal(h.api.callsTo("POST", "/api/classes").length, 0);
  h.close();
});

test("add-class form sends picked color, meeting days, times and workload", async () => {
  const h = await open({ classes: [] });
  await h.click("#c-add");
  await h.type("#cf-name", "Chemistry");
  await h.type("#cf-code", "CHEM 1110");
  await h.type("#cf-inst", "Dr. Ruiz");
  await h.type("#cf-loc", "Brown 210");
  await h.click('#cf-colors [data-col="#D5484D"]');
  await h.click('#cf-days [data-day="Tue"]');
  await h.click('#cf-days [data-day="Thu"]');
  await h.click('#cf-days [data-day="Fri"]');
  await h.click('#cf-days [data-day="Fri"]'); // toggled back off
  await h.type("#cf-start", "08:00");
  await h.type("#cf-end", "09:15");
  await h.select("#cf-work", "4");
  await h.click("#cf-save");
  const [call] = h.api.callsTo("POST", "/api/classes");
  assert.deepEqual(call.body, {
    name: "Chemistry", code: "CHEM 1110", color: "#D5484D", instructor: "Dr. Ruiz", location: "Brown 210",
    days: ["Tue", "Thu"], start: "08:00", end: "09:15", archived: false, notes: [], resources: [], grades: [], workload: 4,
  });
  assert.ok(card(h, call.body && h.api.classes[0].id), "new card rendered");
  h.close();
});

test("editing a class keeps its notes and grades (the form must not wipe them)", async () => {
  const h = await open();
  await openWorkspace(h, "c1");
  await h.click("#ws-edit");
  assert.equal(h.$("#cf-name").value, "Biology");
  assert.ok(h.$('#cf-days [data-day="Wed"]').classList.contains("on"));
  await h.type("#cf-name", "Biology I");
  await h.click("#cf-save");
  const [call] = h.api.callsTo("PUT", "/api/classes/c1");
  assert.equal(call.body.name, "Biology I");
  assert.equal(call.body.notes.length, 1);
  assert.equal(call.body.grades.length, 2);
  h.close();
});

test("archive from the edit form moves the class to the archived section", async () => {
  const h = await open();
  await openWorkspace(h, "c3");
  await h.click("#ws-edit");
  await h.click("#cf-arch");
  const [call] = h.api.callsTo("PUT", "/api/classes/c3");
  assert.equal(call.body.archived, true);
  const archivedNames = h.$$(".class-grid")[1].textContent;
  assert.match(archivedNames, /History/);
  h.close();
});

test("delete from the card menu asks first, then deletes", async () => {
  const h = await open();
  await h.click(card(h, "c2").querySelector("[data-ck]"));
  await h.click('[data-m="del"]');
  assert.match(h.text(".modal-body"), /permanently deleted/);
  await h.click("[data-ok]");
  assert.equal(h.api.callsTo("DELETE", "/api/classes/c2").length, 1);
  assert.equal(card(h, "c2"), null);
  h.close();
});

test("classwork sub-tab shows only this class's assignments", async () => {
  const h = await open();
  await openWorkspace(h, "c1");
  const body = h.text("#ws-body");
  assert.match(body, /Lab 3/);
  assert.match(body, /Lab 2/);
  await h.click("#ws-back");
  await openWorkspace(h, "c2");
  assert.doesNotMatch(h.text("#ws-body"), /Lab 3/);
  h.close();
});

test("grades: weighted average = Σ(score/max·weight) / Σweight", async () => {
  // (0.90·2 + 0.70·1) / 3 = 83.33…%
  const h = await open();
  await openWorkspace(h, "c1", "grades");
  assert.match(h.text(".grade-avg"), /^83\.3%/);
  const rows = h.$$(".grades-table tbody tr").map((r) => r.textContent.replace(/\s+/g, " "));
  assert.match(rows[0], /Midterm.*Exams.*90 \/ 100 \(90%\).*2/);
  assert.match(rows[1], /Quiz 1.*14 \/ 20 \(70%\)/);
  h.close();
});

test("grades: no items → no average badge", async () => {
  const h = await open();
  await openWorkspace(h, "c2", "grades");
  assert.equal(h.$(".grade-avg"), null);
  assert.match(h.text("#ws-body"), /No grades recorded yet/);
  h.close();
});

test("grades: an item with max 0 counts as 0% and zero total weight hides the average", async () => {
  const api = seed();
  api.classes[1].grades = [{ id: "z1", name: "Bonus", score: 5, max: 0, weight: 1 }, { id: "z2", name: "Lab", score: 50, max: 100, weight: 1 }];
  api.classes[2].grades = [{ id: "z3", name: "Ungraded", score: 10, max: 10, weight: 0 }];
  const h = await open(api);
  await openWorkspace(h, "c2", "grades");
  assert.match(h.text(".grade-avg"), /^25\.0%/);
  await h.click("#ws-back");
  await openWorkspace(h, "c3", "grades");
  assert.equal(h.$(".grade-avg"), null);
  h.close();
});

test("adding a grade PUTs the class with the new item and updates the average", async () => {
  const h = await open();
  await openWorkspace(h, "c1", "grades");
  await h.click("#g-add");
  await h.click("#g-save");
  assert.ok(h.$("#gn").classList.contains("bad"), "name required");
  await h.type("#gn", "Final");
  await h.type("#gc", "Exams");
  await h.type("#gw", "3");
  await h.type("#gs", "40");
  await h.type("#gm", "50");
  await h.click("#g-save");
  const [call] = h.api.callsTo("PUT", "/api/classes/c1");
  assert.deepEqual(call.body.grades.at(-1), { id: "", name: "Final", category: "Exams", score: 40, max: 50, weight: 3 });
  // (0.9·2 + 0.7·1 + 0.8·3) / 6 = 81.67%
  assert.match(h.text(".grade-avg"), /^81\.7%/);
  h.close();
});

test("removing a grade PUTs the class without it", async () => {
  const h = await open();
  await openWorkspace(h, "c1", "grades");
  await h.click('[data-gdel="g2"]');
  const [call] = h.api.callsTo("PUT", "/api/classes/c1");
  assert.deepEqual(call.body.grades.map((g) => g.id), ["g1"]);
  assert.match(h.text(".grade-avg"), /^90\.0%/);
  h.close();
});

test("notes: add, edit and delete all persist through the class", async () => {
  const h = await open();
  await openWorkspace(h, "c1", "notes");
  assert.match(h.text("#ws-body"), /Cells/);
  await h.click("#n-add");
  h.$(".modal-body input").value = "Photosynthesis";
  h.$(".modal-body textarea").value = "Light reactions";
  await h.click("#n-save");
  let put = h.api.callsTo("PUT", "/api/classes/c1").at(-1);
  assert.deepEqual(put.body.notes.map((n) => n.title), ["Cells", "Photosynthesis"]);
  await h.click('[data-ndel="n1"]');
  put = h.api.callsTo("PUT", "/api/classes/c1").at(-1);
  assert.deepEqual(put.body.notes.map((n) => n.title), ["Photosynthesis"]);
  assert.doesNotMatch(h.text("#ws-body"), /Cells/);
  h.close();
});

test("resources: a URL without a scheme gets https:// added", async () => {
  const h = await open();
  await openWorkspace(h, "c1", "resources");
  await h.click("#r-add");
  await h.click("#r-save");
  assert.ok(h.$("#ru").classList.contains("bad"), "URL required");
  await h.type("#rt", "Syllabus");
  await h.type("#ru", "etsu.edu/syllabus");
  await h.click("#r-save");
  const [call] = h.api.callsTo("PUT", "/api/classes/c1");
  assert.deepEqual(call.body.resources.at(-1), { id: "", type: "link", title: "Syllabus", url: "https://etsu.edu/syllabus" });
  assert.equal(h.$("#ws-body a").getAttribute("href"), "https://etsu.edu/syllabus");
  h.close();
});

async function pickFile(h, name, content, size) {
  await h.click("#c-import");
  const input = h.filePickers.at(-1);
  assert.ok(input, "file picker opened");
  const file = new h.win.File([content], name);
  file.text = async () => content; // jsdom's File lacks .text()
  if (size) Object.defineProperty(file, "size", { value: size });
  Object.defineProperty(input, "files", { value: [file] });
  await input.onchange();
  await h.settle();
}

test("schedule import: rejects unsupported files and oversized files without uploading", async () => {
  const h = await open();
  await pickFile(h, "schedule.pdf", "x");
  assert.ok(h.toasts().some((t) => /PDF files can't be read yet/.test(t)));
  await pickFile(h, "schedule.exe", "x");
  assert.ok(h.toasts().some((t) => /\.docx, \.txt, \.csv or \.ics/.test(t)));
  await pickFile(h, "big.csv", "x", 200001);
  assert.ok(h.toasts().some((t) => /too large/.test(t)));
  assert.equal(h.api.callsTo("POST", "/api/classes/import").length, 0);
  h.close();
});

test("schedule import: preview → untick duplicates → import sends edited rows", async () => {
  const api = seed();
  api.previewRows = [
    { name: "Physics", code: "PHYS 2110", days: ["Mon", "Wed"], start: "10:00", end: "10:50", instructor: "Dr. Lee", location: "Lab 1", workload: 3 },
    { name: "Biology", code: "BIOL 1110", days: ["Mon", "Wed", "Fri"], start: "13:00", end: "13:50", duplicate: true },
  ];
  const h = await open(api);
  await pickFile(h, "fall.csv", "Name,Days,Start,End\nPhysics,MW,10:00,10:50\n");
  const [preview] = h.api.callsTo("POST", "/api/classes/import/preview");
  assert.deepEqual(preview.body, { fileName: "fall.csv", content: "Name,Days,Start,End\nPhysics,MW,10:00,10:50\n" });
  const rows = h.$$(".imp-row");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].querySelector('[data-f="pick"]').checked, true);
  assert.equal(rows[1].querySelector('[data-f="pick"]').checked, false, "duplicates start unticked");
  assert.equal(h.text("#imp-go"), "Import 1 class");
  // student edits the days text
  await h.type(rows[0].querySelector('[data-f="days"]'), "monday, wed, friday");
  await h.click("#imp-go");
  const [imp] = h.api.callsTo("POST", "/api/classes/import", true);
  assert.deepEqual(imp.body.classes, [{ name: "Physics", code: "PHYS 2110", days: ["Mon", "Wed", "Fri"], start: "10:00", end: "10:50",
    instructor: "Dr. Lee", location: "Lab 1", workload: 3 }]);
  assert.ok(h.toasts().some((t) => /Imported 1 class/.test(t)));
  assert.ok(h.$$(".classcard .cn").some((e) => e.textContent === "Physics"));
  h.close();
});

test("schedule import: unticking every row disables the Import button", async () => {
  const api = seed();
  api.previewRows = [{ name: "Physics", days: ["Mon"], start: "10:00", end: "10:50" }];
  const h = await open(api);
  await pickFile(h, "fall.ics", "BEGIN:VCALENDAR\nEND:VCALENDAR");
  const box = h.$('.imp-row [data-f="pick"]');
  box.checked = false;
  box.dispatchEvent(new h.win.Event("change", { bubbles: true }));
  await h.settle();
  assert.equal(h.$("#imp-go").disabled, true);
  assert.equal(h.text("#imp-go"), "Import 0 classes");
  h.close();
});
