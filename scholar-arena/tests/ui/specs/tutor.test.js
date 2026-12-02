"use strict";
// Study Tutor tab (js/tutor.js): AI chat, save-to-notes, practice quiz scoring
// and reward claim, flashcards review reward. The AI endpoints are faked.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadPage } = require("../lib/harness");

const seed = () => ({ classes: [{ id: "c1", name: "Biology", notes: [] }, { id: "c2", name: "Old", archived: true }] });
async function open(api = seed()) {
  const h = await loadPage({ hash: "tutor", api });
  h.api.on("POST", "/api/academics/scholar", (req) => ({ body: { reply: "Answer to: " + req.body.message, via: "api" } }));
  return h;
}
const QUESTIONS = [
  { q: "2+2?", options: ["3", "4", "5", "6"], answer: 1, why: "Basic addition." },
  { q: "Capital of TN?", options: ["Memphis", "Knoxville", "Nashville", "Johnson City"], answer: 2, why: "Nashville is the capital." },
  { q: "H2O is?", options: ["Water", "Salt", "Air", "Fire"], answer: 0, why: "Two hydrogens, one oxygen." },
  { q: "Largest planet?", options: ["Mars", "Earth", "Jupiter", "Venus"], answer: 2, why: "Jupiter." },
  { q: "Opposite of hot?", options: ["Warm", "Cold", "Mild", "Damp"], answer: 1, why: "Cold." },
];

test("class picker lists only active classes", async () => {
  const h = await open();
  assert.deepEqual(h.$$("#t-class option").map((o) => o.textContent), ["General study", "Biology"]);
  h.close();
});

test("chat sends the message, prior turns as history, and the selected class", async () => {
  const h = await open();
  await h.select("#t-class", "Biology");
  await h.type("#t-msg", "What is ATP?");
  await h.click("#t-send");
  await h.type("#t-msg", "Give an example");
  await h.click("#t-send");
  const calls = h.api.callsTo("POST", "/api/academics/scholar");
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].body, { message: "What is ATP?", history: [], class: "Biology", target: "hq" });
  assert.deepEqual(calls[1].body.history, [
    { role: "user", content: "What is ATP?" },
    { role: "assistant", content: "Answer to: What is ATP?" },
  ]);
  const msgs = h.$$("#t-chat .msg").map((m) => m.firstChild.textContent);
  assert.deepEqual(msgs, ["What is ATP?", "Answer to: What is ATP?", "Give an example", "Answer to: Give an example"]);
  h.close();
});

test("empty messages are not sent; tutor errors are shown in the chat", async () => {
  const h = await open();
  await h.type("#t-msg", "   ");
  await h.click("#t-send");
  assert.equal(h.api.callsTo("POST", "/api/academics/scholar").length, 0);
  h.api.on("POST", "/api/academics/scholar", () => ({ status: 502, body: { error: "SCHOLAR failed: no key" } }));
  await h.type("#t-msg", "hello");
  await h.click("#t-send");
  assert.match(h.text("#t-chat"), /Tutor unavailable: SCHOLAR failed: no key/);
  h.close();
});

test("save-to-notes needs a class, then PUTs the class with the new note", async () => {
  const h = await open();
  await h.type("#t-msg", "Explain osmosis");
  await h.click("#t-send");
  await h.click("#t-chat [data-save]");
  assert.ok(h.toasts().includes("Pick a class first to save notes."));
  await h.select("#t-class", "Biology");
  await h.click("#t-chat [data-save]");
  const [call] = h.api.callsTo("PUT", "/api/classes/c1");
  assert.deepEqual(call.body.notes, [{ id: "", title: "Tutor: Answer to: Explain osmosis", body: "Answer to: Explain osmosis" }]);
  assert.ok(h.toasts().includes("Saved to Biology notes."));
  h.close();
});

