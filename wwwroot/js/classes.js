/* ═══════════════════════════════════════════════════════
   SCHOLAR ARENA — My Classes tab
   Class cards + workspace (classwork, notes, resources, grades),
   today's schedule, class form, archive/delete. Classwork links
   to assignments; "Study this class" → Study Tutor.
   ═══════════════════════════════════════════════════════ */
(function () {
  "use strict";
  var SA = window.SA;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = SA.esc;
  var COLORS = ["#2F7DC4", "#2FA36B", "#7B5BC6", "#E7A700", "#D5484D", "#2BB3B3", "#E8743B", "#5566C6"];
  var DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  // Module state. `classes` and `assignments` are our local caches of the server data (we
  // also load assignments here so each class can show its own classwork). `view` is the
  // navigation state: mode "list" shows the grid of class cards, mode "ws" (workspace) shows
  // one class's detail with `id` = which class and `sub` = which inner tab (classwork/notes/
  // resources/grades). COLORS is the palette for class color-coding; DAYS is Mon–Sun.
  var root, classes = [], assignments = [], view = { mode: "list", id: null, sub: "classwork" };
  // Register with the shell's router so show() runs each time the My Classes tab opens.
  SA.register("classes", show);

  // Entry point: grab our container, load everything, then route to the right view.
  async function show() { root = $('.tab[data-tab="classes"]'); await loadAll(); route(); }
  // Fetch both classes and assignments into our caches. 503 means storage (MongoDB) is down.
  async function loadAll() {
    var r = await SA.api("/api/classes"); classes = (r.ok && Array.isArray(r.data)) ? r.data : [];
    if (!r.ok && r.status === 503) SA.toast("Storage offline — start MongoDB.", "bad");
    var a = await SA.api("/api/assignments"); assignments = (a.ok && Array.isArray(a.data)) ? a.data : [];
  }
  function getClass(id) { return classes.filter(function (c) { return c.id === id; })[0]; }
  // Decide which view to draw based on `view.mode`. If we were in a workspace but that class
  // no longer exists (e.g. just deleted), fall back to the list.
  function route() { if (view.mode === "ws" && getClass(view.id)) renderWorkspace(); else { view.mode = "list"; renderList(); } }
  // Assignments are linked to a class by matching the class NAME (not id) — keep that in mind
  // if you ever rename a class, since existing assignments still point at the old name.
  function asgFor(name) { return assignments.filter(function (a) { return a.class === name; }); }

  // ── list ──
  // The class-cards grid: active classes up top, archived ones below, plus a "Today's
  // schedule" panel listing the classes that meet today (sorted by start time). Clicking a
  // card opens its workspace; clicking the card's "⋮" opens the edit/archive/delete menu.
  // JS getDay() is Sun=0..Sat=6; the (+6)%7 shuffle re-maps it to our DAYS array (Mon=0).
  function renderList() {
    var active = classes.filter(function (c) { return !c.archived; });
    var archived = classes.filter(function (c) { return c.archived; });
    var today = DAYS[(new Date().getDay() + 6) % 7];
    var todays = active.filter(function (c) { return (c.days || []).indexOf(today) >= 0; })
      .sort(function (a, b) { return (a.start || "").localeCompare(b.start || ""); });

    root.innerHTML =
      '<div class="sec-head"><h2>My Classes</h2><div class="sec-actions">' +
      '<button class="btn ghost" id="c-import" title="Create classes from a .csv or .ics schedule file"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"/></svg>Import schedule</button>' +
      '<button class="btn" id="c-add"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 5v14M5 12h14"/></svg>Add class</button></div></div>' +
      dropboxHtml() +
      (active.length ? '<div class="class-grid">' + active.map(cardHtml).join("") + "</div>" : emptyHtml()) +
      (archived.length ? '<div class="sec-head" style="margin:26px 0 12px"><h2 style="font-size:15px;color:var(--muted)">Archived</h2></div><div class="class-grid">' + archived.map(cardHtml).join("") + "</div>" : "") +
      '<div class="sched"><div class="sec-head" style="margin-bottom:12px"><h2 style="font-size:16px">Today\'s schedule</h2>' +
        '<button class="btn ghost" data-goto="calendar">View full calendar</button></div>' +
        (todays.length ? todays.map(schedHtml).join("") : '<div class="minirow" style="color:var(--muted)">No classes meet today.</div>') + "</div>";
    $("#c-add").onclick = function () { openForm(null); };
    $("#c-import").onclick = pickScheduleFile;
    wireDropbox();
    root.querySelectorAll("[data-card]").forEach(function (el) {
      el.onclick = function (e) {
        if (e.target.closest("[data-ck]")) { e.stopPropagation(); openMenu(e.target.closest("[data-ck]"), getClass(el.getAttribute("data-card"))); return; }
        view = { mode: "ws", id: el.getAttribute("data-card"), sub: "classwork" }; renderWorkspace();
      };
    });
  }
  // One class card. The "N active" tag counts this class's not-yet-completed assignments.
  function cardHtml(c) {
    var n = asgFor(c.name).filter(function (a) { return a.status !== "completed"; }).length;
    var meet = (c.days || []).length ? c.days.join("/") + (c.start ? " · " + fmtTime(c.start) : "") : "No meeting times";
    return '<div class="classcard' + (c.archived ? " arch" : "") + '" data-card="' + c.id + '">' +
      '<div class="bar" style="background:' + esc(c.color) + '"></div>' +
      '<button class="ck" data-ck title="More"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg></button>' +
      (c.code ? '<div class="code">' + esc(c.code) + "</div>" : "") +
      '<div class="cn">' + esc(c.name) + "</div>" +
      '<div class="ci">' + (c.instructor ? esc(c.instructor) + "<br>" : "") + esc(meet) + (c.location ? " · " + esc(c.location) : "") + "</div>" +
      '<div class="foot"><span class="tag">' + n + " active</span>" + (c.archived ? '<span class="tag">Archived</span>' : "") + "</div></div>";
  }
  function schedHtml(c) {
    return '<div class="srow"><span class="dot" style="background:' + esc(c.color) + '"></span>' +
      '<div class="st"><b>' + esc(c.name) + "</b><span>" + (esc(c.code) || "") + (c.location ? " · " + esc(c.location) : "") + "</span></div>" +
      '<span class="tm">' + (c.start ? fmtTime(c.start) + (c.end ? "–" + fmtTime(c.end) : "") : "—") + "</span></div>";
  }
  function emptyHtml() {
    return '<div class="card list-empty"><div class="ic pix">' + SA.icon("classmates") + '</div>' +
      '<h3 style="margin:0 0 6px;font-size:18px;color:var(--ink)">No classes yet</h3><p style="margin:0;color:var(--body)">Add your first class to organize assignments, notes, and grades.</p></div>';
  }

  // ── workspace ──
  // The single-class detail screen: a header (back button, code/name, Study/Edit) and the
  // inner sub-tabs. It only draws the shell + tab bar; renderSub() fills the body for the
  // currently selected sub-tab. Clicking a sub-tab updates view.sub and re-renders the body.
  function renderWorkspace() {
    var c = getClass(view.id); if (!c) { view.mode = "list"; return renderList(); }
    var subs = [["classwork", "Classwork"], ["notes", "Notes"], ["resources", "Resources"], ["grades", "Grades"]];
    root.innerHTML =
      '<div class="ws-head"><button class="back" id="ws-back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m15 6-6 6 6 6"/></svg></button>' +
      '<div class="wt"><div class="code" style="color:' + esc(c.color) + '">' + (esc(c.code) || "CLASS") + '</div><h2>' + esc(c.name) + "</h2></div>" +
      '<button class="btn ghost" id="ws-study">Study this class</button>' +
      '<button class="btn ghost" id="ws-edit">Edit</button></div>' +
      '<div class="ws-tabs">' + subs.map(function (s) { return '<button data-sub="' + s[0] + '"' + (view.sub === s[0] ? ' class="on"' : "") + ">" + s[1] + "</button>"; }).join("") + "</div>" +
      '<div class="ws-body" id="ws-body"></div>';
    $("#ws-back").onclick = function () { view.mode = "list"; renderList(); };
    $("#ws-study").onclick = function () { SA.setTab("tutor"); };
    $("#ws-edit").onclick = function () { openForm(c); };
    root.querySelector(".ws-tabs").onclick = function (e) { var b = e.target.closest("[data-sub]"); if (b) { view.sub = b.getAttribute("data-sub"); renderSub(); } };
    renderSub();
  }
  // Dispatch to the right sub-tab renderer based on view.sub. Each renderer fills #ws-body.
  function renderSub() {
    var c = getClass(view.id), b = $("#ws-body");
    if (view.sub === "classwork") renderClasswork(c, b);
    else if (view.sub === "notes") renderNotes(c, b);
    else if (view.sub === "resources") renderResources(c, b);
    else renderGrades(c, b);
  }

  // Classwork sub-tab: this class's assignments, with a quick complete/reopen checkbox and an
  // "Add assignment" button that opens the Assignments form pre-filled with this class (via
  // SA.openAssignmentForm, so the two tabs stay in sync). The complete path mirrors the reward
  // flow in assignments.js: the server grants the reward and returns an updated profile, we
  // hand it to SA.setProfile and toast the result. See assignments.js complete() for the full
  // story (rewards are server-verified and never paid twice).
  function renderClasswork(c, b) {
    var list = asgFor(c.name);
    b.innerHTML = '<div class="sec-head" style="margin-bottom:12px"><h2 style="font-size:15px">Assignments</h2>' +
      '<button class="btn" id="cw-add"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 5v14M5 12h14"/></svg>Add assignment</button></div>' +
      (list.length ? list.map(function (a) {
        var done = a.status === "completed";
        return '<div class="minirow"><button class="check2' + (done ? " on" : "") + '" data-done="' + a.id + '"><svg viewBox="0 0 24 24" fill="none"><path d="m5 13 4 4 10-11"/></svg></button>' +
          '<div class="mt"><b' + (done ? ' style="text-decoration:line-through;color:var(--muted)"' : "") + ">" + esc(a.title) + "</b><span>" + (a.due ? "Due " + fmtDate(a.due) : "No due date") + "</span></div></div>";
      }).join("") : '<div class="minirow" style="color:var(--muted)">No assignments for this class yet.</div>');
    $("#cw-add").onclick = function () { SA.openAssignmentForm({ class: c.name, subtasks: [] }, async function () { await loadAll(); renderWorkspace(); }); };
    b.querySelectorAll("[data-done]").forEach(function (btn) {
      btn.onclick = async function () {
        var a = asgFor(c.name).filter(function (x) { return x.id === btn.getAttribute("data-done"); })[0];
        if (a.status === "completed") { await SA.api("/api/assignments/" + a.id + "/reopen", { method: "POST" }); SA.toast("Reopened.", "good"); }
        else {
          var r = await SA.api("/api/assignments/" + a.id + "/complete", { method: "POST" });
          if (r.ok) { if (r.data.profile) SA.setProfile(r.data.profile); var rw = r.data.reward || {}; if (rw.awarded) { SA.toast("Completed!  +" + rw.xp + " XP · +" + rw.coins + " coins", "gold"); if (rw.newLevel > rw.oldLevel) setTimeout(function () { SA.toast("Level up! Level " + rw.newLevel, "gold"); }, 700); } else SA.toast("Marked complete.", "good"); }
        }
        await loadAll(); renderWorkspace();
      };
    });
  }

  // Notes sub-tab. Notes live INSIDE the class object (c.notes), not in their own collection,
  // so adding/editing/deleting a note means mutating c.notes and PUTting the whole class back
  // through putClass(). openNote is the add/edit modal.
  function renderNotes(c, b) {
    b.innerHTML = '<div class="sec-head" style="margin-bottom:12px"><h2 style="font-size:15px">Notes</h2><button class="btn" id="n-add">+ Add note</button></div>' +
      ((c.notes || []).length ? c.notes.map(function (n) {
        return '<div class="minirow" data-note="' + n.id + '" style="cursor:pointer"><div class="mt"><b>' + (esc(n.title) || "Untitled") + "</b><span>" + (n.body ? esc(n.body.slice(0, 60)) + (n.body.length > 60 ? "…" : "") : "Empty") + '</span></div><button class="del" data-ndel="' + n.id + '">&times;</button></div>';
      }).join("") : '<div class="minirow" style="color:var(--muted)">No notes yet.</div>');
    $("#n-add").onclick = function () { openNote(c, null); };
    b.querySelectorAll("[data-note]").forEach(function (el) { el.onclick = function (e) { if (e.target.closest("[data-ndel]")) return; openNote(c, (c.notes || []).filter(function (n) { return n.id === el.getAttribute("data-note"); })[0]); }; });
    b.querySelectorAll("[data-ndel]").forEach(function (el) { el.onclick = async function (e) { e.stopPropagation(); c.notes = (c.notes || []).filter(function (n) { return n.id !== el.getAttribute("data-ndel"); }); await putClass(c); SA.toast("Note deleted.", "good"); renderSub(); }; });
  }
  // Add/edit note modal. New notes get an empty id ("") and the server fills in the real id
  // when putClass saves. If both title and body are blank we just close without saving.
  function openNote(c, n) {
    var isEdit = !!n; n = n || { title: "", body: "" };
    var body = '<div class="fld2"><label>Title</label><input id="nt" value="' + esc(n.title) + '" placeholder="Note title"/></div>' +
      '<div class="fld2"><label>Note</label><textarea id="nb" style="min-height:160px" placeholder="Write your note…">' + esc(n.body) + "</textarea></div>";
    var m = modalShell(isEdit ? "Edit note" : "New note", body, '<button class="btn ghost" data-cancel>Cancel</button><button class="btn" id="n-save">Save note</button>');
    openModal(m); m.querySelector("[data-cancel]").onclick = closeModal;
    m.querySelector("#n-save").onclick = async function () {
      var t = m.querySelector("#nt").value, bd = m.querySelector("#nb").value;
      if (!t.trim() && !bd.trim()) { closeModal(); return; }
      c.notes = c.notes || [];
      if (isEdit) { n.title = t; n.body = bd; } else { c.notes.push({ id: "", title: t, body: bd }); }
      var r = await putClass(c); if (!r.ok) { SA.toast("Couldn't save.", "bad"); return; }
      SA.toast("Note saved.", "good"); closeModal(); renderSub();
    };
  }

  // Resources sub-tab: saved links (file uploads aren't built yet — honest note in the UI).
  // Like notes, resources live on c.resources and persist via putClass.
  function renderResources(c, b) {
    b.innerHTML = '<div class="sec-head" style="margin-bottom:12px"><h2 style="font-size:15px">Resources</h2><button class="btn" id="r-add">+ Add link</button></div>' +
      ((c.resources || []).length ? c.resources.map(function (r) {
        return '<div class="minirow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width:18px;height:18px;color:var(--blue);flex-shrink:0"><path d="M9 15l6-6M10 7h5a3 3 0 0 1 0 6h-2M14 17H9a3 3 0 0 1 0-6h2"/></svg>' +
          '<div class="mt"><b><a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + (esc(r.title) || esc(r.url)) + '</a></b><span>' + esc(r.url) + '</span></div><button class="del" data-rdel="' + r.id + '">&times;</button></div>';
      }).join("") : '<div class="minirow" style="color:var(--muted)">No resources yet.</div>') +
      '<p style="font-size:12px;color:var(--muted);margin-top:10px">File uploads are coming later — for now you can save links.</p>';
    $("#r-add").onclick = function () { openResource(c); };
    b.querySelectorAll("[data-rdel]").forEach(function (el) { el.onclick = async function () { c.resources = (c.resources || []).filter(function (r) { return r.id !== el.getAttribute("data-rdel"); }); await putClass(c); SA.toast("Removed.", "good"); renderSub(); }; });
  }
  // Add-link modal. URL is required; if the student omits the scheme we prepend "https://"
  // so the link actually works when clicked.
  function openResource(c) {
    var body = '<div class="fld2"><label>Title</label><input id="rt" placeholder="e.g. Course syllabus"/></div><div class="fld2"><label>URL *</label><input id="ru" placeholder="https://…"/></div>';
    var m = modalShell("Add link", body, '<button class="btn ghost" data-cancel>Cancel</button><button class="btn" id="r-save">Add</button>');
    openModal(m); m.querySelector("[data-cancel]").onclick = closeModal;
    m.querySelector("#r-save").onclick = async function () {
      var url = m.querySelector("#ru").value.trim(); if (!url) { m.querySelector("#ru").classList.add("bad"); return; }
      if (!/^https?:\/\//i.test(url)) url = "https://" + url;
      c.resources = c.resources || []; c.resources.push({ id: "", type: "link", title: m.querySelector("#rt").value, url: url });
      var r = await putClass(c); if (!r.ok) { SA.toast("Couldn't save.", "bad"); return; }
      SA.toast("Link added.", "good"); closeModal(); renderSub();
    };
  }

  // Grades sub-tab: a table of grade items plus a weighted average at the top. Grades also
  // live on the class object (c.grades) and persist through putClass. These are the student's
  // own records for tracking — they're unrelated to the XP/coin economy.
  function renderGrades(c, b) {
    var g = c.grades || [], avg = gradeAvg(g);
    b.innerHTML = '<div class="sec-head" style="margin-bottom:12px"><h2 style="font-size:15px">Grades</h2>' +
      (avg != null ? '<span class="grade-avg">' + avg.toFixed(1) + '%<span>weighted average</span></span>' : "") +
      '<button class="btn" id="g-add">+ Add grade</button></div>' +
      (g.length ? '<table class="grades-table"><thead><tr><th>Item</th><th>Category</th><th>Score</th><th>Weight</th><th></th></tr></thead><tbody>' +
        g.map(function (x) {
          var pct = x.max > 0 ? (x.score / x.max * 100) : 0;
          return "<tr><td><b>" + esc(x.name) + "</b></td><td>" + (esc(x.category) || "—") + "</td><td>" + x.score + " / " + x.max + " <span style=\"color:var(--muted)\">(" + pct.toFixed(0) + "%)</span></td><td>" + x.weight + "</td>" +
            '<td style="text-align:right"><button class="del" data-gdel="' + x.id + '">&times;</button></td></tr>';
        }).join("") + "</tbody></table>"
        : '<div class="minirow" style="color:var(--muted)">No grades recorded yet.</div>');
    $("#g-add").onclick = function () { openGrade(c); };
    b.querySelectorAll("[data-gdel]").forEach(function (el) { el.onclick = async function () { c.grades = (c.grades || []).filter(function (x) { return x.id !== el.getAttribute("data-gdel"); }); await putClass(c); SA.toast("Removed.", "good"); renderSub(); }; });
  }
  function openGrade(c) {
    var body = '<div class="fgrid">' +
      '<div class="fld2 full"><label>Item name *</label><input id="gn" placeholder="e.g. Midterm exam"/></div>' +
      '<div class="fld2"><label>Category</label><input id="gc" placeholder="e.g. Exams"/></div>' +
      '<div class="fld2"><label>Weight</label><input id="gw" type="number" value="1" min="0" step="0.5"/></div>' +
      '<div class="fld2"><label>Score</label><input id="gs" type="number" value="0" min="0" step="0.1"/></div>' +
      '<div class="fld2"><label>Out of</label><input id="gm" type="number" value="100" min="1" step="0.1"/></div></div>';
    var m = modalShell("Add grade", body, '<button class="btn ghost" data-cancel>Cancel</button><button class="btn" id="g-save">Add grade</button>');
    openModal(m); m.querySelector("[data-cancel]").onclick = closeModal;
    m.querySelector("#g-save").onclick = async function () {
      var name = m.querySelector("#gn").value.trim(); if (!name) { m.querySelector("#gn").classList.add("bad"); return; }
      c.grades = c.grades || [];
      c.grades.push({ id: "", name: name, category: m.querySelector("#gc").value, score: +m.querySelector("#gs").value || 0, max: +m.querySelector("#gm").value || 100, weight: +m.querySelector("#gw").value || 1 });
      var r = await putClass(c); if (!r.ok) { SA.toast("Couldn't save.", "bad"); return; }
      SA.toast("Grade added.", "good"); closeModal(); renderSub();
    };
  }
  // Weighted average: each item contributes (score/max) scaled by its weight. Returns null
  // when there's nothing to average so the UI can hide the average badge.
  function gradeAvg(g) { if (!g.length) return null; var tw = 0, ts = 0; g.forEach(function (x) { var p = x.max > 0 ? x.score / x.max : 0; ts += p * x.weight; tw += x.weight; }); return tw > 0 ? ts / tw * 100 : null; }

  // ── class form ──
  // Add/edit a class. Color and meeting-day picks are interactive (not plain inputs), so we
  // keep them in a local `picked` object and toggle the "on" class on the buttons as the user
  // clicks. On save we assemble the DTO from the inputs + `picked` and POST (add) or PUT
  // (edit). Important: we carry notes/resources/grades through unchanged so saving the class
  // form doesn't wipe them. Editing also offers an Archive/Unarchive button.
  function openForm(c) {
    var isEdit = !!(c && c.id); c = c || { color: COLORS[0], days: [] };
    var body = '<div class="fgrid">' +
      fld("full", "Name *", '<input id="cf-name" value="' + esc(c.name || "") + '" placeholder="e.g. General Biology"/>') +
      fld("", "Course code", '<input id="cf-code" value="' + esc(c.code || "") + '" placeholder="e.g. BIOL 1110"/>') +
      fld("", "Instructor", '<input id="cf-inst" value="' + esc(c.instructor || "") + '" placeholder="e.g. Dr. Hollis"/>') +
      fld("full", "Color", '<div class="swatches" id="cf-colors">' + COLORS.map(function (col) { return '<button type="button" data-col="' + col + '" class="' + (c.color === col ? "on" : "") + '" style="background:' + col + '"></button>'; }).join("") + "</div>") +
      fld("full", "Meeting days", '<div class="daychips" id="cf-days">' + DAYS.map(function (d) { return '<button type="button" data-day="' + d + '"' + ((c.days || []).indexOf(d) >= 0 ? ' class="on"' : "") + ">" + d + "</button>"; }).join("") + "</div>") +
      fld("", "Start time", '<input type="time" id="cf-start" value="' + esc(c.start || "") + '"/>') +
      fld("", "End time", '<input type="time" id="cf-end" value="' + esc(c.end || "") + '"/>') +
      fld("full", "Workload (how much study time this class needs)", '<select id="cf-work">' + [[1, "1 - Light"], [2, "2 - Easy"], [3, "3 - Normal"], [4, "4 - Heavy"], [5, "5 - Very heavy"]].map(function (o) { return '<option value="' + o[0] + '"' + ((c.workload || 3) === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>") +
      fld("full", "Location", '<input id="cf-loc" value="' + esc(c.location || "") + '" placeholder="e.g. Science Hall 120 / Online"/>') +
      "</div>";
    var foot = (isEdit ? '<button class="btn ghost" id="cf-arch">' + (c.archived ? "Unarchive" : "Archive") + "</button>" : "") +
      '<button class="btn ghost" data-cancel>Cancel</button><button class="btn" id="cf-save">' + (isEdit ? "Save" : "Add class") + "</button>";
    var m = modalShell(isEdit ? "Edit class" : "New class", body, foot);
    openModal(m);
    var picked = { color: c.color || COLORS[0], days: (c.days || []).slice() };
    m.querySelector("#cf-colors").onclick = function (e) { var b = e.target.closest("[data-col]"); if (!b) return; picked.color = b.getAttribute("data-col"); m.querySelectorAll("#cf-colors button").forEach(function (x) { x.classList.toggle("on", x === b); }); };
    m.querySelector("#cf-days").onclick = function (e) { var b = e.target.closest("[data-day]"); if (!b) return; var d = b.getAttribute("data-day"); var i = picked.days.indexOf(d); if (i >= 0) picked.days.splice(i, 1); else picked.days.push(d); b.classList.toggle("on"); };
    m.querySelector("[data-cancel]").onclick = closeModal;
    if (isEdit) m.querySelector("#cf-arch").onclick = async function () { c.archived = !c.archived; applyForm(c, m, picked); var r = await putClass(c); if (r.ok) { SA.toast(c.archived ? "Archived." : "Unarchived.", "good"); closeModal(); view.mode = "list"; renderList(); } };
    m.querySelector("#cf-save").onclick = async function () {
      var name = m.querySelector("#cf-name"); if (!name.value.trim()) { name.classList.add("bad"); name.focus(); return; }
      var dto = {
        name: name.value, code: m.querySelector("#cf-code").value, color: picked.color,
        instructor: m.querySelector("#cf-inst").value, location: m.querySelector("#cf-loc").value,
        days: picked.days, start: m.querySelector("#cf-start").value, end: m.querySelector("#cf-end").value,
        archived: isEdit ? c.archived : false,
        notes: c.notes || [], resources: c.resources || [], grades: c.grades || [],
        workload: Number(m.querySelector("#cf-work").value) || 3,
      };
      this.disabled = true; this.textContent = "Saving…";
      var r = isEdit ? await SA.api("/api/classes/" + c.id, { method: "PUT", body: dto }) : await SA.api("/api/classes", { method: "POST", body: dto });
      if (!r.ok) { SA.toast((r.data && r.data.error) || "Couldn't save.", "bad"); return; }
      SA.toast(isEdit ? "Saved." : "Class added.", "good"); closeModal(); await loadAll(); route();
    };
    var t = m.querySelector("#cf-name"); if (t) setTimeout(function () { t.focus(); }, 40);
  }
  function applyForm(c, m, picked) { c.color = picked.color; c.days = picked.days; }

  // ── schedule import (R05) ──
  // "Import schedule" → pick a .csv/.ics file → the server parses it into a preview (nothing is
  // saved yet) → the student unticks/edits rows → "Import" creates the classes. Rows that already
  // exist come back flagged as duplicates and start unticked; the server re-checks on import anyway.
  var MAX_SCHEDULE_BYTES = 200000; // keep in sync with ScheduleImporter.MaxFileChars
  var MAX_DOCX_BYTES = 3000000;    // keep in sync with DocumentText.MaxUploadBytes
  function pickScheduleFile() { pickFile(".csv,.ics,.txt,.docx", handleScheduleFile); }
  function pickFile(accept, handler) {
    var input = document.createElement("input");
    input.type = "file"; input.accept = accept;
    input.onchange = function () { var f = input.files && input.files[0]; if (f) handler(f); };
    input.click();
  }
  // Read a dropped/picked file into what the API expects: text files as text, .docx as base64.
  async function readUpload(f) {
    var name = f.name || "";
    if (/\.pdf$/i.test(name)) throw new Error("PDF files can't be read yet. Save or export it as .docx or .txt and drop it again.");
    if (/\.docx$/i.test(name)) {
      if (f.size > MAX_DOCX_BYTES) throw new Error("That file is too large (limit 3 MB).");
      var url = await new Promise(function (ok, bad) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = bad; r.readAsDataURL(f); });
      return { fileName: name, base64: String(url).split(",")[1] || "" };
    }
    if (!/\.(csv|ics|txt|text|md)$/i.test(name)) throw new Error("Drop a .docx, .txt, .csv or .ics file.");
    if (f.size > MAX_SCHEDULE_BYTES) throw new Error("That file is too large (limit 200 KB).");
    return { fileName: name, content: await f.text() };
  }
  async function handleScheduleFile(f) {
    var body; try { body = await readUpload(f); } catch (e) { SA.toast(e.message || "Couldn't read that file.", "bad"); return; }
    var r = await SA.api("/api/classes/import/preview", { method: "POST", body: body });
    if (!r.ok) { SA.toast((r.data && r.data.error) || "Couldn't read that schedule.", "bad"); return; }
    openImportPreview(f.name, r.data.rows || [], r.data.errors || []);
  }

  // ── drop box: one place to drop a class schedule or a syllabus ──
  // Drag a file onto a zone (or click it to browse). Schedules create classes; syllabi add
  // assignments to the list and quizzes/exams to the calendar. Both show a preview first.
  function dropboxHtml() {
    function zone(kind, title, blurb, icon) {
      return '<div class="dz" tabindex="0" role="button" data-dz="' + kind + '" aria-label="' + esc(title) + '">' +
        '<div class="dz-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor">' + icon + "</svg></div>" +
        "<div><h3>" + esc(title) + "</h3><p>" + blurb + '</p><div class="dz-types">.docx  .txt  .csv  .ics</div></div></div>';
    }
    return '<div class="dropbox">' +
      zone("schedule", "Class schedule", "Drop your schedule here, or click to browse. Your classes are added with their meeting times.",
        '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>') +
      zone("syllabus", "Syllabus", "Drop a syllabus here. Assignments, quizzes and exams are added to your calendar.",
        '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h6M9 16h6"/>') + "</div>";
  }
  function wireDropbox() {
    root.querySelectorAll("[data-dz]").forEach(function (z) {
      var isSyl = z.getAttribute("data-dz") === "syllabus";
      var handler = isSyl ? handleSyllabusFile : handleScheduleFile;
      var accept = isSyl ? ".docx,.txt,.md" : ".csv,.ics,.txt,.docx";
      async function go(f) { z.classList.add("busy"); try { await handler(f); } finally { z.classList.remove("busy"); } }
      z.onclick = function () { pickFile(accept, go); };
      z.onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickFile(accept, go); } };
      ["dragenter", "dragover"].forEach(function (t) { z.addEventListener(t, function (e) { e.preventDefault(); z.classList.add("over"); }); });
      ["dragleave", "drop"].forEach(function (t) { z.addEventListener(t, function (e) { e.preventDefault(); z.classList.remove("over"); }); });
      z.addEventListener("drop", function (e) {
        var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) go(f); else SA.toast("Drop a file, not text.", "bad");
      });
    });
  }

  // ── syllabus review ──
  // Preview → the student unticks/edits what was found → "Add" creates assignments (they show on
  // the calendar by due date) and exam events. Past dates and items already added start unticked.
  var KIND_LABEL = { assignment: "Assignment", project: "Project", quiz: "Quiz", exam: "Exam" };
  async function handleSyllabusFile(f) {
    var body; try { body = await readUpload(f); } catch (e) { SA.toast(e.message || "Couldn't read that file.", "bad"); return; }
    var now = new Date(), pad = function (n) { return (n < 10 ? "0" : "") + n; };
    body.localNow = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
    var r = await SA.api("/api/syllabus/preview", { method: "POST", body: body });
    if (!r.ok) { SA.toast((r.data && r.data.error) || "Couldn't read that syllabus.", "bad"); return; }
    openSyllabusPreview(f.name, r.data);
  }
  function openSyllabusPreview(fileName, data) {
    var items = data.items || [], cls = data.classRow || null;
    var newClass = cls && !cls.duplicate;
    var courseName = (cls && cls.name) || data.name || "";
    var head = '<div class="syl-head">' +
      (data.code ? "<span><b>" + esc(data.code) + "</b></span>" : "") +
      (courseName ? "<span><b>" + esc(courseName) + "</b></span>" : "") +
      (data.term ? "<span>" + esc(data.term) + "</span>" : "") +
      (data.instructor ? "<span>" + esc(data.instructor) + "</span>" : "") + "</div>";
    var addClass = newClass
      ? '<label class="syl-addclass"><input type="checkbox" id="syl-newclass" checked/> Also add <b>' + esc(courseName || data.code) + "</b> to My Classes" +
        (cls.days && cls.days.length ? " (" + esc(cls.days.join("/")) + (cls.start ? " " + esc(fmtTime(cls.start)) : "") + ")" : "") + "</label>"
      : (cls ? '<p class="imp-note">This course is already in My Classes.</p>' : "");
    var body = '<p class="imp-note">Found <b>' + items.length + "</b> graded item" + (items.length === 1 ? "" : "s") + " in <b>" + esc(fileName) + "</b>. " +
      "Fix anything below and untick what you don't want. Past dates and items you already have start unticked.</p>" + head + addClass +
      '<div class="imp-list">' + items.map(function (x, i) {
        var off = x.duplicate || x.past;
        var kindSel = '<select data-f="kind">' + Object.keys(KIND_LABEL).map(function (k) { return '<option value="' + k + '"' + (k === x.kind ? " selected" : "") + ">" + KIND_LABEL[k] + "</option>"; }).join("") + "</select>";
        return '<div class="syl-row' + (off ? " off" : "") + '" data-i="' + i + '">' +
          '<label class="syl-pick"><input type="checkbox" data-f="pick"' + (off ? "" : " checked") + "/>" +
            (x.duplicate ? '<span class="tag">Added</span>' : x.past ? '<span class="tag">Past</span>' : "") + "</label>" +
          '<div class="syl-grid">' +
            fld("", "Title", '<input data-f="title" value="' + esc(x.title) + '"/>') +
            fld("", "Type", kindSel) +
            fld("", "Date", '<input type="date" data-f="date" value="' + esc(x.date) + '"/>') +
            fld("", "Time", '<input type="time" data-f="time" value="' + esc(x.time || "") + '"/>') +
          "</div></div>";
      }).join("") + "</div>";
    var m = modalShell("Add from syllabus", body, '<button class="btn ghost" data-cancel>Cancel</button><button class="btn" id="syl-go"></button>');
    m.classList.add("modal-wide"); openModal(m);
    m.querySelector("[data-cancel]").onclick = closeModal;
    var go = m.querySelector("#syl-go");
    function picked() { return m.querySelectorAll('.syl-row [data-f="pick"]:checked').length; }
    function label() { var n = picked(); go.textContent = "Add " + n + " item" + (n === 1 ? "" : "s"); go.disabled = n === 0; }
    label();
    m.querySelector(".imp-list").addEventListener("change", function (e) {
      var row = e.target.closest(".syl-row"); if (row && e.target.getAttribute("data-f") === "pick") row.classList.toggle("off", !e.target.checked);
      label();
    });
    go.onclick = async function () {
      var out = [];
      m.querySelectorAll(".syl-row").forEach(function (rowEl) {
        if (!rowEl.querySelector('[data-f="pick"]').checked) return;
        var src = items[+rowEl.getAttribute("data-i")];
        function v(f) { return rowEl.querySelector('[data-f="' + f + '"]').value.trim(); }
        out.push({ title: v("title"), kind: v("kind"), date: v("date"), time: v("time"), importance: src.importance || 2, estimatedMinutes: src.estimatedMinutes || 60 });
      });
      if (!out.length) return;
      var nc = m.querySelector("#syl-newclass");
      var payload = { className: courseName, items: out };
      if (nc && nc.checked && cls) payload.newClass = cls;
      go.disabled = true; go.textContent = "Adding…";
      var r = await SA.api("/api/syllabus/import", { method: "POST", body: payload });
      if (!r.ok) { SA.toast((r.data && r.data.error) || "Couldn't add those.", "bad"); go.disabled = false; label(); return; }
      var na = (r.data.assignments || []).length, ne = (r.data.events || []).length, skipped = r.data.skipped || [];
      var made = [];
      if (r.data.classCreated) made.push("1 class");
      if (na) made.push(na + " assignment" + (na === 1 ? "" : "s"));
      if (ne) made.push(ne + " exam or quiz event" + (ne === 1 ? "" : "s"));
      SA.toast(made.length ? "Added " + made.join(", ") + " to your calendar." : "Nothing new to add.", made.length ? "good" : "bad");
      skipped.slice(0, 3).forEach(function (s, i) { setTimeout(function () { SA.toast(s.title + ": " + s.reason, "bad"); }, 500 * (i + 1)); });
      closeModal(); view.mode = "list"; await loadAll(); route();
    };
  }
  function openImportPreview(fileName, rows, errors) {
    var newCount = rows.filter(function (x) { return !x.duplicate; }).length;
    var body =
      '<p class="imp-note">Found <b>' + rows.length + "</b> class" + (rows.length === 1 ? "" : "es") + " in <b>" + esc(fileName) + "</b>. " +
      "Review and fix anything below, untick classes you don't want, then import.</p>" +
      (errors.length ? '<div class="imp-errors"><b>Skipped lines</b><ul>' + errors.map(function (e) { return "<li>" + esc(e) + "</li>"; }).join("") + "</ul></div>" : "") +
      '<div class="imp-list">' + rows.map(function (x, i) {
        return '<div class="imp-row' + (x.duplicate ? " dup" : "") + '" data-i="' + i + '">' +
          '<label class="imp-pick"><input type="checkbox" data-f="pick"' + (x.duplicate ? "" : " checked") + "/>" +
            (x.duplicate ? '<span class="tag">Already added</span>' : "") + "</label>" +
          '<div class="imp-grid">' +
            fld("full", "Name", '<input data-f="name" value="' + esc(x.name) + '"/>') +
            fld("", "Code", '<input data-f="code" value="' + esc(x.code) + '"/>') +
            fld("", "Days", '<input data-f="days" value="' + esc((x.days || []).join("/")) + '" placeholder="Mon/Wed/Fri"/>') +
            fld("", "Start", '<input type="time" data-f="start" value="' + esc(x.start || "") + '"/>') +
            fld("", "End", '<input type="time" data-f="end" value="' + esc(x.end || "") + '"/>') +
            fld("", "Instructor", '<input data-f="instructor" value="' + esc(x.instructor) + '"/>') +
            fld("", "Location", '<input data-f="location" value="' + esc(x.location) + '"/>') +
          "</div></div>";
      }).join("") + "</div>";
    var m = modalShell("Import schedule", body,
      '<button class="btn ghost" data-cancel>Cancel</button><button class="btn" id="imp-go">Import ' + newCount + " class" + (newCount === 1 ? "" : "es") + "</button>");
    m.classList.add("modal-wide");
    openModal(m);
    m.querySelector("[data-cancel]").onclick = closeModal;
    var go = m.querySelector("#imp-go");
    function picked() { return m.querySelectorAll('.imp-row [data-f="pick"]:checked').length; }
    m.querySelector(".imp-list").addEventListener("change", function () { var n = picked(); go.textContent = "Import " + n + " class" + (n === 1 ? "" : "es"); go.disabled = n === 0; });
    go.disabled = newCount === 0;
    go.onclick = async function () {
      var out = [];
      m.querySelectorAll(".imp-row").forEach(function (rowEl) {
        if (!rowEl.querySelector('[data-f="pick"]').checked) return;
        var src = rows[+rowEl.getAttribute("data-i")];
        function v(f) { return rowEl.querySelector('[data-f="' + f + '"]').value.trim(); }
        out.push({ name: v("name"), code: v("code"), days: parseDays(v("days")), start: v("start"), end: v("end"),
          instructor: v("instructor"), location: v("location"), workload: src.workload || 3 });
      });
      if (!out.length) return;
      go.disabled = true; go.textContent = "Importing…";
      var r = await SA.api("/api/classes/import", { method: "POST", body: { classes: out } });
      if (!r.ok) { SA.toast((r.data && r.data.error) || "Couldn't import.", "bad"); go.disabled = false; go.textContent = "Try again"; return; }
      var made = (r.data.created || []).length, skipped = r.data.skipped || [];
      SA.toast("Imported " + made + " class" + (made === 1 ? "" : "es") + (skipped.length ? " · skipped " + skipped.length : "") + ".", made ? "good" : "bad");
      skipped.slice(0, 3).forEach(function (s, i) { setTimeout(function () { SA.toast(s.name + ": " + s.reason, "bad"); }, 500 * (i + 1)); });
      closeModal(); view.mode = "list"; await loadAll(); route();
    };
  }
  // "Mon/Wed", "mon, wed", "Monday Wednesday" → ["Mon","Wed"] (in week order).
  function parseDays(text) {
    var out = [];
    (text || "").split(/[^A-Za-z]+/).forEach(function (t) {
      var d = DAYS.filter(function (x) { return t.length >= 2 && x.toLowerCase().indexOf(t.slice(0, 3).toLowerCase()) === 0; })[0];
      if (d && out.indexOf(d) < 0) out.push(d);
    });
    return DAYS.filter(function (d) { return out.indexOf(d) >= 0; });
  }

  // ── kebab menu ──
  // The Edit/Archive/Delete popup off a card's "⋮". Same floating-menu pattern as the
  // assignments tab: position it under the button and close on the next outside click.
  // Archive flips c.archived and saves in place; Delete routes through the confirm dialog.
  function openMenu(anchor, c) {
    closeFloat();
    var m = document.createElement("div"); m.className = "pop menu"; m.id = "c-float"; m.style.position = "fixed"; m.style.zIndex = "55"; m.style.minWidth = "170px";
    m.innerHTML = '<button class="mi" data-m="edit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 20h4L18 10l-4-4L4 16v4Z"/><path d="M13 7l4 4"/></svg>Edit</button>' +
      '<button class="mi" data-m="arch"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/></svg>' + (c.archived ? "Unarchive" : "Archive") + "</button>" +
      '<button class="mi" data-m="del" style="color:var(--red)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M5 7h14M9 7V5h6v2M7 7l1 13h8l1-13"/></svg>Delete</button>';
    document.body.appendChild(m);
    var r = anchor.getBoundingClientRect(); m.style.top = (r.bottom + 6) + "px"; m.style.left = Math.min(r.left - 130, window.innerWidth - 190) + "px";
    m.onclick = async function (e) {
      var b = e.target.closest("[data-m]"); if (!b) return; var act = b.getAttribute("data-m"); closeFloat();
      if (act === "edit") openForm(c);
      else if (act === "arch") { c.archived = !c.archived; var rr = await putClass(c); if (rr.ok) { SA.toast(c.archived ? "Archived." : "Unarchived.", "good"); renderList(); } }
      else del(c);
    };
    setTimeout(function () { document.addEventListener("click", closeFloat, { once: true }); }, 0);
  }
  function closeFloat() { var f = $("#c-float"); if (f) f.remove(); }
  // Delete a class (behind a confirm). The message makes the trade-offs clear: notes/
  // resources/grades go with it, but the assignments you made for it stay in Assignments
  // (they're separate records), and Archive is offered as the non-destructive alternative.
  function del(c) {
    openConfirm("Delete class?", "“" + c.name + "” and its notes, resources, and grades will be permanently deleted. Assignments you created for it stay in your Assignments list. Consider Archive to keep everything but hide it.", "Delete", async function () {
      var r = await SA.api("/api/classes/" + c.id, { method: "DELETE" });
      if (!r.ok) { SA.toast("Couldn't delete.", "bad"); return; }
      SA.toast("Class deleted.", "good"); closeModal(); view.mode = "list"; await loadAll(); renderList();
    });
  }

  // ── persistence ──
  // Save a whole class back to the server (PUT). Because notes/resources/grades all live on
  // the class object, nearly every sub-tab edit ends up calling this with the full object.
  // On success we swap our cached copy for the server's returned version so ids etc. are
  // current. This is the single choke point for "write this class" — handy to know.
  async function putClass(c) {
    var dto = { name: c.name, code: c.code, color: c.color, instructor: c.instructor, location: c.location, days: c.days, start: c.start, end: c.end, archived: c.archived, notes: c.notes || [], resources: c.resources || [], grades: c.grades || [], workload: c.workload };
    var r = await SA.api("/api/classes/" + c.id, { method: "PUT", body: dto });
    if (r.ok) { for (var i = 0; i < classes.length; i++) if (classes[i].id === c.id) classes[i] = r.data; }
    return r;
  }

  // ── helpers ──
  function fmtDate(iso) { return new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }); }
  function fmtTime(t) { var p = t.split(":"); var h = +p[0], ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; return h + ":" + p[1] + " " + ap; }
  function fld(extra, label, inner) { return '<div class="fld2 ' + extra + '"><label>' + label + "</label>" + inner + "</div>"; }

  // ── modal plumbing (local) ──
  // Same modal/overlay helpers as assignments.js, kept local to this file so each tab is
  // self-contained. openModal shows an overlay with your dialog; clicking the backdrop or
  // pressing Escape closes it. modalShell builds the framed dialog; openConfirm is the
  // red-button yes/no used before deletes.
  var ov;
  function openModal(node) { closeModal(); ov = document.createElement("div"); ov.className = "ov"; ov.appendChild(node); ov.addEventListener("mousedown", function (e) { if (e.target === ov) closeModal(); }); document.addEventListener("keydown", escC); document.body.appendChild(ov); }
  function escC(e) { if (e.key === "Escape") closeModal(); }
  function closeModal() { if (ov) { ov.remove(); ov = null; } document.removeEventListener("keydown", escC); }
  function modalShell(title, bodyHtml, footHtml) {
    var m = document.createElement("div"); m.className = "modal";
    m.innerHTML = '<div class="modal-head"><h3>' + esc(title) + '</h3><button class="x" data-x><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div class="modal-body">' + bodyHtml + "</div>" + (footHtml ? '<div class="modal-foot">' + footHtml + "</div>" : "");
    m.querySelector("[data-x]").onclick = closeModal; return m;
  }
  function openConfirm(title, msg, okLabel, onOk) {
    var m = modalShell(title, '<p style="margin:0;font-size:13.5px;line-height:1.6;color:var(--body)">' + esc(msg) + "</p>", '<button class="btn ghost" data-cancel>Cancel</button><button class="btn" data-ok style="background:var(--red);color:#fff">' + esc(okLabel) + "</button>");
    openModal(m); m.querySelector("[data-cancel]").onclick = closeModal; m.querySelector("[data-ok]").onclick = onOk;
  }
})();
