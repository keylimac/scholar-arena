/* ═══════════════════════════════════════════════════════
   SCHOLAR ARENA — My Collection tab
   Owned companions, equip, locked silhouettes (→ shop),
   background selector, and account level progress.
   (Sprite animations wired in the sprite phase.)

   How this plugs into the app: IIFE registered with
   SA.register("collection", show), talking to the app through
   window.SA. A few SA helpers matter specifically here:
     • SA.charAsset(id, kind) builds an image URL like
       /assets/characters/<kind>/<id>.png — kinds we use are
       "portraits", "previews", and "backgrounds".
     • SA.rotDirs is the list of the 8 compass directions, and
       SA.charRotation(id, dir) is the sprite frame for that
       direction — together they drive the hover-spin below.
     • SA.levelBadgeHtml(level, size) renders the level badge.
   Like the shop, equip is server-authoritative: we POST and only
   update the screen if the server says ok.

   Two character kinds to keep straight: a normal companion has a
   transparent portrait, a set of 8 rotation sprite frames, and a
   standalone background, so we can composite and spin it. A
   "concept" character (c.concept === true) only ships a portrait
   plus one baked-in scene preview — no transparent cutout, no
   rotation frames — so anywhere we'd spin or composite, we special-
   case concepts and just show their preview image.
   ═══════════════════════════════════════════════════════ */
