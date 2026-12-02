"use strict";
// The drop box on My Classes (js/classes.js): drag a class schedule or a syllabus onto a zone.
// Clock frozen at Wed 2026-11-25.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadPage } = require("../lib/harness");

const seed = () => ({
  classes: [{ id: "c1", name: "Biology", code: "BIOL 1110", color: "#2FA36B", days: ["Mon", "Wed", "Fri"], start: "13:00", end: "13:50" }],
  assignments: [],
});
const open = (api = seed()) => loadPage({ hash: "classes", api });
const zone = (h, kind) => h.$(`[data-dz="${kind}"]`);

function makeFile(h, name, content) {
  const file = new h.win.File([content], name);
  if (typeof content === "string") file.text = async () => content; // jsdom's File lacks .text()
  return file;
}
async function drop(h, kind, file) {
  const ev = new h.win.Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "dataTransfer", { value: { files: [file] } });
  zone(h, kind).dispatchEvent(ev);
  await h.settle(); await h.settle();
}

const SYLLABUS = () => ({
  code: "CSCI 4310", name: "Database Systems", term: "Spring 2027", instructor: "Dr. Maria Santos",
  classRow: { name: "Database Systems", code: "CSCI 4310", days: ["Tue", "Thu"], start: "09:30", end: "10:45", location: "Gilbert 109", instructor: "Dr. Maria Santos", workload: 3 },
  items: [
    { title: "Homework 1", kind: "assignment", date: "2026-09-10", past: true, importance: 1, estimatedMinutes: 90 },
    { title: "Quiz 1", kind: "quiz", date: "2026-12-02", importance: 2, estimatedMinutes: 60 },
    { title: "Midterm exam", kind: "exam", date: "2026-12-09", time: "18:00", importance: 3, estimatedMinutes: 60 },
    { title: "Final project", kind: "project", date: "2026-12-15", duplicate: true, importance: 3, estimatedMinutes: 240 },
  ],
  errors: [],
});

test("the drop box shows a class schedule zone and a syllabus zone above the class cards", async () => {
  const h = await open();
  assert.ok(zone(h, "schedule") && zone(h, "syllabus"));
  assert.match(zone(h, "schedule").textContent, /Class schedule/);
  assert.match(zone(h, "syllabus").textContent, /Syllabus/);
  assert.match(zone(h, "syllabus").textContent, /\.docx/);
  h.close();
});

test("dragging over a zone highlights it and leaving removes the highlight", async () => {
  const h = await open();
  zone(h, "schedule").dispatchEvent(new h.win.Event("dragover", { bubbles: true, cancelable: true }));
  assert.ok(zone(h, "schedule").classList.contains("over"));
  zone(h, "schedule").dispatchEvent(new h.win.Event("dragleave", { bubbles: true, cancelable: true }));
  assert.ok(!zone(h, "schedule").classList.contains("over"));
  h.close();
});

test("dropping a text schedule posts it and opens the class preview", async () => {
  const api = seed();
  api.previewRows = [{ name: "Database Systems", code: "CSCI 4310", days: ["Tue", "Thu"], start: "09:30", end: "10:45", workload: 3 }];
  const h = await open(api);
  await drop(h, "schedule", makeFile(h, "class-schedule.txt", "CSCI 4310 Database Systems TR 9:30 AM - 10:45 AM"));
  const [call] = h.api.callsTo("POST", "/api/classes/import/preview");
  assert.deepEqual(call.body, { fileName: "class-schedule.txt", content: "CSCI 4310 Database Systems TR 9:30 AM - 10:45 AM" });
  assert.equal(h.$$(".imp-row").length, 1);
  h.close();
});

test("dropping a Word schedule sends it as base64, not text", async () => {
  const api = seed();
  api.previewRows = [{ name: "Linear Algebra", days: ["Mon"], start: "10:00", end: "10:50" }];
  const h = await open(api);
  await drop(h, "schedule", makeFile(h, "class-schedule.docx", new Uint8Array([80, 75, 3, 4])));
  const [call] = h.api.callsTo("POST", "/api/classes/import/preview");
  assert.equal(call.body.fileName, "class-schedule.docx");
  assert.equal(call.body.base64, Buffer.from([80, 75, 3, 4]).toString("base64"));
  assert.equal(call.body.content, undefined);
  h.close();
});

