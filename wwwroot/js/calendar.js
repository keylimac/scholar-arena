(function () {
  "use strict";
  var SA = window.SA;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = SA.esc;
  var DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  var DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var TYPEC = { event: "#2F7DC4", study: "#2FA36B", exam: "#D5484D", personal: "#7B5BC6", assignment: "#E7A700", class: "#64748B" };

  var root, view = "month", cursor = new Date(), selDate = iso(new Date());
  var events = [], assignments = [], classes = [], weekly = null, hidden = {};
  SA.register("calendar", show);

  async function show() {
    root = $('.tab[data-tab="calendar"]');
    var e = await SA.api("/api/events"); events = e.ok ? e.data : [];
    var a = await SA.api("/api/assignments"); assignments = a.ok ? a.data : [];
    var c = await SA.api("/api/classes"); classes = c.ok ? c.data : [];
    var w = await SA.api("/api/study/weekly"); weekly = w.ok ? w.data : null;
    render();
  }

  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function parse(s) { return new Date(s + "T00:00:00"); }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function sameMonth(d, c) { return d.getMonth() === c.getMonth() && d.getFullYear() === c.getFullYear(); }
  function isToday(s) { return s === iso(new Date()); }
  function startOfWeek(d) { return addDays(d, -(((d.getDay() + 6) % 7))); }

  function classColor(name) { var c = classes.filter(function (x) { return x.name === name; })[0]; return c ? c.color : null; }
  function hiddenClass(name) { return name && hidden[name]; }
  function itemsFor(s) {
    var out = [], d = parse(s);
    events.forEach(function (e) {
      if (!occurs(e, s) || hiddenClass(e.class)) return;
      out.push({ kind: "event", ev: e, title: e.title, type: e.type, cls: e.class, start: e.start, end: e.end, color: (e.class && classColor(e.class)) || TYPEC[e.type] || TYPEC.event });
    });
    assignments.forEach(function (a) {
      if (a.due !== s || hiddenClass(a.class)) return;
      out.push({ kind: "assignment", a: a, title: a.title, cls: a.class, start: a.dueTime || "23:59", color: TYPEC.assignment, done: a.status === "completed" });
    });
    var wd = DAYS[(d.getDay() + 6) % 7];
    classes.filter(function (c) { return !c.archived; }).forEach(function (c) {
      if ((c.days || []).indexOf(wd) < 0 || hiddenClass(c.name)) return;
      out.push({ kind: "class", c: c, title: c.name, cls: c.name, start: c.start, end: c.end, color: c.color });
    });
    out.sort(function (x, y) { return (x.start || "99:99").localeCompare(y.start || "99:99"); });
    return out;
  }
  function occurs(e, s) {
    if (e.repeat === "none" || !e.repeat) return e.date === s;
    var d0 = parse(e.date), d = parse(s); if (d < d0) return false;
    if (e.repeat === "daily") return true;
    if (e.repeat === "weekly") return d0.getDay() === d.getDay();
    return e.date === s;
  }

  function render() {
    root.innerHTML =
      '<div class="sec-head"><h2>Calendar</h2><button class="btn" id="cal-add"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 5v14M5 12h14"/></svg>Add event</button></div>' +
      '<div class="cal-controls">' +
        '<button class="my" id="cal-my">' + MONTHS[cursor.getMonth()] + " " + cursor.getFullYear() + "</button>" +
        '<button class="nav2" id="cal-prev"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m15 6-6 6 6 6"/></svg></button>' +
        '<button class="btn ghost" id="cal-today" style="height:36px">Today</button>' +
        '<button class="nav2" id="cal-next"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m9 6 6 6-6 6"/></svg></button>' +
        '<div class="seg" style="margin-left:auto">' + vt("month", "Month") + vt("week", "Week") + vt("day", "Day") + "</div>" +
      "</div>" +
      '<div class="cal-layout"><div id="cal-main"></div>' +
        '<aside><div id="cal-filters"></div><div class="card weekgoal" id="cal-week"></div><div class="agenda" id="cal-agenda"></div></aside></div>';
    $("#cal-add").onclick = function () { openEvent(null, selDate); };
    $("#cal-prev").onclick = function () { step(-1); };
    $("#cal-next").onclick = function () { step(1); };
    $("#cal-today").onclick = function () { cursor = new Date(); selDate = iso(new Date()); render(); };
    $("#cal-my").onclick = pickMonth;
    $(".cal-controls .seg").onclick = function (e) { var b = e.target.closest("[data-v]"); if (b) { view = b.getAttribute("data-v"); render(); } };
    if (view === "month") renderMonth(); else if (view === "week") renderWeek(); else renderDay();
    renderFilters(); renderWeekGoal(); renderAgenda();
  }
  function vt(k, l) { return '<button data-v="' + k + '"' + (view === k ? ' class="on"' : "") + ">" + l + "</button>"; }
  function step(n) {
    if (view === "month") cursor = new Date(cursor.getFullYear(), cursor.getMonth() + n, 1);
    else cursor = addDays(cursor, n * (view === "week" ? 7 : 1));
    render();
  }
  function pickMonth() {
    var inp = document.createElement("input"); inp.type = "month"; inp.value = cursor.getFullYear() + "-" + pad(cursor.getMonth() + 1);
    inp.style.position = "fixed"; inp.style.left = "-999px"; document.body.appendChild(inp);
    inp.onchange = function () { if (inp.value) { var p = inp.value.split("-"); cursor = new Date(+p[0], +p[1] - 1, 1); render(); } inp.remove(); };
    inp.focus(); try { inp.showPicker(); } catch (_) { inp.click(); }
  }

  function renderMonth() {
    var first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    var gstart = startOfWeek(first);
    var cells = "";
    for (var i = 0; i < 42; i++) {
      var d = addDays(gstart, i), s = iso(d), items = itemsFor(s);
      var pills = items.slice(0, 3).map(function (it) {
        return '<div class="pm' + (it.done ? " done" : "") + '" style="background:' + it.color + '14;color:' + shade(it.color) + '"><span class="d" style="background:' + it.color + '"></span>' + esc(it.title) + "</div>";
      }).join("");
      var more = items.length > 3 ? '<span class="more">+' + (items.length - 3) + " more</span>" : "";
      cells += '<div class="cal-cell' + (sameMonth(d, cursor) ? "" : " out") + (isToday(s) ? " today" : "") + (s === selDate ? " sel" : "") + '" data-d="' + s + '">' +
        '<span class="dn">' + d.getDate() + "</span>" + pills + more + "</div>";
    }
    $("#cal-main").innerHTML = '<div class="cal-grid"><div class="cal-dow">' + DAYS.map(function (w) { return "<span>" + w.toUpperCase() + "</span>"; }).join("") + '</div><div class="cal-weeks">' + cells + "</div></div>";
    $(".cal-weeks").onclick = function (e) { var c = e.target.closest("[data-d]"); if (c) { selDate = c.getAttribute("data-d"); render(); } };
  }
  function renderWeek() {
    var ws = startOfWeek(cursor), cols = "";
    for (var i = 0; i < 7; i++) {
      var d = addDays(ws, i), s = iso(d), items = itemsFor(s);
      cols += '<div class="wcol"><div class="wh' + (isToday(s) ? " today" : "") + '" data-d="' + s + '" style="cursor:pointer">' + DOW[d.getDay()] + " " + d.getDate() + "</div>" +
        items.map(function (it) { return '<div class="pm' + (it.done ? " done" : "") + '" style="background:' + it.color + '14;color:' + shade(it.color) + ';margin-bottom:4px" data-d="' + s + '"><span class="d" style="background:' + it.color + '"></span>' + esc(it.title) + "</div>"; }).join("") +
        (items.length ? "" : '<div style="font-size:11px;color:var(--muted);text-align:center;padding:10px 0">—</div>') + "</div>";
    }
    $("#cal-main").innerHTML = '<div class="cal-week">' + cols + "</div>";
    $(".cal-week").onclick = function (e) { var c = e.target.closest("[data-d]"); if (c) { selDate = c.getAttribute("data-d"); render(); } };
  }
  function renderDay() {
    selDate = iso(cursor);
    $("#cal-main").innerHTML = '<div class="agenda"><div class="ad">' + parse(selDate).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) + "</div>" + agendaItems(selDate) + "</div>";
    wireAgenda($("#cal-main"));
  }

  function renderFilters() {
    var names = Array.from(new Set(classes.filter(function (c) { return !c.archived; }).map(function (c) { return c.name; })));
    if (!names.length) { $("#cal-filters").innerHTML = ""; return; }
    $("#cal-filters").innerHTML = '<div class="catfilters">' + names.map(function (n) {
      return '<button data-f="' + esc(n) + '"' + (hidden[n] ? ' class="off"' : "") + '><span class="d" style="background:' + (classColor(n) || "#64748B") + '"></span>' + esc(n) + "</button>";
    }).join("") + "</div>";
    $(".catfilters").onclick = function (e) { var b = e.target.closest("[data-f]"); if (b) { var n = b.getAttribute("data-f"); hidden[n] = !hidden[n]; render(); } };
  }
  function renderWeekGoal() {
    var w = weekly || { count: 0, goal: 5, claimed: false };
    var pct = Math.min(100, Math.round(w.count / w.goal * 100));
    var canClaim = w.count >= w.goal && !w.claimed;
    $("#cal-week").innerHTML = '<div class="wg-top"><b>' + SA.icon("quest-target", "wg-ic") + 'Weekly study goal</b><span style="font-size:12px;color:var(--muted)">' + w.count + " / " + w.goal + " sessions</span></div>" +
      '<div class="track"><i style="width:' + pct + '%"></i></div>' +
      (w.claimed ? '<div style="font-size:12.5px;color:var(--green);font-weight:700">✓ Claimed this week (+100 XP · +50 coins)</div>'
        : canClaim ? '<button class="btn" id="wg-claim" style="width:100%;justify-content:center">Claim +100 XP · +50 coins</button>'
        : '<div style="font-size:12px;color:var(--body)">Finish ' + (w.goal - w.count) + ' more study session' + (w.goal - w.count === 1 ? "" : "s") + ' this week to earn the bonus.</div>');
    var cb = $("#wg-claim"); if (cb) cb.onclick = claimWeekly;
  }
  async function claimWeekly() {
    var r = await SA.api("/api/study/weekly", { method: "POST" });
    if (r.ok && r.data.reward && r.data.reward.awarded) {
      if (r.data.profile) SA.setProfile(r.data.profile);
      SA.toast("Weekly goal met!  +" + r.data.reward.xp + " XP · +" + r.data.reward.coins + " coins", "gold");
      if (r.data.reward.newLevel > r.data.reward.oldLevel) setTimeout(function () { SA.toast("Level up! Level " + r.data.reward.newLevel, "gold"); }, 700);
      var w = await SA.api("/api/study/weekly"); weekly = w.ok ? w.data : weekly; renderWeekGoal();
    } else SA.toast("Not eligible yet.", "bad");
  }
  function renderAgenda() {
    if (view === "day") { $("#cal-agenda").style.display = "none"; return; }
    $("#cal-agenda").style.display = "";
    $("#cal-agenda").innerHTML = '<div class="ad">' + parse(selDate).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) + "</div>" + agendaItems(selDate);
    wireAgenda($("#cal-agenda"));
  }
  function agendaItems(s) {
    var items = itemsFor(s);
    if (!items.length) return '<div style="text-align:center;color:var(--muted);font-size:12.5px;padding:24px 0">Nothing scheduled.</div>';
    return items.map(function (it, i) {
      var kind = it.kind === "assignment" ? "Assignment" : it.kind === "class" ? "Class" : (it.ev && it.ev.source === "planner" ? "Planned study" : (it.type || "event"));
      return '<div class="ag-item" style="border-left-color:' + it.color + '" data-i="' + i + '" data-s="' + s + '">' +
        '<div class="at"><b' + (it.done ? ' style="text-decoration:line-through;color:var(--muted)"' : "") + ">" + esc(it.title) + "</b><span>" + (it.cls ? esc(it.cls) : "") + '</span></div>' +
        '<span class="atime">' + (it.start ? fmtTime(it.start) + (it.end ? "–" + fmtTime(it.end) : "") : "") + '</span>' +
        '<span class="kindtag" style="background:' + it.color + '22;color:' + shade(it.color) + '">' + kind + "</span></div>";
    }).join("");
  }
  function wireAgenda(scope) {
    scope.querySelectorAll("[data-i]").forEach(function (el) {
      el.onclick = function () { var items = itemsFor(el.getAttribute("data-s")); openItem(items[+el.getAttribute("data-i")]); };
    });
  }
  function openItem(it) {
    if (it.kind === "event" && it.ev.source === "planner") openPlannedSession(it.ev);
    else if (it.kind === "event") openEvent(it.ev, it.ev.date);
    else if (it.kind === "assignment") openAssignmentDue(it.a);
    else { SA.toast("Opening " + it.title + " in My Classes.", "good"); SA.setTab("classes"); }
  }

  function openPlannedSession(ev) {
    var body = '<div class="fgrid">' +
      fld("full", "Study session", '<div style="font-weight:700;font-size:14px">' + esc(ev.title) + (ev.class ? " · " + esc(ev.class) : "") + "</div>") +
      fld("full", "Date *", '<input type="date" id="ps-d" value="' + esc(ev.date || "") + '"/>') +
      fld("", "Start *", '<input type="time" id="ps-s" value="' + esc(ev.start || "") + '"/>') +
      fld("", "End *", '<input type="time" id="ps-e" value="' + esc(ev.end || "") + '"/>') +
      '</div><p style="font-size:12px;color:var(--muted);margin:10px 0 0">Sessions are 30–120 minutes and can\'t overlap a class or another calendar event.</p>';
    var foot = '<button class="btn ghost" id="ps-del" style="margin-right:auto;color:var(--red)">Delete</button>' +
      '<button class="btn ghost" id="ps-study">Start study session</button>' +
      '<button class="btn ghost" data-cancel>Cancel</button><button class="btn" id="ps-save">Save changes</button>';
    var m = modalShell("Edit study session", body, foot);
    openModal(m); m.querySelector("[data-cancel]").onclick = closeModal;
    m.querySelector("#ps-study").onclick = function () { closeModal(); SA.setTab("tutor"); };
    m.querySelector("#ps-del").onclick = function () {
      openConfirm("Delete study session?", "\u201c" + ev.title + "\u201d will be removed from your calendar.", "Delete", async function () {
        var r = await SA.api("/api/study/planned/" + encodeURIComponent(ev.id), { method: "DELETE" });
        if (r.ok) { SA.toast("Session deleted.", "good"); closeModal(); await show(); } else SA.toast((r.data && r.data.error) || "Couldn't delete.", "bad");
      });
    };
    m.querySelector("#ps-save").onclick = async function () {
      var d = m.querySelector("#ps-d").value, st = m.querySelector("#ps-s").value, en = m.querySelector("#ps-e").value;
      if (!d || !st || !en || st >= en) { SA.toast("Choose a date and a start time before the end time.", "bad"); return; }
      var btn = this; btn.disabled = true; btn.textContent = "Saving\u2026";
      var r = await SA.api("/api/study/planned/" + encodeURIComponent(ev.id), { method: "PUT", body: { assignmentId: ev.assignmentId, date: d, start: st, end: en } });
      if (!r.ok) { SA.toast((r.data && r.data.error) || "Couldn't save session.", "bad"); btn.disabled = false; btn.textContent = "Save changes"; return; }
      SA.toast("Study session updated.", "good"); closeModal(); await show();
    };
  }

  function openEvent(ev, presetDate) {
    var isEdit = !!(ev && ev.id); ev = ev || { type: "event", date: presetDate || selDate, repeat: "none", reminder: "none" };
    var types = ["event", "study", "exam", "personal"], reps = [["none", "Does not repeat"], ["daily", "Daily"], ["weekly", "Weekly"]];
    var rems = [["none", "No reminder"], ["at", "At start"], ["10m", "10 min before"], ["1h", "1 hour before"], ["1d", "1 day before"]];
    var body = '<div class="fgrid">' +
      fld("full", "Title *", '<input id="ev-t" value="' + esc(ev.title || "") + '" placeholder="e.g. Study group"/>') +
      fld("", "Type", '<select id="ev-type">' + types.map(function (t) { return '<option' + (ev.type === t ? " selected" : "") + ">" + t + "</option>"; }).join("") + "</select>") +
      fld("", "Class", '<select id="ev-c"><option value="">None</option>' + classes.map(function (c) { return '<option' + (ev.class === c.name ? " selected" : "") + ">" + esc(c.name) + "</option>"; }).join("") + "</select>") +
      fld("", "Date *", '<input type="date" id="ev-d" value="' + esc(ev.date || "") + '"/>') +
      fld("", "Repeat", '<select id="ev-rep">' + reps.map(function (r) { return '<option value="' + r[0] + '"' + (ev.repeat === r[0] ? " selected" : "") + ">" + r[1] + "</option>"; }).join("") + "</select>") +
      fld("", "Start", '<input type="time" id="ev-s" value="' + esc(ev.start || "") + '"/>') +
      fld("", "End", '<input type="time" id="ev-e" value="' + esc(ev.end || "") + '"/>') +
      fld("full", "Reminder", '<select id="ev-rem">' + rems.map(function (r) { return '<option value="' + r[0] + '"' + (ev.reminder === r[0] ? " selected" : "") + ">" + r[1] + "</option>"; }).join("") + "</select>") +
      fld("full", "Notes", '<textarea id="ev-n" placeholder="Details…">' + esc(ev.notes || "") + "</textarea>") + "</div>";
    var foot = (isEdit ? '<button class="btn ghost" id="ev-del" style="margin-right:auto;color:var(--red)">Delete</button>' : "") +
      (isEdit && ev.type === "study" ? '<button class="btn ghost" id="ev-study">Start study session</button>' : "") +
      '<button class="btn ghost" data-cancel>Cancel</button><button class="btn" id="ev-save">' + (isEdit ? "Save" : "Add event") + "</button>";
    var m = modalShell(isEdit ? "Edit event" : "New event", body, foot);
    openModal(m); m.querySelector("[data-cancel]").onclick = closeModal;
    if (isEdit) m.querySelector("#ev-del").onclick = function () {
      openConfirm("Delete event?", "“" + ev.title + "” will be removed from your calendar.", "Delete", async function () {
        var r = await SA.api("/api/events/" + ev.id, { method: "DELETE" }); if (r.ok) { SA.toast("Deleted.", "good"); closeModal(); await show(); } else SA.toast("Couldn't delete.", "bad");
      });
    };
    var sb = m.querySelector("#ev-study"); if (sb) sb.onclick = function () { closeModal(); SA.setTab("tutor"); };
    m.querySelector("#ev-save").onclick = async function () {
      var t = m.querySelector("#ev-t"), d = m.querySelector("#ev-d");
      if (!t.value.trim()) { t.classList.add("bad"); return; }
      if (!d.value) { d.classList.add("bad"); return; }
      var dto = { title: t.value, type: m.querySelector("#ev-type").value, class: m.querySelector("#ev-c").value, date: d.value, start: m.querySelector("#ev-s").value, end: m.querySelector("#ev-e").value, repeat: m.querySelector("#ev-rep").value, reminder: m.querySelector("#ev-rem").value, notes: m.querySelector("#ev-n").value };
      this.disabled = true; this.textContent = "Saving…";
      var r = isEdit ? await SA.api("/api/events/" + ev.id, { method: "PUT", body: dto }) : await SA.api("/api/events", { method: "POST", body: dto });
      if (!r.ok) { SA.toast((r.data && r.data.error) || "Couldn't save.", "bad"); return; }
      SA.toast(isEdit ? "Saved." : "Event added.", "good"); closeModal(); await show();
    };
    var t0 = m.querySelector("#ev-t"); if (t0) setTimeout(function () { t0.focus(); }, 40);
  }

  function openAssignmentDue(a) {
    var body = '<div class="dl"><b>Class:</b> ' + (esc(a.class) || "—") + "</div>" +
      '<div class="fgrid" style="margin-top:12px">' + fld("", "Due date", '<input type="date" id="ad-d" value="' + esc(a.due || "") + '"/>') + fld("", "Due time", '<input type="time" id="ad-t" value="' + esc(a.dueTime || "") + '"/>') + "</div>" +
      '<p style="font-size:12px;color:var(--muted);margin:4px 0 0">Changing the due date here updates this assignment everywhere.</p>';
    var foot = '<button class="btn ghost" data-study>Study this topic</button><button class="btn ghost" data-go>Go to Assignments</button><button class="btn" id="ad-save">Save due date</button>';
    var m = modalShell(a.title, body, foot); openModal(m);
    m.querySelector("[data-study]").onclick = function () { closeModal(); SA.setTab("tutor"); };
    m.querySelector("[data-go]").onclick = function () { closeModal(); SA.setTab("assignments"); };
    m.querySelector("#ad-save").onclick = async function () {
      var dto = { title: a.title, class: a.class, due: m.querySelector("#ad-d").value, dueTime: m.querySelector("#ad-t").value, description: a.description, reminder: a.reminder, subtasks: a.subtasks, estimatedMinutes: a.estimatedMinutes, importance: a.importance };
      var r = await SA.api("/api/assignments/" + a.id, { method: "PUT", body: dto });
      if (!r.ok) { SA.toast("Couldn't update.", "bad"); return; }
      SA.toast("Due date updated.", "good"); closeModal(); await show();
    };
  }

  function fmtTime(t) { var p = t.split(":"); var h = +p[0], ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; return h + ":" + p[1] + " " + ap; }
  function fld(extra, label, inner) { return '<div class="fld2 ' + extra + '"><label>' + label + "</label>" + inner + "</div>"; }
  function shade(hex) { return hex; }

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