(function () {
  "use strict";
  var SA = window.SA;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = SA.esc;

  // State: prof is the cached profile; filter is all/owned/locked; q is the
  // search text; selId is the previewed character; bgId is which owned
  // character's background is composited behind the preview (defaults to the
  // character's own).
  var root, prof = null, filter = "all", q = "", selId = null, bgId = null;
  SA.register("collection", show);

  // On open, pull the authoritative profile (coins/owned/equipped plus level
  // progress: level, into, need, xp). Fall back to the cached profile or a
  // starter one if the fetch fails.
  async function show() {
    root = $('.tab[data-tab="collection"]');
    var r = await SA.api("/api/game/profile");
    if (r.ok) { prof = r.data; SA.setProfile(r.data); } else prof = SA.getProfile() || { coins: 0, owned: ["bucky"], equipped: "bucky", level: 1, into: 0, need: 100, xp: 0 };
    if (!selId) selId = prof.equipped || "bucky";
    bgId = selId;
    render();
  }
  function chars() { return SA.chars() || []; }
  function owned(id) { return (prof.owned || []).indexOf(id) >= 0; }

  function visible() {
    return chars().filter(function (c) {
      if (filter === "owned" && !owned(c.id)) return false;
      if (filter === "locked" && owned(c.id)) return false;
      if (q && c.name.toLowerCase().indexOf(q.toLowerCase()) < 0) return false;
      return true;
    });
  }

  // Full-tab render: header with the "X / Y companions" count, the
  // filter/search toolbar, the grid of cards, and a sidebar holding the
  // preview panel and the level bar. Same build-a-string-then-wire pattern as
  // the other tabs.
  function render() {
    var ownedCount = (prof.owned || []).length, total = chars().length;
    root.innerHTML =
      '<div class="sec-head"><h2>My Collection <span class="coll-count">' + ownedCount + " / " + total + " companions</span></h2>" +
      '<button class="btn" data-goto="shop">Go to shop</button></div>' +
      '<div class="toolbar"><div class="seg" id="co-filter">' + seg("all", "All") + seg("owned", "Owned") + seg("locked", "Locked") + "</div>" +
        '<div class="search2"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg><input id="co-q" placeholder="Find a companion…" value="' + esc(q) + '"/></div></div>' +
      '<div class="shop-layout"><div class="shop-grid" id="co-grid">' + visible().map(cardHtml).join("") + "</div>" +
        '<aside><div class="card previewcard" id="co-preview"></div><div class="card lvlbar" id="co-lvl"></div></aside></div>';
    $("#co-filter").onclick = function (e) { var b = e.target.closest("[data-f]"); if (b) { filter = b.getAttribute("data-f"); render(); } };
    $("#co-q").oninput = function () { q = this.value; $("#co-grid").innerHTML = visible().map(cardHtml).join(""); wireGrid(); };
    wireGrid(); renderPreview(); renderLevel();
  }
  function seg(k, l) { return '<button data-f="' + k + '"' + (filter === k ? ' class="on"' : "") + ">" + l + "</button>"; }

  // One grid card. Owned characters show their name, tier, and an Equip (or
  // Equipped) button and use their nicer "previews" art; locked ones are
  // teased as "???" with a lock, a grayed portrait, and a "View in shop"
  // button. The onerror on the image falls back to the portrait if the
  // chosen art is missing.
  function cardHtml(c) {
    var own = owned(c.id), eq = prof.equipped === c.id;
    var btn = eq ? '<button class="cardbtn equipped">Equipped</button>'
      : own ? '<button class="cardbtn equip" data-act="equip" data-id="' + c.id + '">Equip</button>'
      : '<button class="cardbtn need" data-act="shop" data-id="' + c.id + '">View in shop</button>';
    return '<div class="shopcard' + (own ? "" : " locked") + (selId === c.id ? " sel" : "") + '" data-card="' + c.id + '">' +
      '<div class="thumb"><img src="' + SA.charAsset(c.id, own ? "previews" : "portraits") + '" alt="' + esc(c.name) + '" onerror="this.src=\'' + SA.charAsset(c.id, "portraits") + '\'"/>' +
        (eq ? '<span class="eqbadge">EQUIPPED</span>' : "") +
        (own ? "" : '<div class="lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></div>') + "</div>" +
      '<div class="cbody"><div class="cn">' + (own ? esc(c.name) : "???") + '</div><div class="tier ' + (c.tier || "") + '">' + (own ? (c.tier || "companion") : "Locked") + "</div>" + btn + "</div></div>";
  }
  // Wire each card: the action button either equips or jumps to the shop
  // (stopPropagation so it doesn't also select the card); clicking elsewhere
  // selects the card for the preview and resets its background to its own.
  // We attach the hover-spin only to owned, non-concept characters, since
  // concepts have no rotation frames to cycle through.
  function wireGrid() {
    $("#co-grid").querySelectorAll("[data-card]").forEach(function (el) {
      el.onclick = function (e) {
        var b = e.target.closest("[data-act]");
        if (b) { e.stopPropagation(); var act = b.getAttribute("data-act"); if (act === "equip") equip(b.getAttribute("data-id")); else SA.setTab("shop"); return; }
        selId = el.getAttribute("data-card"); bgId = selId; render();
      };
      var cid = el.getAttribute("data-card");
      if (owned(cid) && !(byId(cid) || {}).concept) attachSpin(el);
    });
  }

  // Hover an unlocked companion → it spins slowly through all 8 directions
  // (its idle rotation frames), composited over that companion's own
  // background, so it looks like the character is turning in place.
  //
  // How it works: on hover we start an interval that swaps the thumbnail's
  // <img> src through SA.charRotation(id, dir) for each of the 8 directions in
  // SA.rotDirs, stepping once every 260ms and wrapping with the modulo. We
  // also drop the character's background behind it via a CSS background-image.
  // On mouse-leave we stop the interval, clear the background, and restore the
  // original image. We stash `orig` (the resting image) and preload the 8
  // frames + background up front so the first spin doesn't flicker while
  // images load. The `if (timer) return` guard stops a second mouseenter from
  // starting a duplicate interval.
  //
  // Only called for owned, non-concept characters — concept characters have no
  // rotation frames, so there's nothing to cycle through (that skip happens in
  // wireGrid, not here).
  function attachSpin(el) {
    var id = el.getAttribute("data-card"), thumb = el.querySelector(".thumb"), img = thumb && thumb.querySelector("img");
    if (!img) return;
    var dirs = SA.rotDirs;
    dirs.forEach(function (d) { var im = new Image(); im.src = SA.charRotation(id, d); }); // preload frames
    var bg = new Image(); bg.src = SA.charAsset(id, "backgrounds"); // preload background
    var orig = img.getAttribute("src"), timer = null, i = 0;
    el.addEventListener("mouseenter", function () {
      if (timer) return;
      el.classList.add("spinning");
      thumb.style.backgroundImage = "url('" + SA.charAsset(id, "backgrounds") + "')";
      i = 0; img.src = SA.charRotation(id, dirs[0]);
      timer = setInterval(function () { i = (i + 1) % dirs.length; img.src = SA.charRotation(id, dirs[i]); }, 260);
    });
    el.addEventListener("mouseleave", function () {
      if (timer) { clearInterval(timer); timer = null; }
      el.classList.remove("spinning"); thumb.style.backgroundImage = ""; img.src = orig;
    });
  }

  // The big sidebar preview. Two very different shapes depending on ownership:
  // locked characters get a teaser with a grayed portrait and a shop link;
  // owned characters get the full composite + background selector (below).
  function renderPreview() {
    var c = byId(selId) || chars()[0]; if (!c) return;
    var own = owned(c.id), eq = prof.equipped === c.id;
    if (!own) {
      $("#co-preview").innerHTML = '<div class="pv"><img src="' + SA.charAsset(c.id, "portraits") + '" style="filter:grayscale(1) brightness(.6)"/></div>' +
        '<div class="pbody"><div class="pn">Locked companion</div><div class="pr">Unlock in the shop for ' + c.price + ' coins</div>' +
        '<button class="btn" id="pv-shop" style="width:100%;justify-content:center">View in shop</button></div>';
      $("#pv-shop").onclick = function () { SA.setTab("shop"); };
      return;
    }
    // owned → composite portrait over a chosen (owned) background + background
    // selector. concept characters ship a baked-in scene preview, so we show
    // that directly instead of compositing.
    //
    // The background selector only offers backgrounds from owned, non-concept
    // characters (concepts don't have standalone backgrounds), and only shows
    // up when you own more than one such character. Picking a thumbnail sets
    // bgId and re-renders the preview; "Reset background" (shown only when
    // you've strayed from the character's own) sets bgId back to c.id.
    var ownedBgs = chars().filter(function (x) { return owned(x.id) && !x.concept; });
    var pvHtml = c.concept
      ? '<div class="pv"><img src="' + SA.charAsset(c.id, "previews") + '" onerror="this.src=\'' + SA.charAsset(c.id, "portraits") + '\'"/></div>'
      : '<div class="pv overlay"><img class="bg" src="' + SA.charAsset(bgId || c.id, "backgrounds") + '" onerror="this.style.display=\'none\'"/><img class="hero" src="' + SA.charAsset(c.id, "portraits") + '"/></div>';
    $("#co-preview").innerHTML = pvHtml +
      '<div class="pbody"><div class="pn">' + esc(c.name) + '</div><div class="pr ' + (c.tier || "") + '">' + (c.tier || "companion") + (eq ? " · Equipped" : "") + "</div>" +
      (ownedBgs.length > 1 ? '<div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:5px">BACKGROUND</div><div class="bg-thumbs" id="co-bgs">' +
        ownedBgs.map(function (x) { return '<img src="' + SA.charAsset(x.id, "backgrounds") + '" data-bg="' + x.id + '" class="' + ((bgId || c.id) === x.id ? "on" : "") + '" title="' + esc(x.name) + '"/>'; }).join("") + "</div>" : "") +
      (eq ? '<button class="btn equipped" style="width:100%;justify-content:center;background:var(--green-soft);color:var(--green)">Equipped</button>'
          : '<button class="btn" id="pv-equip" style="width:100%;justify-content:center;background:var(--navy);color:#fff">Equip</button>') +
      (ownedBgs.length > 1 && (bgId && bgId !== c.id) ? '<button class="btn ghost" id="pv-reset" style="width:100%;justify-content:center;margin-top:8px">Reset background</button>' : "") +
      "</div>";
    var bgs = $("#co-bgs"); if (bgs) bgs.onclick = function (e) { var im = e.target.closest("[data-bg]"); if (im) { bgId = im.getAttribute("data-bg"); renderPreview(); } };
    var e1 = $("#pv-equip"); if (e1) e1.onclick = function () { equip(c.id); };
    var rb = $("#pv-reset"); if (rb) rb.onclick = function () { bgId = c.id; renderPreview(); };
  }
  // The account level bar. prof.into is XP earned toward the current level and
  // prof.need is how much that level needs, so into/need is the fill percent.
  // prof.xp is lifetime XP. All of these come from the server-side profile.
  function renderLevel() {
    var pct = prof.need ? Math.round(prof.into / prof.need * 100) : 0;
    $("#co-lvl").innerHTML = '<div class="lvl-row">' + SA.levelBadgeHtml(prof.level, 58) +
      '<div style="flex:1"><div class="lt"><b>Level ' + prof.level + '</b><span>' + prof.into + " / " + prof.need + ' XP</span></div>' +
      '<div class="track"><i style="width:' + Math.min(100, pct) + '%"></i></div></div></div>' +
      '<div style="font-size:11.5px;color:var(--muted);margin-top:8px">' + (prof.xp || 0).toLocaleString() + " total XP earned · +25 coins per level</div>";
  }

  // Equip, server-authoritative (same as the shop): POST, and only update the
  // cached profile + repaint if the server confirms. If we're equipping the
  // character that's currently previewed, snap its background back to its own.
  async function equip(id) {
    var r = await SA.api("/api/game/equip", { method: "POST", body: { characterId: id } });
    if (r.ok && r.data.ok) { prof.equipped = id; SA.setProfile({ equipped: id }); SA.toast("Equipped " + byId(id).name + "!", "good"); if (selId === id) bgId = id; render(); }
    else SA.toast("Couldn't equip.", "bad");
  }
  function byId(id) { return chars().filter(function (c) { return c.id === id; })[0]; }
})();