test("quiz: generate → answer → check shows why → finish scores and claims the reward", async () => {
  const h = await open();
  h.api.on("POST", "/api/academics/gen-quiz", () => ({ body: { questions: QUESTIONS } }));
  h.api.on("POST", "/api/study/quiz-done", () => ({ body: { reward: { awarded: true, xp: 25, coins: 15, oldLevel: 1, newLevel: 1 }, profile: { coins: 15, xp: 25, level: 1, into: 25, need: 100 } } }));
  await h.click('#t-modes [data-m="quiz"]');
  await h.type("#qz-topic", "Mixed");
  await h.select("#qz-count", "5");
  await h.select("#qz-diff", "hard");
  await h.click("#qz-start");
  assert.deepEqual(h.api.callsTo("POST", "/api/academics/gen-quiz")[0].body, { subject: "Mixed", count: 5, difficulty: "hard" });
  const picks = [1, 0, 0, 2, 1]; // right, wrong, right, right, right → 4/5
  for (let i = 0; i < picks.length; i++) {
    assert.match(h.text(".qnum"), new RegExp(`Question ${i + 1} of 5`));
    assert.equal(h.$("#q-check").disabled, true, "can't check before picking");
    await h.click(`[data-opt="${picks[i]}"]`);
    await h.click("#q-check");
    assert.match(h.text(".qfeed"), new RegExp(QUESTIONS[i].why.replace(".", "\\.")));
    assert.match(h.text(".qfeed"), picks[i] === QUESTIONS[i].answer ? /Correct!/ : /Not quite\./);
    await h.click(i < picks.length - 1 ? "#q-next" : "#q-finish");
  }
  assert.match(h.text(".results .score"), /^4\s*\/ 5/);
  const [done] = h.api.callsTo("POST", "/api/study/quiz-done");
  assert.equal(done.body.questionCount, 5);
  assert.ok(done.body.refId, "quiz carries a refId so the server can dedupe");
  assert.equal(h.text("#coin-bal"), "15");
  h.close();
});

test("quiz generation failure explains the missing AI key and re-enables Start", async () => {
  const h = await open();
  h.api.on("POST", "/api/academics/gen-quiz", () => ({ status: 502, body: { error: "quiz-gen failed" } }));
  await h.click('#t-modes [data-m="quiz"]');
  await h.click("#qz-start");
  assert.ok(h.toasts().some((t) => /ANTHROPIC_API_KEY/.test(t)));
  assert.equal(h.$("#qz-start").disabled, false);
  h.close();
});

test("flashcards: flip, loop the deck, and claim the review reward exactly once at 10 cards", async () => {
  const h = await open();
  const cards = [{ q: "Q1", a: "A1" }, { q: "Q2", a: "A2" }, { q: "Q3", a: "A3" }];
  h.api.on("POST", "/api/academics/gen-deck", () => ({ body: { cards } }));
  h.api.on("POST", "/api/study/flashcards-done", () => ({ body: { reward: { awarded: true, xp: 15, coins: 5, oldLevel: 1, newLevel: 1 } } }));
  await h.click('#t-modes [data-m="flash"]');
  await h.type("#fc-topic", "Cells");
  await h.click("#fc-gen");
  assert.deepEqual(h.api.callsTo("POST", "/api/academics/gen-deck")[0].body, { subject: "Cells", count: 10 });
  assert.match(h.text(".fc-face"), /Q1/);
  assert.equal(h.$(".fc-face.answer"), null);
  for (let i = 0; i < 12; i++) {
    await h.click("#fc-flip");
    assert.equal(h.$(".fc-face.answer").textContent, cards[i % 3].a);
    await h.click(i % 2 ? "#fc-got" : "#fc-again");
  }
  const claims = h.api.callsTo("POST", "/api/study/flashcards-done");
  assert.equal(claims.length, 1, "reward claimed once, not on every card after 10");
  assert.equal(claims[0].body.reviewed, 10);
  h.close();
});
