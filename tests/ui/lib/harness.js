"use strict";
// Loads a real page from wwwroot into jsdom, runs its real <script> files in
// order, and wires in the FakeApi as window.fetch. The clock is frozen so date
// logic (due chips, calendar, planner) is deterministic.
process.env.TZ = "UTC";

const fs = require("node:fs");
const path = require("node:path");
const { JSDOM, VirtualConsole } = require("jsdom");
const { FakeApi } = require("./fake-api");

const WWW = path.resolve(__dirname, "../../../wwwroot");
const DEFAULT_NOW = "2026-11-25T10:30:00"; // a Wednesday

// jsdom can't actually leave a page, and its "not implemented: navigation" error
// doesn't say where the page tried to go. Record the target URL of every
// location.href / assign / replace so tests can check it (e.g. that the reset
// token is handed to reset-password.html). Best effort: if jsdom's internals
// change, `navigatedTo` stays empty and `navigations` still counts attempts.
try {
  const LocationImpl = require("jsdom/lib/jsdom/living/window/Location-impl.js").implementation;
  const { serializeURL } = require("whatwg-url");
  const original = LocationImpl.prototype._locationObjectNavigate;
  LocationImpl.prototype._locationObjectNavigate = function (url, opts) {
    const win = this._relevantDocument && this._relevantDocument._defaultView;
    if (win && Array.isArray(win.__navigatedTo)) win.__navigatedTo.push(serializeURL(url));
    return original.call(this, url, opts);
  };
} catch (_) { /* navigation targets just won't be recorded */ }

function freezeClock(win, isoLocal) {
  const RealDate = win.Date;
  const fixed = new RealDate(isoLocal).getTime();
  class FrozenDate extends RealDate {
    constructor(...args) { if (args.length === 0) super(fixed); else super(...args); }
    static now() { return fixed; }
  }
  win.Date = FrozenDate;
}

/**
 * Boot a page.
 * @param {object} o
 * @param {string} [o.page="index.html"]
 * @param {string} [o.hash] e.g. "assignments"
 * @param {string} [o.search] e.g. "?token=..."
 * @param {object|FakeApi} [o.api] seed for FakeApi, or a ready FakeApi
 * @param {string} [o.now] local ISO date-time to freeze the clock at
 * @param {boolean} [o.confirm=true] what window.confirm() returns
 */
async function loadPage(o = {}) {
  const page = o.page || "index.html";
  const api = o.api instanceof FakeApi ? o.api : new FakeApi(o.api || {});
  const html = fs.readFileSync(path.join(WWW, page), "utf8");
  const navigations = [];
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => {
    if (/navigation/i.test(e.message)) navigations.push(e.message);
    else errors.push(e);
  });
  vc.on("error", (...args) => errors.push(args.join(" ")));

  const dom = new JSDOM(html, {
    url: "http://localhost/" + page + (o.search || "") + (o.hash ? "#" + o.hash : ""),
    runScripts: "outside-only",
    pretendToBeVisual: true,
    virtualConsole: vc,
  });
  const win = dom.window;
  const navigatedTo = [];
  win.__navigatedTo = navigatedTo;
  freezeClock(win, o.now || DEFAULT_NOW);
  win.fetch = api.fetch;
  win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
  let confirmAnswer = o.confirm === undefined ? true : o.confirm;
  const confirms = [];
  win.confirm = (msg) => { confirms.push(msg); return confirmAnswer; };
  win.HTMLElement.prototype.scrollIntoView = function () {};

  // Capture file pickers (classes.js creates <input type=file> and clicks it).
  const filePickers = [];
  const realClick = win.HTMLElement.prototype.click;
  win.HTMLInputElement.prototype.click = function () {
    if (this.type === "file") { filePickers.push(this); return; }
    return realClick.call(this);
  };

  // Run the page's real scripts in document order (commented-out tags are skipped
  // automatically because they aren't elements).
  const scripts = [...win.document.querySelectorAll("script[src]")].map((s) => s.getAttribute("src"));
  for (const src of scripts) {
    const file = path.join(WWW, src.replace(/^\//, "").replace(/[?#].*$/, "")); // drop ?v= cache-busters
    win.eval(fs.readFileSync(file, "utf8") + "\n//# sourceURL=" + src);
  }
  await settle();

  const h = {
    dom, win, doc: win.document, api, navigations, navigatedTo, errors, confirms, filePickers, scripts,
    $: (sel, root) => (root || win.document).querySelector(sel),
    $$: (sel, root) => [...(root || win.document).querySelectorAll(sel)],
    setConfirm(v) { confirmAnswer = v; },
    text: (sel) => { const el = win.document.querySelector(sel); return el ? el.textContent.replace(/\s+/g, " ").trim() : null; },
    toasts: () => [...win.document.querySelectorAll("#toasts .toast")].map((t) => t.textContent),
    async click(selOrEl) {
      const el = typeof selOrEl === "string" ? win.document.querySelector(selOrEl) : selOrEl;
      if (!el) throw new Error("click: no element for " + selOrEl);
      el.click(); await settle(); return el;
    },
    async type(selOrEl, value, evt = "input") {
      const el = typeof selOrEl === "string" ? win.document.querySelector(selOrEl) : selOrEl;
      if (!el) throw new Error("type: no element for " + selOrEl);
      el.value = value;
      el.dispatchEvent(new win.Event(evt, { bubbles: true }));
      await settle(); return el;
    },
    async select(sel, value) { return h.type(sel, value, "change"); },
    async submit(sel) {
      const f = win.document.querySelector(sel);
      f.dispatchEvent(new win.Event("submit", { bubbles: true, cancelable: true }));
      await settle();
    },
    async goto(tab) { win.SA.setTab(tab); await settle(); },
    settle,
    close() { win.close(); },
  };
  return h;
}

// Let pending promises and zero-delay timers run. The fake API resolves
// synchronously, so a few event-loop turns are enough for any UI flow.
async function settle(turns = 8) {
  for (let i = 0; i < turns; i++) await new Promise((r) => setImmediate(r));
}

module.exports = { loadPage, FakeApi, WWW, DEFAULT_NOW };
