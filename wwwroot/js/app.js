/* ═══════════════════════════════════════════════════════
   SCHOLAR ARENA — app shell
   Auth gate, live economy (coins/XP/level), router, profile
   menu, coin-history + scholar-progress popovers, companion.
   The study planner, assignments, calendar, and other tabs use backend APIs.
   ═══════════════════════════════════════════════════════ */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // User details come from /api/auth/me, verified using an HttpOnly cookie.
  var user = { name: "Student", email: "" };

  // ── module-wide state ──
  // `profile` holds the live economy data (coins/XP/level) the server owns — we never
  // compute rewards here, we just mirror what the backend hands back. CHARS/BYID are the
  // character catalog (loaded once in boot) so any tab can look up a companion by id.
  var app = $("#app");
  var profile = null, CHARS = [], BYID = {};
  var CBASE = "/assets/characters";
  var ICON = "/img/icons/"; // pixel-art UI icons (coin, clock, chart, …)
  function icon(name, cls) { return '<img class="pxicon ' + (cls || "") + '" src="' + ICON + name + '.png" alt=""/>'; }
  // Evolving level badges (1–50): bronze/silver/gold/royal/legendary by tens; cap at 50.
  function levelBadge(lv) {
    var n = Math.max(1, Math.min(50, lv || 1));
    var tier = n <= 10 ? "bronze" : n <= 20 ? "silver" : n <= 30 ? "gold" : n <= 40 ? "royal" : "legendary";
    return "/img/levels/level-" + (n < 10 ? "0" : "") + n + "-" + tier + ".png";
  }
  // Badge image with the level number overlaid (retro font), sized to px.
  function levelBadgeHtml(lv, px) {
    var num = Math.max(1, Math.min(99, lv || 1));
    return '<span class="lvlbadge" style="width:' + px + 'px;height:' + px + 'px">' +
      '<img src="' + levelBadge(lv) + '" alt=""/>' +
      '<span class="lvlbadge-n" style="font-size:' + Math.round(px * 0.3) + 'px">' + num + '</span></span>';
  }
  var renderers = { dashboard: function () { renderUpcoming(); } }; // tab name -> render fn (tab modules add theirs)

  // Auth cookie is automatically sent to same-origin /api endpoints. Mutations
  // include a CSRF-resistant non-simple header; identity is never client-provided.
  async function api(path, opts) {
    opts = opts || {};
    var method = (opts.method || "GET").toUpperCase();
    opts.headers = Object.assign({}, opts.headers || {});
    if (method !== "GET" && method !== "HEAD") opts.headers["X-SA-Request"] = "1";
    if (opts.body && typeof opts.body !== "string") {
      opts.headers["content-type"] = "application/json";
      opts.body = JSON.stringify(opts.body);
    }
    var r = await fetch(path, opts);
    if (r.status === 401 && path !== "/api/auth/me") { location.replace("/login.html"); }
    var j = null; try { j = await r.json(); } catch (_) {}
    return { ok: r.ok, status: r.status, data: j };
  }

  // ── toast ──
  // Little pop-up message in the corner. `kind` picks the color ("good", "bad", "gold", …).
  // It fades itself out after a couple seconds, so callers just fire and forget.
  function toast(msg, kind) {
    var el = document.createElement("div");
    el.className = "toast " + (kind || "");
    el.textContent = msg;
    $("#toasts").appendChild(el);
    setTimeout(function () { el.style.opacity = "0"; el.style.transition = "opacity .3s"; setTimeout(function () { el.remove(); }, 320); }, 2600);
  }

  // ── helpers ──
  function initials(name) {
    return (name || "S").trim().split(/\s+/).slice(0, 2).map(function (w) { return w[0] || ""; }).join("").toUpperCase() || "S";
  }
  // Build the URL for a character image. `kind` is the folder: "portraits", "backgrounds", etc.
  function charAsset(id, kind) { return CBASE + "/" + kind + "/" + id + ".png"; }
  // 8-direction idle rotation frames (clockwise), used for the hover "spin" on owned companions
  var ROT_DIRS = ["south", "south-west", "west", "north-west", "north", "north-east", "east", "south-east"];
  function charRotation(id, dir) { return CBASE + "/sprites/" + id + "/rotations/" + dir + ".png"; }
  // Escape user text before dropping it into an HTML string. We build a lot of markup by
  // hand with string concatenation, so ALWAYS run anything a student typed (titles, names,
  // notes…) through esc() first — otherwise a stray "<" could break the page or inject HTML.
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }); }

  // ── render: topbar economy ──
  // Repaint the coins / level / XP-bar in the top bar from the current `profile`.
  // Call this whenever the profile changes (e.g. after a reward) so the UI stays in sync.
  // The XP bar fills by profile.into / profile.need (progress within the current level).
  function renderEconomy() {
    $("#coin-bal").textContent = profile.coins.toLocaleString();
    $("#lvl-num").textContent = "Level " + profile.level;
    var lb = $("#lvl-badge"); if (lb) { lb.innerHTML = levelBadgeHtml(profile.level, 34); lb.title = "Level " + profile.level; }
    var pct = profile.need > 0 ? Math.round((profile.into / profile.need) * 100) : 0;
    $("#xp-fill").style.width = Math.max(0, Math.min(100, pct)) + "%";
  }

  // Draw the "Your Companion" card on the dashboard: the currently equipped character
  // (defaults to "bucky" if none set) with its background + portrait. The onerror on the
  // background hides it gracefully if that character has no background image.
  function renderCompanion() {
    var id = profile.equipped || "bucky";
    var c = BYID[id] || { name: id, tier: "" };
    $("#companion").innerHTML =
      '<div class="sec-head" style="justify-content:center"><h2>Your Companion</h2></div>' +
      '<div class="stage">' +
      '<img class="bg" src="' + charAsset(id, "backgrounds") + '" alt="" onerror="this.style.display=\'none\'"/>' +
      '<img class="hero" src="' + charAsset(id, "portraits") + '" alt="' + esc(c.name) + '"/></div>' +
      '<div class="nm">' + esc(c.name) + '</div><div class="rl">' + esc(c.tier || "companion") + '</div>';
      // My Collection tab disabled — was appended to the string above:
      //   + '<button class="btn ghost" data-goto="collection" style="margin-top:14px">View in collection</button>'
  }

  // Build the dashboard home: greeting + the four stat cards (level, XP, coins, companions
  // owned) + the companion card. Everything here is read from `profile`, so it reflects
  // whatever the server last told us.
  function renderDashboard() {
    $("#dash-name").textContent = (user.name || "Scholar").split(" ")[0];
    var owned = (profile.owned || []).length, total = CHARS.length || 16;
    var stats = [
      [levelBadgeHtml(profile.level, 46), "Level " + profile.level, "Scholar level"],
      ['<img src="' + ICON + 'progress-chart.png" alt=""/>', profile.xp.toLocaleString(), "Total XP"],
      ['<img src="' + ICON + 'gold-coin.png" alt=""/>', profile.coins.toLocaleString(), "Coins"],
      ['<img src="' + ICON + 'classmates.png" alt=""/>', owned + " / " + total, "Companions"],
    ];
    $("#dash-stats").innerHTML = stats.map(function (s) {
      return '<div class="card stat"><div class="ic pix">' + s[0] + '</div><div><div class="big">' + s[1] + '</div><div class="lbl">' + s[2] + '</div></div></div>';
    }).join("");
    renderCompanion();
  }

  // ── dashboard: "Coming up" ──
  // Pulls the aggregated DashboardViewModel from GET /api/dashboard (classes, assignments
  // and study sessions from their stores, already sorted server-side) and draws three
  // columns plus a summary line. We send the browser's local time because the server
  // doesn't know the student's time zone. Re-fetched each time the Dashboard tab opens.
  var upcomingSeq = 0;
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function localNowIso() { var d = new Date(); return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) + "T" + pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
  function fmtClock(t) { if (!t) return ""; var p = t.split(":"); var h = +p[0], ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; return h + ":" + p[1] + " " + ap; }
  function fmtDay(iso, today) {
    if (iso === today) return "Today";
    var d = new Date(iso + "T00:00:00"), t = new Date(today + "T00:00:00");
    var diff = Math.round((d - t) / 86400000);
    if (diff === 1) return "Tomorrow";
    if (diff === -1) return "Yesterday";
    return d.toLocaleDateString("en-US", diff > 1 && diff < 7 ? { weekday: "short" } : { month: "short", day: "numeric" });
  }
  function dueLabel(a, today) {
    if (a.overdue) return a.daysUntilDue < 0 ? "Overdue · " + fmtDay(a.due, today) : "Overdue · " + fmtClock(a.dueTime);
    return "Due " + fmtDay(a.due, today) + (a.dueTime ? " " + fmtClock(a.dueTime) : "");
  }
  function upRow(color, title, sub, when, extraCls, goto) {
    return '<button class="up-row ' + (extraCls || "") + '" data-goto="' + goto + '">' +
      '<span class="dot" style="background:' + esc(color || "var(--line-2)") + '"></span>' +
      '<span class="ut"><b>' + esc(title) + "</b>" + (sub ? "<span>" + esc(sub) + "</span>" : "") + "</span>" +
      '<span class="uw">' + esc(when) + "</span></button>";
  }
  function upCol(title, count, rows, emptyMsg, goto, label) {
    return '<div class="up-col"><div class="up-head"><h3>' + title + ' <span class="tag">' + count + "</span></h3>" +
      '<button class="linkbtn" data-goto="' + goto + '">' + label + "</button></div>" +
      (rows.length ? rows.join("") : '<div class="up-empty">' + emptyMsg + "</div>") + "</div>";
  }
  async function renderUpcoming() {
    var box = $("#dash-upcoming"); if (!box) return;
    var seq = ++upcomingSeq;
    if (!box.innerHTML) box.innerHTML = '<div class="up-empty">Loading what\'s coming up…</div>';
    var r = await api("/api/dashboard?days=7&localNow=" + encodeURIComponent(localNowIso()));
    if (seq !== upcomingSeq) return; // a newer render started while we waited
    if (!r.ok || !r.data) {
      box.innerHTML = '<div class="up-empty">' + (r.status === 503 ? "Storage offline — start MongoDB to see your upcoming work." : "Couldn't load your upcoming work.") + "</div>";
      return;
    }
    var vm = r.data, today = vm.today, s = vm.summary || {}, LIMIT = 6;
    var bits = [];
    bits.push(s.classesToday + " class" + (s.classesToday === 1 ? "" : "es") + " left today");
    bits.push(s.assignmentsDueThisRange + " assignment" + (s.assignmentsDueThisRange === 1 ? "" : "s") + " due this week");
    if (s.overdueAssignments) bits.push('<span class="up-bad">' + s.overdueAssignments + " overdue</span>");
    bits.push(s.studySessionsPlanned + " study session" + (s.studySessionsPlanned === 1 ? "" : "s") + (s.studyMinutesPlanned ? " (" + Math.round(s.studyMinutesPlanned / 6) / 10 + " h)" : ""));

    var classes = (vm.classes || []).slice(0, LIMIT).map(function (c) {
      var when = fmtDay(c.date, today) + (c.start ? " " + fmtClock(c.start) : "");
      return upRow(c.color, c.name, [c.code, c.location].filter(Boolean).join(" · "), c.inProgress ? "Now" : when, c.inProgress ? "now" : "", "classes");
    });
    var work = (vm.assignments || []).slice(0, LIMIT).map(function (a) {
      var sub = a.class + (a.subtasksTotal ? (a.class ? " · " : "") + a.subtasksDone + "/" + a.subtasksTotal + " steps" : "");
      return upRow(a.color, a.title, sub, dueLabel(a, today), a.overdue ? "late" : "", "assignments");
    });
    var study = (vm.studySessions || []).slice(0, LIMIT).map(function (x) {
      var when = fmtDay(x.date, today) + (x.start ? " " + fmtClock(x.start) : "");
      return upRow(x.color || "#2FA36B", x.title, x.class + (x.minutes ? (x.class ? " · " : "") + x.minutes + " min" : ""), when, "", "planner");
    });
    box.innerHTML =
      '<div class="sec-head"><h2>Coming up</h2><span class="up-sum">' + bits.join(" · ") + "</span></div>" +
      '<div class="up-cols">' +
        upCol("Classes", (vm.classes || []).length, classes, "No classes in the next 7 days.", "classes", "My Classes") +
        upCol("Assignments", (vm.assignments || []).length, work, "Nothing due this week.", "assignments", "All work") +
        upCol("Study sessions", (vm.studySessions || []).length, study, "No study sessions planned yet.", "planner", "Plan study") +
      "</div>";
  }

  // small inline icons
  function icLevel() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round"><path d="M12 3 20 7.5v9L12 21 4 16.5v-9L12 3Z"/><path d="m9 12 2 2 4-4"/></svg>'; }
  function icStar() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round"><path d="M12 4l2.3 5.3L20 10l-4.3 3.8L17 20l-5-3-5 3 1.3-6.2L4 10l5.7-.7L12 4Z"/></svg>'; }
  function icCoin() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10.5h3.5a1.5 1.5 0 0 1 0 3H10a1.5 1.5 0 0 0 0 3h4" stroke-width="1.4"/></svg>'; }
  function icGrid() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>'; }

  // ── router ──
  // The whole app is one page with swappable "tabs". TABS maps a tab name to its
  // [title, subtitle] for the top bar. The hash in the URL (#assignments, #classes…) is
  // the source of truth for which tab is showing, so links and the back button just work.
  var TABS = {
    dashboard: ["Dashboard", "Your classes. Your goals. One arena."],
    assignments: ["Assignments", "Track and complete your work."],
    classes: ["My Classes", "Your courses and workspaces."],
    tutor: ["Study Tutor", "Learn with your AI coach."],
    calendar: ["Calendar", "Deadlines, classes, and sessions."],
    planner: ["Study Planner", "Make time for what matters most."],
    shop: ["Character Shop", "Spend earned coins on companions."],
    // collection: ["My Collection", "Your unlocked companions."], // My Collection tab disabled
  };
  // Switch to a tab: flip the visible panel + active nav button, update the title, sync the
  // URL hash, and run that tab's render function if one registered via SA.register (below).
  // Unknown names fall back to the dashboard. This is the one function that "shows" a tab.
  function setTab(name) {
    if (!TABS[name]) name = "dashboard";
    $$(".tab").forEach(function (t) { t.classList.toggle("on", t.getAttribute("data-tab") === name); });
    $$("#nav button").forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-tab") === name); });
    $("#page-title").textContent = TABS[name][0];
    $("#page-sub").textContent = TABS[name][1];
    if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
    if (matchMedia("(max-width:760px)").matches) app.classList.remove("drawer");
    if (renderers[name]) { try { renderers[name](); } catch (e) { console.error(e); } }
    closePops();
  }

  // ── the SA global: the bridge between this shell and each tab module ──
  // This is how a newcomer adds a feature. Each tab lives in its own file (assignments.js,
  // classes.js, …) and plugs in through `window.SA`. The big ones:
  //   SA.api / SA.toast / SA.esc        → the helpers defined above
  //   SA.getProfile()                   → read the live economy data
  //   SA.setProfile(p)                  → merge in a server-returned profile AND repaint the
  //                                        topbar + dashboard (call this after a reward)
  //   SA.charAsset / SA.byId / SA.chars → look up character art and catalog entries
  //   SA.levelBadge / SA.levelBadgeHtml / SA.icon → shared image/markup helpers
  //   SA.setTab(name)                   → jump to another tab (e.g. "Study this" → tutor)
  //   SA.register(tabName, renderFn)    → a tab module calls this so the router knows how to
  //                                        draw it; renderFn runs every time the tab opens
  // To build a new tab: add it to TABS above, add a nav button in index.html, make a new
  // module file that calls SA.register("yourtab", renderFn), and load it from index.html.
  window.SA = {
    api: api, toast: toast, esc: esc, user: user, charAsset: charAsset,
    charRotation: charRotation, rotDirs: ROT_DIRS, icon: icon, levelBadge: levelBadge, levelBadgeHtml: levelBadgeHtml,
    chars: function () { return CHARS; }, byId: function (id) { return BYID[id]; },
    getProfile: function () { return profile; },
    setProfile: function (p) { profile = Object.assign(profile || {}, p); renderEconomy(); renderDashboard(); },
    setTab: setTab, register: function (n, f) { renderers[n] = f; },
  };


  // ── popovers ──
  // The little dropdowns in the top bar: coin history, XP/progress, notifications bell, and
  // the profile/sign-out menu. Only one is open at a time — closePops() hides them all, and
  // togglePop() closes everything then opens the one you asked for (unless it was already open,
  // which makes clicking the same pill close it again).
  function closePops() { ["#menu-profile", "#pop-coins", "#pop-xp", "#pop-bell"].forEach(function (s) { $(s).classList.add("hidden"); }); }
  function togglePop(sel, html) {
    var el = $(sel), wasOpen = !el.classList.contains("hidden");
    closePops();
    if (!wasOpen) { el.innerHTML = html; el.classList.remove("hidden"); }
  }
  // Coin history popover: pulls the server's ledger of every coin change and lists it.
  // We hide "level-bonus" rows that carry no coins so the list isn't cluttered with noise.
  async function openCoins() {
    var r = await api("/api/game/ledger");
    var rows = (r.data || []).filter(function (x) { return x.kind !== "level-bonus" || x.coins; });
    var body = rows.length ? rows.map(function (x) {
      var pos = x.coins >= 0;
      return '<div class="row"><div class="l"><b>' + esc(x.label) + '</b>' + esc(x.day) + '</div>' +
        (x.coins ? '<div class="v ' + (pos ? "pos" : "neg") + '">' + (pos ? "+" : "") + x.coins + '</div>' : "") + '</div>';
    }).join("") : '<div class="empty">No coin activity yet.<br>Earn coins by completing schoolwork.</div>';
    togglePop("#pop-coins", '<div class="ph"><h4 style="padding:0">Coin history</h4><b>' + profile.coins.toLocaleString() + ' coins</b></div>' + body);
  }
  // Scholar-progress popover: shows this level's XP bar plus the next few level milestones.
  // Gotcha: these milestone totals are hard-coded here just for display. The real level
  // math lives on the server — this is a readout, not the source of truth. If the backend's
  // level curve changes, update these numbers to match (or they'll disagree).
  function openXp() {
    var miles = [2, 3, 4, 5, 6, 7], cum = { 2: 100, 3: 250, 4: 450, 5: 700, 6: 1000, 7: 1350 };
    var rows = miles.map(function (L) {
      var reached = profile.xp >= cum[L];
      return '<div class="row"><div class="l"><b>Level ' + L + '</b>' + cum[L].toLocaleString() + ' total XP</div>' +
        '<div class="v ' + (reached ? "pos" : "") + '">' + (reached ? "✓" : cum[L] - profile.xp + " to go") + '</div></div>';
    }).join("");
    togglePop("#pop-xp", '<div class="ph"><h4 style="padding:0">Scholar progress</h4><b>Level ' + profile.level + '</b></div>' +
      '<div class="row"><div class="l"><b>This level</b>' + profile.into + ' / ' + profile.need + ' XP</div><div class="v">' +
      (profile.need ? Math.round(profile.into / profile.need * 100) : 0) + '%</div></div>' +
      '<div class="row"><div class="l"><b>Total XP</b>earned all-time</div><div class="v">' + profile.xp.toLocaleString() + '</div></div>' +
      '<h4>Milestones &nbsp;<span style="font-weight:600;color:var(--muted)">+25 coins each</span></h4>' + rows);
  }
  function openBell() {
    togglePop("#pop-bell", '<div class="ph"><h4 style="padding:0">Notifications</h4></div>' +
      '<div class="empty">You\'re all caught up.<br>Deadline and reward alerts will show here.</div>');
  }
  function openMenu() {
    togglePop("#menu-profile",
      '<div class="ph" style="border:none"><div class="l" style="min-width:0"><b>' + esc(user.name || "Student") + '</b>' +
      '<span style="font-size:11.5px;color:var(--muted);word-break:break-all">' + esc(user.email) + '</span></div></div>' +
      '<div class="sep"></div>' +
      '<button class="mi" id="signout"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 12H3m0 0 3.5-3.5M3 12l3.5 3.5"/></svg>Sign out</button>');
    $("#signout").onclick = async function () {
      try { await api("/api/auth/logout", { method: "POST" }); } catch (_) {}
      location.replace("/login.html");
    };
  }

  // ── wire ──
  // Hook up all the shell-level click handlers once at boot: nav buttons, the sidebar
  // collapse/drawer toggle, the top-bar pills that open popovers, and a document-level
  // click that closes popovers when you click outside them. Any element with a
  // data-goto="tabname" attribute anywhere in the app becomes a shortcut to that tab.
  function wire() {
    $("#brand-home").onclick = function () { setTab("dashboard"); };
    $("#nav").addEventListener("click", function (e) { var b = e.target.closest("[data-tab]"); if (b) setTab(b.getAttribute("data-tab")); });
    document.addEventListener("click", function (e) {
      var g = e.target.closest("[data-goto]"); if (g) { setTab(g.getAttribute("data-goto")); }
    });
    $("#collapse").onclick = function () {
      if (matchMedia("(max-width:760px)").matches) app.classList.toggle("drawer");
      else app.classList.toggle("collapsed");
    };
    $("#coin-pill").onclick = function (e) { e.stopPropagation(); openCoins(); };
    $("#lvl-pill").onclick = function (e) { e.stopPropagation(); openXp(); };
    $("#bell").onclick = function (e) { e.stopPropagation(); openBell(); };
    $("#avatar").onclick = function (e) { e.stopPropagation(); openMenu(); };
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".pop") && !e.target.closest("#coin-pill,#lvl-pill,#bell,#avatar")) closePops();
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closePops(); });
    window.addEventListener("hashchange", function () { setTab((location.hash || "#dashboard").slice(1)); });
  }

  // ── boot ──
  // App startup, in order: show the avatar initials, wire up handlers, load the character
  // catalog, then fetch the user's profile from the server. If the profile call fails we
  // fall back to a sensible starter profile and warn via toast (503 usually means MongoDB
  // isn't running). Finally we paint the economy + dashboard and open whatever tab the URL
  // hash points at. This runs immediately (boot() call at the very bottom).
  async function boot() {
    try {
      var auth = await api("/api/auth/me");
      if (!auth.ok || !auth.data || !auth.data.user) { location.replace("/login.html"); return; }
      user = auth.data.user;
    } catch (_) { location.replace("/login.html"); return; }
    $("#avatar").textContent = initials(user.name);
    wire();
    try {
      var cat = await fetch(CBASE + "/catalog.json");
      CHARS = await cat.json();
      CHARS.forEach(function (c) { BYID[c.id] = c; });
    } catch (_) { CHARS = []; }

    var r = await api("/api/game/profile");
    if (!r.ok) {
      profile = { xp: 0, coins: 0, level: 1, into: 0, need: 100, equipped: "bucky", owned: ["bucky"] };
      toast(r.status === 503 ? "Game storage offline — start MongoDB." : "Couldn't load your progress.", "bad");
    } else {
      profile = r.data;
    }
    renderEconomy();
    renderDashboard();
    setTab((location.hash || "#dashboard").slice(1));
  }
  boot();
})();
