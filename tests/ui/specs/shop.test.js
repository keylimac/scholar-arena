"use strict";
// Character Shop tab (js/shop.js): card states, filters/sort, unlock + equip flows.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadPage, WWW } = require("../lib/harness");

const CATALOG = JSON.parse(fs.readFileSync(path.join(WWW, "assets/characters/catalog.json"), "utf8"));
const open = (profile) => loadPage({ hash: "shop", api: { profile } });
const cardBtn = (h, id) => h.$(`[data-card="${id}"] .cardbtn`);

test("shows every catalog character, cheapest first", async () => {
  const h = await open({ coins: 0 });
  const ids = h.$$("#s-grid [data-card]").map((e) => e.getAttribute("data-card"));
  assert.equal(ids.length, CATALOG.length);
  const prices = ids.map((id) => CATALOG.find((c) => c.id === id).price);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  h.close();
});

test("card buttons reflect equipped / owned / affordable / too expensive", async () => {
  const h = await open({ coins: 150, owned: ["bucky", "rigby"], equipped: "bucky" });
  assert.equal(cardBtn(h, "bucky").textContent, "Equipped");
  assert.equal(cardBtn(h, "rigby").textContent, "Equip");
  assert.match(cardBtn(h, "corsair").textContent, /100/);       // 100 ≤ 150
  assert.equal(cardBtn(h, "mason").textContent, "Need 50 more"); // 200 - 150
  assert.ok(h.$('[data-card="mason"]').classList.contains("locked"));
  assert.ok(!h.$('[data-card="rigby"]').classList.contains("locked"));
  h.close();
});

test("having exactly the price is enough to unlock", async () => {
  const h = await open({ coins: 100 });
  assert.match(cardBtn(h, "rigby").textContent, /100/);
  assert.equal(cardBtn(h, "rigby").getAttribute("data-act"), "unlock");
  assert.equal(cardBtn(h, "mason").textContent, "Need 100 more");
  h.close();
});

test("filters (unlocked/locked), search and name sort", async () => {
  const h = await open({ coins: 0, owned: ["bucky", "mason"] });
  await h.click('#s-filter [data-f="unlocked"]');
  assert.deepEqual(h.$$("#s-grid [data-card]").map((e) => e.getAttribute("data-card")).sort(), ["bucky", "mason"]);
  await h.click('#s-filter [data-f="locked"]');
  assert.equal(h.$$("#s-grid [data-card]").length, CATALOG.length - 2);
  await h.click('#s-filter [data-f="all"]');
  await h.type("#s-q", "OWL");
  assert.deepEqual(h.$$("#s-grid [data-card]").map((e) => e.getAttribute("data-card")), ["summit-owl"]);
  await h.type("#s-q", "");
  await h.select("#s-sort", "name");
  const names = h.$$("#s-grid .cn").map((e) => e.textContent);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
  h.close();
});

test("unlock: confirm modal shows before/after balance, then the server's balance is used", async () => {
  const h = await open({ coins: 250, owned: ["bucky"] });
  await h.click(cardBtn(h, "mason"));
  const body = h.text(".modal-body");
  assert.match(body, /Current balance\s*250 coins/);
  assert.match(body, /Balance after\s*50 coins/);
  await h.click("#cu-ok");
  const [call] = h.api.callsTo("POST", "/api/game/unlock");
  assert.deepEqual(call.body, { characterId: "mason" });
  assert.equal(h.text("#coin-bal"), "50");
  assert.match(h.text(".modal-body"), /Mason unlocked!/);
  await h.click("#ap-equip");
  assert.deepEqual(h.api.callsTo("POST", "/api/game/equip")[0].body, { characterId: "mason" });
  assert.equal(cardBtn(h, "mason").textContent, "Equipped");
  h.close();
});

test("unlock refused by the server (insufficient) shows how many coins are missing", async () => {
  const h = await open({ coins: 250 });
  h.api.on("POST", "/api/game/unlock", () => ({ body: { ok: false, reason: "insufficient", need: 30 } }));
  await h.click(cardBtn(h, "mason"));
  await h.click("#cu-ok");
  assert.ok(h.toasts().includes("Need 30 more coins."));
  assert.equal(h.$(".ov"), null);
  h.close();
});

test("'Need N more' opens the how-to-earn guide instead of buying", async () => {
  const h = await open({ coins: 0 });
  await h.click(cardBtn(h, "campus-knight"));
  assert.equal(h.api.callsTo("POST", "/api/game/unlock").length, 0);
  assert.match(h.text(".modal-body"), /Complete an assignment/);
  h.close();
});

test("selecting a card shows it in the preview panel", async () => {
  const h = await open({ coins: 0 });
  await h.click(h.$('[data-card="summit-owl"] .cn'));
  assert.match(h.text("#s-preview"), /Summit Owl/);
  assert.match(h.text("#s-preview"), /200 coins/);
  h.close();
});
