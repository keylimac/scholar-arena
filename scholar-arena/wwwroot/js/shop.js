/* ═══════════════════════════════════════════════════════
   SCHOLAR ARENA — Character Shop tab
   Browse, filter, preview, and unlock companions with coins.
   Unlock/equip are server-verified (balance + ownership).
   No "buy coins" — coins are earned by studying.

   How this plugs into the app: IIFE that registers show() via
   SA.register("shop", show) and leans on window.SA for everything
   shared — SA.chars() for the character catalog, SA.charAsset(id,
   kind) to build image URLs, SA.api for fetches, SA.getProfile/
   setProfile for the cached coins/owned/equipped, SA.toast, and
   SA.setTab.

   The golden rule here is "no fake buttons": the UI never changes
   what you own or your coin balance on its own. Unlock and equip
   both POST to the server, which checks your balance and ownership
   and sends back the authoritative result; we only update the
   screen to match what it says. So if someone edits the page to
   flip a locked card to "owned", the server still refuses.
   ═══════════════════════════════════════════════════════ */
(function () {
  "use strict";
  var SA = window.SA;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = SA.esc;
  // The "Earn coins" cheat-sheet shown in the sidebar and the "how to earn"
  // modal. Purely informational — the real reward numbers live on the server.
  var EARN = [
    ["Complete an assignment", "+50 XP · +25"], ["20 focused study minutes", "+20 XP · +10"],
    ["Finish a 5+ question quiz", "+25 XP · +15"], ["Review 10 flashcards", "+15 XP · +5"],
    ["Meet your weekly study goal", "+100 XP · +50"],
  ];

  // State: prof is the cached game profile (coins/owned/equipped); filter is
  // the all/unlocked/locked toggle; q is the search text; sort is price|name;
  // selId is the character shown in the big preview panel.
  var root, prof = null, filter = "all", q = "", sort = "price", selId = null;
  SA.register("shop", show);

  // On open we pull a fresh profile from the server (the source of truth) and
  // cache it. If that fails we fall back to whatever's cached, or a minimal
  // starter profile that owns just bucky (the ETSU mascot everyone starts with).
  async function show() {
    root = $('.tab[data-tab="shop"]');
    var r = await SA.api("/api/game/profile");
    if (r.ok) { prof = r.data; SA.setProfile(r.data); } else prof = SA.getProfile() || { coins: 0, owned: ["bucky"], equipped: "bucky" };
    if (!selId) selId = prof.equipped || "bucky";
    render();
  }
  function chars() { return SA.chars() || []; }
  function owned(id) { return (prof.owned || []).indexOf(id) >= 0; }

  // The characters to show right now: the full catalog narrowed by the
  // filter toggle and the search box, then sorted. Price sort breaks ties by
  // name so the order is stable.
  function visible() {
    var list = chars().filter(function (c) {
      if (filter === "unlocked" && !owned(c.id)) return false;
      if (filter === "locked" && owned(c.id)) return false;
      if (q && c.name.toLowerCase().indexOf(q.toLowerCase()) < 0) return false;
      return true;
    });
    list.sort(function (a, b) { return sort === "name" ? a.name.localeCompare(b.name) : (a.price - b.price) || a.name.localeCompare(b.name); });
    return list;
  }

  // Full-tab render: header with the live coin balance, the toolbar
  // (filter/search/sort), the grid of character cards, and a sidebar with the
  // preview panel and the "Earn coins" card. Like the other tabs, we build an
  // HTML string and then wire up the controls by id.
  function render() {
    root.innerHTML =
      '<div class="sec-head"><h2>Character Shop</h2><button class="pill" style="pointer-events:none"><span class="coin"></span>' + prof.coins.toLocaleString() + " coins</button></div>" +
      '<div class="toolbar"><div class="seg" id="s-filter">' + seg("all", "All") + seg("unlocked", "Unlocked") + seg("locked", "Locked") + "</div>" +
        '<div class="search2"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg><input id="s-q" placeholder="Search characters…" value="' + esc(q) + '"/></div>' +
        '<select class="selectw" id="s-sort"><option value="price"' + (sort === "price" ? " selected" : "") + '>Sort: Price</option><option value="name"' + (sort === "name" ? " selected" : "") + ">Sort: Name</option></select></div>" +
      '<div class="shop-layout"><div class="shop-grid" id="s-grid">' + visible().map(cardHtml).join("") + "</div>" +
        '<aside class="shop-side"><div class="card previewcard" id="s-preview"></div>' +
          '<div class="card" style="padding:14px;margin-top:16px"><div class="sec-head" style="margin-bottom:10px"><h2 style="font-size:14px">Earn coins</h2></div>' +
          EARN.map(function (e) { return '<div class="earnrow"><span>' + e[0] + '</span><span class="er-r">' + e[1] + "</span></div>"; }).join("") +
          '<button class="btn" id="s-study" style="width:100%;justify-content:center;margin-top:12px">Go study</button></div>' +
          // My Collection tab disabled — "View collection" button removed from the line above:
          //   '<button class="btn ghost" data-goto="collection" style="width:100%;justify-content:center;margin-top:8px">View collection</button>'
        "</aside></div>";
    $("#s-filter").onclick = function (e) { var b = e.target.closest("[data-f]"); if (b) { filter = b.getAttribute("data-f"); render(); } };
    // Typing in search only needs to repaint the grid (not the whole tab), so
    // we rebuild #s-grid in place and re-wire its click handlers.
    $("#s-q").oninput = function () { q = this.value; $("#s-grid").innerHTML = visible().map(cardHtml).join(""); wireGrid(); };
    $("#s-sort").onchange = function () { sort = this.value; render(); };
    $("#s-study").onclick = function () { SA.setTab("tutor"); };
    wireGrid(); renderPreview();
  }
  function seg(k, l) { return '<button data-f="' + k + '"' + (filter === k ? ' class="on"' : "") + ">" + l + "</button>"; }

  // One character card's HTML. The button changes with your relationship to
  // the character: already Equipped (no-op) → owned but not equipped (Equip) →
  // affordable but locked (shows the price) → too expensive (shows how many
  // more coins you need). The thumbnail tries the "previews" art and falls
  // back to the portrait if that image is missing (the onerror swap). Locked
  // characters get a lock overlay.
  function cardHtml(c) {
    var own = owned(c.id), eq = prof.equipped === c.id, afford = prof.coins >= c.price;
    var btn = eq ? '<button class="cardbtn equipped">Equipped</button>'
      : own ? '<button class="cardbtn equip" data-act="equip" data-id="' + c.id + '">Equip</button>'
      : afford ? '<button class="cardbtn buy" data-act="unlock" data-id="' + c.id + '"><img class="pxicon" src="/img/icons/gold-coin.png" alt="" style="width:15px;height:15px;vertical-align:-3px"/> ' + c.price + "</button>"
      : '<button class="cardbtn need" data-act="need" data-id="' + c.id + '">Need ' + (c.price - prof.coins) + " more</button>";
    return '<div class="shopcard' + (own ? "" : " locked") + (selId === c.id ? " sel" : "") + '" data-card="' + c.id + '">' +
      '<div class="thumb"><img src="' + SA.charAsset(c.id, "previews") + '" alt="' + esc(c.name) + '" onerror="this.src=\'' + SA.charAsset(c.id, "portraits") + '\'"/>' +
        (eq ? '<span class="eqbadge">EQUIPPED</span>' : "") +
        (own ? "" : '<div class="lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></div>') + "</div>" +
      '<div class="cbody"><div class="cn">' + esc(c.name) + '</div><div class="tier ' + (c.tier || "") + '">' + (c.tier || "companion") + "</div>" + btn + "</div></div>";
  }
  // Clicking anywhere on a card selects it for the preview panel, EXCEPT when
  // the click landed on the action button — then we run that action and
  // stopPropagation so the card doesn't also get selected.
  function wireGrid() {
    $("#s-grid").querySelectorAll("[data-card]").forEach(function (el) {
      el.onclick = function (e) {
        var b = e.target.closest("[data-act]");
        if (b) { e.stopPropagation(); doAct(b.getAttribute("data-act"), b.getAttribute("data-id")); return; }
        selId = el.getAttribute("data-card"); render();
      };
    });
  }
  // Route a card button to the right handler. "need" (can't afford) opens the
  // how-to-earn-coins modal instead of trying to buy.
  function doAct(act, id) {
    var c = byId(id);
    if (act === "equip") equip(id);
    else if (act === "unlock") confirmUnlock(c);
    else if (act === "need") openEarn();
  }
  function byId(id) { return chars().filter(function (c) { return c.id === id; })[0]; }

  // The big sidebar preview for the selected character, with its own action
  // button mirroring the card's state (Equipped / Equip / Unlock / Need more).
  function renderPreview() {
    var c = byId(selId) || chars()[0]; if (!c) return;
    var own = owned(c.id), eq = prof.equipped === c.id, afford = prof.coins >= c.price;
    var action = eq ? '<button class="btn equipped" style="width:100%;justify-content:center;background:var(--green-soft);color:var(--green)">Equipped</button>'
      : own ? '<button class="btn" id="pv-equip" style="width:100%;justify-content:center;background:var(--navy);color:#fff">Equip</button>'
      : afford ? '<button class="btn" id="pv-unlock" style="width:100%;justify-content:center">Unlock · ' + c.price + ' coins</button>'
      : '<button class="btn need" id="pv-need" style="width:100%;justify-content:center;background:#F0F2F5;color:var(--body)">Need ' + (c.price - prof.coins) + ' more coins</button>';
    $("#s-preview").innerHTML = '<div class="pv"><img src="' + SA.charAsset(c.id, "previews") + '" onerror="this.src=\'' + SA.charAsset(c.id, "portraits") + '\'"/></div>' +
      '<div class="pbody"><div class="pn">' + esc(c.name) + '</div><div class="pr ' + (c.tier || "") + '">' + (c.tier || "companion") + (own ? " · Owned" : " · " + c.price + " coins") + "</div>" + action + "</div>";
    var e1 = $("#pv-equip"); if (e1) e1.onclick = function () { equip(c.id); };
    var u1 = $("#pv-unlock"); if (u1) u1.onclick = function () { confirmUnlock(c); };
    var n1 = $("#pv-need"); if (n1) n1.onclick = openEarn;
  }

  // Equip: tell the server which character to equip. Only if it confirms (and
  // it won't let you equip something you don't own) do we update the local
  // profile and repaint. setProfile also lets other tabs/the header see the
  // change.
  async function equip(id) {
    var r = await SA.api("/api/game/equip", { method: "POST", body: { characterId: id } });
    if (r.ok && r.data.ok) { prof.equipped = id; SA.setProfile({ equipped: id }); SA.toast("Equipped " + byId(id).name + "!", "good"); render(); }
    else SA.toast("Couldn't equip.", "bad");
  }

  // Unlock is a two-step flow: first this confirmation modal (shows the price
  // and your balance before/after), then the actual purchase on Confirm.
  function confirmUnlock(c) {
    var after = prof.coins - c.price;
    var body = '<div class="confirm-pv"><img src="' + SA.charAsset(c.id, "previews") + '" onerror="this.src=\'' + SA.charAsset(c.id, "portraits") + '\'"/></div>' +
      '<div class="balrow"><span>' + esc(c.name) + " (" + (c.tier || "companion") + ")</span><span class=\"priceline\"><span class=\"coin\"></span>" + c.price + "</span></div>" +
      '<div class="balrow"><span>Current balance</span><span>' + prof.coins + " coins</span></div>" +
      '<div class="balrow"><span>Balance after</span><span>' + after + " coins</span></div>";
    var m = modalShell("Unlock " + c.name + "?", body, '<button class="btn ghost" data-cancel>Cancel</button><button class="btn" id="cu-ok">Confirm unlock</button>');
    openModal(m); m.querySelector("[data-cancel]").onclick = closeModal;
    m.querySelector("#cu-ok").onclick = async function () {
      // The real purchase. The server verifies you can afford it and don't
      // already own it, deducts the coins, and returns your NEW balance — we
      // trust r.data.coins rather than subtracting ourselves, so the display
      // can't drift from the server. On success we mark it owned and show the
      // celebration modal. On failure we surface the server's reason
      // (insufficient funds / already owned) and re-sync by reloading.
      this.disabled = true; this.textContent = "Unlocking…";
      var r = await SA.api("/api/game/unlock", { method: "POST", body: { characterId: c.id } });
      if (r.ok && r.data.ok) {
        prof.coins = r.data.coins; (prof.owned = prof.owned || []).push(c.id);
        SA.setProfile({ coins: r.data.coins });
        closeModal(); afterPurchase(c);
      } else {
        var reason = r.data && r.data.reason;
        SA.toast(reason === "insufficient" ? "Need " + (r.data.need) + " more coins." : reason === "owned" ? "Already owned." : "Couldn't unlock.", "bad");
        closeModal(); show();
      }
    };
  }
  // The "Nice! X unlocked!" celebration modal, with the option to equip the
  // new character right away. Either way we close and reload the tab so the
  // grid/preview reflect the new ownership.
  function afterPurchase(c) {
    var body = '<div style="text-align:center"><div class="confirm-pv" style="aspect-ratio:4/3;max-width:260px;margin:0 auto 14px"><img src="' + SA.charAsset(c.id, "previews") + '" onerror="this.src=\'' + SA.charAsset(c.id, "portraits") + '\'"/></div>' +
      '<p style="font-size:15px;font-weight:700;margin:0">' + esc(c.name) + " unlocked!</p></div>";
    var m = modalShell("Nice!", body, '<button class="btn ghost" data-keep>Keep browsing</button><button class="btn" id="ap-equip">Equip now</button>');
    openModal(m); m.querySelector("[data-keep]").onclick = function () { closeModal(); show(); };
    m.querySelector("#ap-equip").onclick = async function () { await equip(c.id); closeModal(); show(); };
  }
  // Shown when the student taps a character they can't afford: a reminder
  // that coins come from studying (never a purchase), with a shortcut to the
  // Study Tutor tab.
  function openEarn() {
    var body = '<p style="margin:0 0 12px;color:var(--body);font-size:13.5px">Coins are earned by doing schoolwork — not bought. Here\'s how:</p>' +
      EARN.map(function (e) { return '<div class="earnrow"><span>' + e[0] + '</span><span class="er-r">' + e[1] + "</span></div>"; }).join("");
    var m = modalShell("How to earn coins", body, '<button class="btn ghost" data-cancel>Close</button><button class="btn" id="earn-go">Go study</button>');
    openModal(m); m.querySelector("[data-cancel]").onclick = closeModal;
    m.querySelector("#earn-go").onclick = function () { closeModal(); SA.setTab("tutor"); };
  }

  // ── modal plumbing (local) ──
  // Same small modal helper as the calendar tab: one overlay at a time,
  // closes on backdrop click or Escape.
  var ov;
  function openModal(node) { closeModal(); ov = document.createElement("div"); ov.className = "ov"; ov.appendChild(node); ov.addEventListener("mousedown", function (e) { if (e.target === ov) closeModal(); }); document.addEventListener("keydown", escC); document.body.appendChild(ov); }
  function escC(e) { if (e.key === "Escape") closeModal(); }
  function closeModal() { if (ov) { ov.remove(); ov = null; } document.removeEventListener("keydown", escC); }
  function modalShell(title, bodyHtml, footHtml) {
    var m = document.createElement("div"); m.className = "modal"; m.style.maxWidth = "440px";
    m.innerHTML = '<div class="modal-head"><h3>' + esc(title) + '</h3><button class="x" data-x><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div class="modal-body">' + bodyHtml + "</div>" + (footHtml ? '<div class="modal-foot">' + footHtml + "</div>" : "");
    m.querySelector("[data-x]").onclick = closeModal; return m;
  }
})();
