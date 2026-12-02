/* ═══════════════════════════════════════════════════════
   SCHOLAR ARENA — Assignments tab
   CRUD, subtasks, filters, details, and completion rewards
   (+50 XP / +25 coins, once per assignment — server-enforced).
   ═══════════════════════════════════════════════════════ */
(function () {
  "use strict";
  var SA = window.SA;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = SA.esc;

  // Module state. `data` is the full assignment list from the server (our local cache).
  // `filt` is the current filter/sort state driving what's shown — tab (all/upcoming/
  // completed), search text q, class filter cls, due-date filter, and sort key. Changing a
  // filter just re-renders the list from the same `data`; we only re-fetch when data itself
  // changes (add/edit/complete/delete). `root` is the tab's container element.
  var root, data = [], filt = { tab: "all", q: "", cls: "", due: "all", sort: "due" };
  // Tell the shell's router to call show() whenever the Assignments tab opens.
  SA.register("assignments", show);
  // let other tabs open the assignment form (e.g. My Classes → Add assignment preselected)
  // `preset` pre-fills fields (like the class name); `onSaved` runs after a successful save
  // so the caller can refresh its own view instead of this tab's.
  SA.openAssignmentForm = function (preset, onSaved) { openForm(preset || { subtasks: [] }, onSaved); };

  // Entry point the router calls: grab our container, fetch fresh data, then draw.
  async function show() {
    root = $('.tab[data-tab="assignments"]');
    await load();
    render();
  }
  // Pull the current assignment list into our `data` cache. On storage errors we keep an
  // empty list and (for 503) nudge the student that MongoDB probably isn't running.
  async function load() {
    var r = await SA.api("/api/assignments");
    data = (r.ok && Array.isArray(r.data)) ? r.data : [];
    if (!r.ok && r.status === 503) SA.toast("Storage offline — start MongoDB.", "bad");
  }

  // ── date helpers ──
  // Assignments store `due` as a plain date string ("YYYY-MM-DD") and an optional `dueTime`.
  // dueChip builds the colored status pill ("Due today", "3d overdue", "Tomorrow", a date…)
  // by comparing the due date to today at midnight. Completed assignments just show "Done".
  function startOfDay(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function dueDate(a) { return a.due ? new Date(a.due + "T" + (a.dueTime || "23:59") + ":00") : null; }
  // Importance pill: 1 = Low, 2 = Medium, 3 = High. Medium is the default so it is not shown.
  function impChip(a) {
    if (a.status === "completed") return "";
    var v = a.importance || 2;
    if (v === 3) return '<span class="chip imp-high">High importance</span>';
    if (v === 1) return '<span class="chip imp-low">Low importance</span>';
    return "";
  }
  function dueChip(a) {
    if (!a.due) return "";
    var d = startOfDay(a.due + "T00:00:00"), today = startOfDay(new Date());
    var days = Math.round((d - today) / 864e5);
    var done = a.status === "completed";
    var cls = "chip", label;
    if (done) { label = "Done"; }
    else if (days < 0) { cls += " over"; label = Math.abs(days) + "d overdue"; }
    else if (days === 0) { cls += " due"; label = "Due today"; }
    else if (days === 1) { cls += " due"; label = "Tomorrow"; }
    else { label = fmtDate(a.due); }
    return '<span class="' + cls + '">' + label + (a.dueTime && !done ? " · " + fmtTime(a.dueTime) : "") + "</span>";
  }
  function fmtDate(iso) { var d = new Date(iso + "T00:00:00"); return d.toLocaleDateString("en-US", { month: "short", day: "numeric" }); }
  function fmtTime(t) { var p = t.split(":"); var h = +p[0], m = p[1]; var ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; return h + ":" + m + " " + ap; }

  // ── filtering ──
  // Apply the current `filt` to `data` and return the assignments to show, sorted. This is
  // pure client-side work on the cached list — no server call — so filtering feels instant.
  // Each `if (...) return false` drops a row that doesn't match; what survives gets sorted
  // by the chosen key (due date by default; assignments with no due date sink to the bottom).
  function visible() {
    var today = startOfDay(new Date());
    var out = data.filter(function (a) {
      if (filt.tab === "completed" && a.status !== "completed") return false;
      if (filt.tab === "upcoming" && a.status === "completed") return false;
      if (filt.cls && a.class !== filt.cls) return false;
      if (filt.q && (a.title || "").toLowerCase().indexOf(filt.q.toLowerCase()) < 0) return false;
      if (filt.due !== "all" && a.status !== "completed") {
        var d = a.due ? startOfDay(a.due + "T00:00:00") : null;
        if (filt.due === "today") { if (!d || +d !== +today) return false; }
        else if (filt.due === "week") { if (!d || d < today || (d - today) / 864e5 > 7) return false; }
        else if (filt.due === "overdue") { if (!d || d >= today) return false; }
      }
      return true;
    });
    out.sort(function (a, b) {
      if (filt.sort === "class") return (a.class || "").localeCompare(b.class || "");
      if (filt.sort === "status") return (a.status || "").localeCompare(b.status || "");
      if (filt.sort === "importance") {
        var ia = a.importance || 2, ib = b.importance || 2;
        if (ia !== ib) return ib - ia; // high first, then fall through to due date
      }
      var da = dueDate(a), db = dueDate(b);
      if (!da && !db) return 0; if (!da) return 1; if (!db) return -1; return da - db;
    });
    return out;
  }

  // ── render ──
  // Full repaint of the tab: the header + toolbar (tabs, search, class/due/sort dropdowns)
  // and the list. The class dropdown is built from the distinct class names found in `data`.
  // wire() at the end re-attaches handlers because innerHTML throws away the old elements.
  function render() {
    var classes = Array.from(new Set(data.map(function (a) { return a.class; }).filter(Boolean))).sort();
    var rows = visible();
    root.innerHTML =
      '<div class="sec-head"><h2>Assignments</h2>' +
      '<button class="btn" id="a-add"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 5v14M5 12h14"/></svg>Add assignment</button></div>' +
      '<div class="toolbar">' +
        '<div class="seg" id="a-tabs">' +
          seg("all", "All") + seg("upcoming", "Upcoming") + seg("completed", "Completed") + '</div>' +
        '<div class="search2"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>' +
          '<input id="a-q" placeholder="Search assignments…" value="' + esc(filt.q) + '"/></div>' +
        '<select class="selectw" id="a-cls"><option value="">All classes</option>' +
          classes.map(function (c) { return '<option' + (filt.cls === c ? " selected" : "") + '>' + esc(c) + "</option>"; }).join("") + '</select>' +
        '<select class="selectw" id="a-due">' + opt("due", [["all", "Any date"], ["today", "Today"], ["week", "This week"], ["overdue", "Overdue"]]) + '</select>' +
        '<select class="selectw" id="a-sort">' + opt("sort", [["due", "Sort: Due date"], ["class", "Sort: Class"], ["importance", "Sort: Importance"], ["status", "Sort: Status"]]) + '</select>' +
      '</div>' +
      '<div class="alist" id="a-list">' + (rows.length ? rows.map(rowHtml).join("") : emptyHtml()) + "</div>";
    wire();
  }
  function seg(k, label) { return '<button data-tab="' + k + '"' + (filt.tab === k ? ' class="on"' : "") + ">" + label + "</button>"; }
  function opt(key, pairs) { return pairs.map(function (p) { return '<option value="' + p[0] + '"' + (filt[key] === p[0] ? " selected" : "") + ">" + p[1] + "</option>"; }).join(""); }

  // One assignment row: the round check button (complete/reopen), title + chips (class, due,
  // subtask count), and the "⋮" kebab for edit/duplicate/delete. The data-id and data-act
  // attributes are how onListClick figures out which assignment and which action was clicked.
  function rowHtml(a) {
    var done = a.status === "completed";
    var subs = a.subtasks && a.subtasks.length ? (a.subtasks.filter(function (s) { return s.done; }).length + "/" + a.subtasks.length + " subtasks") : "";
    return '<div class="arow' + (done ? " done" : "") + '" data-id="' + a.id + '">' +
      '<button class="check2' + (done ? " on" : "") + '" data-act="toggle" title="' + (done ? "Reopen" : "Complete") + '"><svg viewBox="0 0 24 24" fill="none"><path d="m5 13 4 4 10-11"/></svg></button>' +
      '<div class="ameta">' +
        '<div class="atitle">' + esc(a.title) + "</div>" +
        '<div class="asub">' + (a.class ? '<span class="chip">' + esc(a.class) + "</span>" : "") + dueChip(a) + impChip(a) + (subs ? "<span>" + subs + "</span>" : "") + "<span>" + esc(a.estimatedMinutes || 60) + " min estimated</span>" + "</div>" +
      "</div>" +
      '<button class="kebab" data-act="menu" title="More"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg></button>' +
      "</div>";
  }
  function emptyHtml() {
    var msg = data.length ? "No assignments match these filters." : "No assignments yet.";
    var hint = data.length ? "Try clearing a filter." : "Add your first assignment to start earning XP and coins.";
    return '<div class="list-empty"><div class="ic pix">' + SA.icon("assignment") + '</div>' +
      '<h3 style="margin:0 0 6px;font-size:17px;color:var(--ink)">' + msg + "</h3><p style=\"margin:0;color:var(--body)\">" + hint + "</p></div>";
  }

  // Attach handlers to the freshly rendered toolbar + list. The search box and dropdowns only
  // change `filt` and call renderListOnly() (cheap — just the list), while switching tabs
  // does a full render() so the toolbar's active states update too.
  function wire() {
    $("#a-add").onclick = function () { openForm(null); };
    $("#a-q").oninput = function () { filt.q = this.value; renderListOnly(); };
    $("#a-cls").onchange = function () { filt.cls = this.value; renderListOnly(); };
    $("#a-due").onchange = function () { filt.due = this.value; renderListOnly(); };
    $("#a-sort").onchange = function () { filt.sort = this.value; renderListOnly(); };
    $("#a-tabs").onclick = function (e) { var b = e.target.closest("[data-tab]"); if (b) { filt.tab = b.getAttribute("data-tab"); render(); } };
    $("#a-list").onclick = onListClick;
  }
  function renderListOnly() { $("#a-list").innerHTML = (function () { var r = visible(); return r.length ? r.map(rowHtml).join("") : emptyHtml(); })(); }

  // One click handler for the whole list (event delegation). We figure out which row was
  // clicked, then which part: the check toggles complete/reopen, the kebab opens the menu,
  // and a click anywhere else on the row opens the details modal.
  function onListClick(e) {
    var row = e.target.closest(".arow"); if (!row) return;
    var id = row.getAttribute("data-id"), a = byId(id);
    var act = (e.target.closest("[data-act]") || {}).getAttribute && e.target.closest("[data-act]").getAttribute("data-act");
    if (act === "toggle") { e.stopPropagation(); a.status === "completed" ? reopen(a) : complete(a); return; }
    if (act === "menu") { e.stopPropagation(); openMenu(e.target.closest(".kebab"), a); return; }
    openDetails(a);
  }
  function byId(id) { return data.filter(function (a) { return a.id === id; })[0]; }

  // ── actions ──
  // THE REWARD FLOW (read this to understand how XP/coins work). We don't calculate any
  // reward here — we just ask the server to complete the assignment. The server decides the
  // reward and, crucially, won't pay twice for the same assignment, so the UI only reflects
  // what comes back. The response carries an updated `profile` (hand it to SA.setProfile so
  // the topbar/dashboard repaint) and a `reward` object. reward.awarded tells us whether
  // coins/XP were actually granted this time (false = already rewarded before). If the
  // student crossed a level boundary (newLevel > oldLevel) we pop a second "Level up!" toast.
  async function complete(a) {
    var r = await SA.api("/api/assignments/" + a.id + "/complete", { method: "POST" });
    if (!r.ok) { SA.toast((r.data && r.data.error) || "Couldn't complete.", "bad"); return; }
    if (r.data.profile) SA.setProfile(r.data.profile);
    var rw = r.data.reward || {};
    if (rw.awarded) {
      SA.toast("Completed!  +" + rw.xp + " XP · +" + rw.coins + " coins", "gold");
      if (rw.newLevel > rw.oldLevel) setTimeout(function () { SA.toast("Level up! You're Level " + rw.newLevel + " (+" + rw.levelBonus + " coins)", "gold"); }, 700);
    } else {
      SA.toast("Marked complete (already rewarded).", "good");
    }
    await load(); render(); closeModal();
  }
  // Reopen a completed assignment. The server does NOT claw back coins/XP already earned —
  // reopening just flips the status so it shows as active again. (That's why completing it
  // again later won't re-pay: see the reward flow above.)
  async function reopen(a) {
    var r = await SA.api("/api/assignments/" + a.id + "/reopen", { method: "POST" });
    if (!r.ok) { SA.toast("Couldn't reopen.", "bad"); return; }
    SA.toast("Reopened — no reward changes.", "good");
    await load(); render(); closeModal();
  }
  // Make a copy of an assignment (server assigns the new one a fresh id, un-completed).
  async function duplicate(a) {
    var r = await SA.api("/api/assignments/" + a.id + "/duplicate", { method: "POST" });
    if (!r.ok) { SA.toast("Couldn't duplicate.", "bad"); return; }
    SA.toast("Duplicated.", "good"); await load(); render();
  }
  // Delete, behind a confirm dialog. Note the message tells the student their past rewards
  // stay put — deleting an assignment never touches coins/XP already earned.
  function del(a) {
    openConfirm("Delete assignment?", "“" + a.title + "” and its subtasks will be permanently deleted. Its past rewards stay on your account.", "Delete", async function () {
      var r = await SA.api("/api/assignments/" + a.id, { method: "DELETE" });
      if (!r.ok) { SA.toast("Couldn't delete.", "bad"); return; }
      SA.toast("Deleted.", "good"); closeModal(); await load(); render();
    });
  }

  // ── kebab menu ──
  // The little Edit/Duplicate/Delete popup off the "⋮" button. We create it as a fixed-
  // position floating element and place it just under the button via getBoundingClientRect,
  // nudging left if it'd run off the right edge. One outside-click (registered on the next
  // tick so this very click doesn't instantly close it) tears it down again.
  function openMenu(anchor, a) {
    closeFloat();
    var m = document.createElement("div");
    m.className = "pop menu"; m.id = "a-float";
    m.style.position = "fixed"; m.style.zIndex = "55";
    m.innerHTML =
      '<button class="mi" data-m="edit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 20h4L18 10l-4-4L4 16v4Z"/><path d="M13 7l4 4"/></svg>Edit</button>' +
      '<button class="mi" data-m="dup"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/></svg>Duplicate</button>' +
      '<button class="mi" data-m="del" style="color:var(--red)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M5 7h14M9 7V5h6v2M7 7l1 13h8l1-13"/></svg>Delete</button>';
    document.body.appendChild(m);
    var r = anchor.getBoundingClientRect();
    m.style.minWidth = "160px";
    m.style.top = (r.bottom + 6) + "px";
    m.style.left = Math.min(r.left, window.innerWidth - 180) + "px";
    m.onclick = function (e) {
      var b = e.target.closest("[data-m]"); if (!b) return;
      var act = b.getAttribute("data-m"); closeFloat();
      if (act === "edit") openForm(a); else if (act === "dup") duplicate(a); else if (act === "del") del(a);
    };
    setTimeout(function () { document.addEventListener("click", closeFloat, { once: true }); }, 0);
  }
  function closeFloat() { var f = $("#a-float"); if (f) f.remove(); }

  // ── modal plumbing ──
  // Shared machinery for the pop-up dialogs (add/edit form, details, confirm). openModal
  // drops a full-screen overlay with your dialog node inside; clicking the dim backdrop or
  // pressing Escape routes through tryCancel. `onCancel` is an optional hook a dialog can set
  // (the add/edit form uses it to warn about unsaved changes) — if it's null we just close.
  // modalShell builds the standard framed dialog (titlebar with an X, body, optional footer).
  var ov;
  function openModal(node) {
    closeModal();
    ov = document.createElement("div"); ov.className = "ov";
    ov.appendChild(node);
    ov.addEventListener("mousedown", function (e) { if (e.target === ov) tryCancel(); });
    document.addEventListener("keydown", escClose);
    document.body.appendChild(ov);
  }
  function escClose(e) { if (e.key === "Escape") tryCancel(); }
  var onCancel = null;
  function tryCancel() { if (onCancel) onCancel(); else closeModal(); }
  function closeModal() { if (ov) { ov.remove(); ov = null; } onCancel = null; document.removeEventListener("keydown", escClose); }

  function modalShell(title, bodyHtml, footHtml) {
    var m = document.createElement("div"); m.className = "modal";
    m.innerHTML = '<div class="modal-head"><h3>' + esc(title) + '</h3><button class="x" data-x><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>' +
      '<div class="modal-body">' + bodyHtml + "</div>" + (footHtml ? '<div class="modal-foot">' + footHtml + "</div>" : "");
    m.querySelector("[data-x]").onclick = tryCancel;
    return m;
  }

  // ── add / edit form ──
  // The one form for both creating and editing. If `a` has an id we're editing (PUT),
  // otherwise we're adding (POST). We build the fields, pre-fill them from `a`, and wire the
  // dynamic subtask rows. A `dirty` flag tracks whether anything was typed so cancelling
  // can prompt "Discard your changes?". On save we gather the fields into a DTO, send it, and
  // either call the `onSaved` callback (when opened from another tab) or reload + re-render.
  function openForm(a, onSaved) {
    var isEdit = !!(a && a.id); a = a || { subtasks: [] };
    var reminders = [["none", "No reminder"], ["at", "At due time"], ["10m", "10 min before"], ["1h", "1 hour before"], ["1d", "1 day before"]];
    var body =
      '<div class="fgrid">' +
      fld("full", "Title *", '<input id="f-title" value="' + esc(a.title || "") + '" placeholder="e.g. Lab report 3"/>') +
      fld("", "Class", '<input id="f-class" value="' + esc(a.class || "") + '" placeholder="e.g. Biology 101"/>') +
      fld("", "Reminder", '<select id="f-rem">' + reminders.map(function (r) { return '<option value="' + r[0] + '"' + ((a.reminder || "none") === r[0] ? " selected" : "") + ">" + r[1] + "</option>"; }).join("") + "</select>") +
      fld("", "Due date", '<input type="date" id="f-due" value="' + esc(a.due || "") + '"/>') +
      fld("", "Estimated work (minutes)", '<input type="number" id="f-effort" min="15" max="600" step="15" value="' + esc(a.estimatedMinutes || 60) + '"/>') +
      fld("", "Importance", '<select id="f-imp">' + [[1, "Low"], [2, "Medium"], [3, "High"]].map(function (o) { return '<option value="' + o[0] + '"' + ((a.importance || 2) === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>") +
      fld("", "Due time", '<input type="time" id="f-time" value="' + esc(a.dueTime || "") + '"/>') +
      fld("full", "Description", '<textarea id="f-desc" placeholder="Details, instructions, links…">' + esc(a.description || "") + "</textarea>") +
      '<div class="fld2 full"><label>Subtasks</label><div class="subtasks" id="f-subs"></div><button type="button" class="addsub" id="f-addsub">+ Add subtask</button></div>' +
      "</div>";
    var foot = '<button class="btn ghost" data-cancel>Cancel</button><button class="btn" id="f-save">' + (isEdit ? "Save changes" : "Add assignment") + "</button>";
    var m = modalShell(isEdit ? "Edit assignment" : "New assignment", body, foot);
    openModal(m);

    (a.subtasks || []).forEach(function (s) { addSubRow(s.text, s.done, s.id); });
    m.querySelector("#f-addsub").onclick = function () { addSubRow("", false); };
    m.querySelector("[data-cancel]").onclick = tryCancel;

    var dirty = false;
    m.querySelector(".modal-body").addEventListener("input", function () { dirty = true; });
    onCancel = function () { if (dirty) { if (confirm("Discard your changes?")) closeModal(); } else closeModal(); };

    m.querySelector("#f-save").onclick = async function () {
      var title = m.querySelector("#f-title");
      if (!title.value.trim()) { title.classList.add("bad"); title.focus(); return; }
      var effort = Number(m.querySelector("#f-effort").value);
      if (!Number.isFinite(effort) || effort < 15 || effort > 600) {
        SA.toast("Estimated work must be 15–600 minutes.", "bad"); return;
      }
      var subs = Array.prototype.slice.call(m.querySelectorAll("#f-subs .subrow")).map(function (r) {
        return { id: r.getAttribute("data-sid") || "", text: r.querySelector("input.stext").value, done: r.querySelector(".sc").classList.contains("on") };
      }).filter(function (s) { return s.text.trim(); });
      var dto = {
        title: title.value, class: m.querySelector("#f-class").value, due: m.querySelector("#f-due").value,
        dueTime: m.querySelector("#f-time").value, description: m.querySelector("#f-desc").value,
        reminder: m.querySelector("#f-rem").value, subtasks: subs,
        estimatedMinutes: Math.round(effort),
        importance: Number(m.querySelector("#f-imp").value) || 2,
      };
      var btn = this; btn.disabled = true; btn.textContent = "Saving…";
      var r = isEdit ? await SA.api("/api/assignments/" + a.id, { method: "PUT", body: dto })
                     : await SA.api("/api/assignments", { method: "POST", body: dto });
      if (!r.ok) { btn.disabled = false; btn.textContent = "Save"; SA.toast((r.data && r.data.error) || "Couldn't save.", "bad"); return; }
      SA.toast(isEdit ? "Saved." : "Assignment added.", "good");
      closeModal();
      if (onSaved) { onSaved(); }
      else if (root) { await load(); render(); }
    };
    title_focus(m);
  }
  function title_focus(m) { var t = m.querySelector("#f-title"); if (t) setTimeout(function () { t.focus(); }, 40); }
  function fld(extra, label, inner) { return '<div class="fld2 ' + extra + '"><label>' + label + "</label>" + inner + "</div>"; }
  // Add one editable subtask row to the form. Each row carries its own id (data-sid) when it
  // already exists on the server, a toggleable done checkbox, a text input, and a remove (×)
  // button. On save, openForm reads these rows back out of the DOM.
  function addSubRow(text, done, id) {
    var wrap = $("#f-subs"); if (!wrap) return;
    var row = document.createElement("div"); row.className = "subrow"; if (id) row.setAttribute("data-sid", id);
    row.innerHTML = '<button type="button" class="sc' + (done ? " on" : "") + '"><svg viewBox="0 0 24 24" fill="none"><path d="m5 13 4 4 10-11"/></svg></button>' +
      '<input class="stext" value="' + esc(text || "") + '" placeholder="Subtask…"/>' +
      '<button type="button" class="rm" title="Remove">&times;</button>';
    row.querySelector(".sc").onclick = function () { this.classList.toggle("on"); };
    row.querySelector(".rm").onclick = function () { row.remove(); };
    wrap.appendChild(row);
  }

  // ── details ──
  // Read-only view of an assignment (opened by clicking a row). Shows class/due/status,
  // description, and subtasks you can tick off in place. The footer buttons jump to the
  // tutor ("Study this topic"), open the edit form, or complete/reopen. Subtask ticks here
  // save immediately via toggleSub without closing the modal.
  function openDetails(a) {
    var subsHtml = (a.subtasks && a.subtasks.length)
      ? '<div class="subtasks">' + a.subtasks.map(function (s) {
          return '<div class="subrow view" data-sid="' + s.id + '"><button class="sc' + (s.done ? " on" : "") + '" data-sub><svg viewBox="0 0 24 24" fill="none"><path d="m5 13 4 4 10-11"/></svg></button><span class="' + (s.done ? "done" : "") + '">' + esc(s.text) + "</span></div>";
        }).join("") + "</div>"
      : '<p style="color:var(--muted);font-size:13px;margin:0">No subtasks.</p>';
    var done = a.status === "completed";
    var body =
      '<div class="dl"><b>Class:</b> ' + (esc(a.class) || "—") + "</div>" +
      '<div class="dl"><b>Due:</b> ' + (a.due ? fmtDate(a.due) + (a.dueTime ? " · " + fmtTime(a.dueTime) : "") : "No due date") + "</div>" +
      '<div class="dl"><b>Status:</b> ' + (done ? "Completed" : "Active") + "</div>" +
      (a.description ? '<div class="detail-sec"><h4>Description</h4><div style="font-size:13.5px;line-height:1.6;color:var(--body)">' + esc(a.description) + "</div></div>" : "") +
      '<div class="detail-sec"><h4>Subtasks</h4>' + subsHtml + "</div>";
    var foot =
      '<button class="btn ghost" data-study>Study this topic</button>' +
      '<button class="btn ghost" data-edit>Edit</button>' +
      (done ? '<button class="btn ghost" data-reopen>Reopen</button>' : '<button class="btn" data-complete>Complete</button>');
    var m = modalShell(a.title, body, foot);
    openModal(m);
    onCancel = null;
    m.querySelectorAll("[data-sub]").forEach(function (b) {
      b.onclick = function () { toggleSub(a, b.closest(".subrow").getAttribute("data-sid"), b); };
    });
    var q = function (s) { return m.querySelector(s); };
    if (q("[data-study]")) q("[data-study]").onclick = function () { closeModal(); SA.setTab("tutor"); };
    if (q("[data-edit]")) q("[data-edit]").onclick = function () { openForm(a); };
    if (q("[data-complete]")) q("[data-complete]").onclick = function () { complete(a); };
    if (q("[data-reopen]")) q("[data-reopen]").onclick = function () { reopen(a); };
  }
  // Tick/untick a subtask from the details view. We flip the UI right away for snappiness,
  // then PUT the whole assignment (with the updated subtasks) and store the server's version
  // back onto `a`. Note: completing all subtasks does NOT auto-complete the assignment or
  // pay a reward — that only happens through complete() above.
  async function toggleSub(a, sid, btn) {
    btn.classList.toggle("on");
    var span = btn.nextElementSibling; if (span) span.classList.toggle("done");
    var subs = a.subtasks.map(function (s) { return { id: s.id, text: s.text, done: s.id === sid ? btn.classList.contains("on") : s.done }; });
    var dto = { title: a.title, class: a.class, due: a.due, dueTime: a.dueTime, description: a.description, reminder: a.reminder, subtasks: subs, estimatedMinutes: a.estimatedMinutes, importance: a.importance };
    var r = await SA.api("/api/assignments/" + a.id, { method: "PUT", body: dto });
    if (r.ok) { a.subtasks = r.data.subtasks; }
  }

  // ── confirm ──
  // Generic yes/no dialog used before destructive actions (the OK button is styled red).
  // Pass the text and a callback to run when the user confirms.
  function openConfirm(title, msg, okLabel, onOk) {
    var m = modalShell(title, '<p style="margin:0;font-size:13.5px;line-height:1.6;color:var(--body)">' + esc(msg) + "</p>",
      '<button class="btn ghost" data-cancel>Cancel</button><button class="btn" data-ok style="background:var(--red);color:#fff">' + esc(okLabel) + "</button>");
    openModal(m); onCancel = null;
    m.querySelector("[data-cancel]").onclick = closeModal;
    m.querySelector("[data-ok]").onclick = onOk;
  }
})();