test("PDFs and unsupported files are refused in the browser without calling the server", async () => {
  const h = await open();
  await drop(h, "syllabus", makeFile(h, "syllabus.pdf", "x"));
  assert.ok(h.toasts().some((t) => /PDF files can't be read yet/.test(t)));
  await drop(h, "schedule", makeFile(h, "photo.png", "x"));
  assert.ok(h.toasts().some((t) => /Drop a \.docx, \.txt, \.csv or \.ics/.test(t)));
  assert.equal(h.api.callsTo("POST", "/api/syllabus/preview").length, 0);
  assert.equal(h.api.callsTo("POST", "/api/classes/import/preview").length, 0);
  h.close();
});

test("dropping a syllabus sends today's date and shows the review list with past and added items unticked", async () => {
  const api = seed(); api.syllabusPreview = SYLLABUS();
  const h = await open(api);
  await drop(h, "syllabus", makeFile(h, "syllabus.txt", "CSCI 4310 syllabus ..."));
  const [call] = h.api.callsTo("POST", "/api/syllabus/preview");
  assert.equal(call.body.fileName, "syllabus.txt");
  assert.equal(call.body.localNow, "2026-11-25");
  const rows = h.$$(".syl-row");
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((r) => r.querySelector('[data-f="pick"]').checked), [false, true, true, false]);
  assert.match(rows[0].textContent, /Past/);
  assert.match(rows[3].textContent, /Added/);
  assert.match(h.$(".syl-head").textContent, /CSCI 4310/);
  assert.match(h.$(".syl-head").textContent, /Dr\. Maria Santos/);
  assert.equal(h.text("#syl-go"), "Add 2 items");
  h.close();
});

test("confirming a syllabus adds the course, the ticked items and the edits the student made", async () => {
  const api = seed(); api.syllabusPreview = SYLLABUS();
  const h = await open(api);
  await drop(h, "syllabus", makeFile(h, "syllabus.txt", "x"));
  await h.type(h.$$(".syl-row")[1].querySelector('[data-f="title"]'), "Quiz 1 (normal forms)");
  await h.click("#syl-go");
  const [imp] = h.api.callsTo("POST", "/api/syllabus/import", true);
  assert.equal(imp.body.className, "Database Systems");
  assert.deepEqual(imp.body.items, [
    { title: "Quiz 1 (normal forms)", kind: "quiz", date: "2026-12-02", time: "", importance: 2, estimatedMinutes: 60 },
    { title: "Midterm exam", kind: "exam", date: "2026-12-09", time: "18:00", importance: 3, estimatedMinutes: 60 },
  ]);
  assert.equal(imp.body.newClass.code, "CSCI 4310");
  assert.ok(h.toasts().some((t) => /Added 1 class, 2 exam or quiz events/.test(t)));
  assert.ok(h.$$(".classcard .cn").some((e) => e.textContent === "Database Systems"), "the new class card appears");
  h.close();
});

test("unticking 'also add to My Classes' leaves the class out", async () => {
  const api = seed(); api.syllabusPreview = SYLLABUS();
  const h = await open(api);
  await drop(h, "syllabus", makeFile(h, "syllabus.txt", "x"));
  const box = h.$("#syl-newclass");
  box.checked = false;
  await h.click("#syl-go");
  const [imp] = h.api.callsTo("POST", "/api/syllabus/import", true);
  assert.equal(imp.body.newClass, undefined);
  h.close();
});

test("a course that is already a class gets no 'also add' checkbox", async () => {
  const api = seed(); const data = SYLLABUS(); data.classRow.duplicate = true; api.syllabusPreview = data;
  const h = await open(api);
  await drop(h, "syllabus", makeFile(h, "syllabus.txt", "x"));
  assert.equal(h.$("#syl-newclass"), null);
  assert.match(h.$(".modal-body").textContent, /already in My Classes/);
  h.close();
});

test("unticking every item disables the Add button", async () => {
  const api = seed(); api.syllabusPreview = SYLLABUS();
  const h = await open(api);
  await drop(h, "syllabus", makeFile(h, "syllabus.txt", "x"));
  for (const box of h.$$('.syl-row [data-f="pick"]:checked')) {
    box.checked = false; box.dispatchEvent(new h.win.Event("change", { bubbles: true }));
  }
  await h.settle();
  assert.equal(h.$("#syl-go").disabled, true);
  assert.equal(h.text("#syl-go"), "Add 0 items");
  h.close();
});

test("a syllabus the server can't read shows the server's message and no review list", async () => {
  const api = seed(); api.syllabusError = "No dated assignments or exams were found.";
  const h = await open(api);
  await drop(h, "syllabus", makeFile(h, "syllabus.txt", "hello"));
  assert.ok(h.toasts().some((t) => /No dated assignments/.test(t)));
  assert.equal(h.$$(".syl-row").length, 0);
  h.close();
});
