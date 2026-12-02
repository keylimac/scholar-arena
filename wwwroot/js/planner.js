(function () {
  "use strict";
  var SA = window.SA, esc = SA.esc;
  var root, windows = [], suggestions = [], planned = [], loading = false, dirty = false;
  var DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  var $ = function (s, r) { return (r || root).querySelector(s); };
  SA.register("planner", show);

  function localDate(d) {
    function pad(n) { return String(n).padStart(2, "0"); }
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function localNow() {
    var d = new Date();
    return localDate(d) + "T" + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }
  async function show() {
    root = document.querySelector('.tab[data-tab="planner"]');
    var results = await Promise.all([SA.api("/api/study/availability"), SA.api("/api/study/planned")]);
    windows = results[0].ok ? results[0].data.windows || [] : [];
    planned = results[1].ok ? results[1].data || [] : [];
    if (!results[0].ok || !results[1].ok) SA.toast("Couldn't load your study plan. Check the database.", "bad");
    render();
  }
  function error(r, fallback) { return (r.data && r.data.error) || fallback; }
  function availabilityRow(w, i) {
    return '<div class="plan-window"><span><b>' + DAYS[w.day] + '</b> · ' + esc(w.start) + '–' + esc(w.end) +
      '</span><button class="btn ghost" type="button" data-remove="' + i + '">Remove</button></div>';
  }
  function editableFields(item, i, group) {
    return '<div class="plan-time"><label>Date <input aria-label="Study date" type="date" data-field="date" value="' + esc(item.date) + '"/></label>' +
      '<label>Start <input aria-label="Start time" type="time" data-field="start" value="' + esc(item.start) + '"/></label>' +
      '<label>End <input aria-label="End time" type="time" data-field="end" value="' + esc(item.end) + '"/></label></div>';
  }
  function suggestionRow(s, i) {
    return '<div class="plan-session" data-suggestion="' + i + '"><div class="plan-session-head"><strong>' + esc(s.title) +
      '</strong>' + (s.class ? '<span class="chip">' + esc(s.class) + '</span>' : '') + '</div>' +
      '<p>' + esc(s.reason) + '</p>' + editableFields(s, i, "suggestion") +
      '<button class="btn" type="button" data-accept="' + i + '">Save to calendar</button></div>';
  }
  function plannedRow(s, i) {
    return '<div class="plan-session" data-planned="' + i + '"><div class="plan-session-head"><strong>' + esc(s.title) +
      '</strong>' + (s.class ? '<span class="chip">' + esc(s.class) + '</span>' : '') + '</div>' +
      editableFields(s, i, "planned") + '<div class="plan-actions">' +
      '<button class="btn" type="button" data-update="' + i + '">Save changes</button>' +
      '<button class="btn ghost" type="button" data-delete="' + i + '">Delete session</button></div></div>';
  }
  function render() {
    root.innerHTML = '<div class="sec-head"><h2>Study Planner</h2><button class="btn ghost" id="plan-calendar">View calendar</button></div>' +
      '<p class="plan-intro">Set the times you are free each week. The planner uses unfinished assignments, their estimated minutes and due dates, class meetings, and calendar events to suggest study blocks.</p>' +
      '<div class="card plan-card"><h3>1. Weekly availability</h3>' +
      '<p>Add one or more time ranges on the days you can study. Times use your local clock.</p>' +
      '<div id="plan-windows">' + (windows.length ? windows.map(availabilityRow).join('') : '<p>No availability saved yet.</p>') + '</div>' +
      '<div class="plan-time plan-new"><label>Day <select id="plan-day">' + DAYS.map(function (d, i) { return '<option value="' + i + '">' + d + '</option>'; }).join('') + '</select></label>' +
      '<label>From <input type="time" id="plan-from" value="18:00"/></label>' +
      '<label>Until <input type="time" id="plan-until" value="20:00"/></label></div>' +
      '<div class="plan-actions"><button class="btn ghost" type="button" id="plan-add">Add time</button>' +
      '<button class="btn" type="button" id="plan-save">Save availability</button></div></div>' +
      '<div class="card plan-card"><h3>2. Recommended sessions</h3>' +
      '<p>Study suggestions are previews. You can adjust their dates/times before saving. Regenerating never deletes existing sessions.</p>' +
      '<div class="plan-actions"><button class="btn" id="plan-generate">Recommend next 7 days</button></div>' +
      '<div id="plan-suggestions">' + (suggestions.length ? suggestions.map(suggestionRow).join('') : '<p>No suggestions yet. Save availability, add unfinished assignments with deadlines, then generate.</p>') + '</div></div>' +
      '<div class="card plan-card"><h3>3. Saved study sessions</h3><p>Edit the date or time, or delete a session. Saved study blocks also appear on your Calendar.</p>' +
      '<div id="plan-saved">' + (planned.length ? planned.map(plannedRow).join('') : '<p>No saved sessions yet.</p>') + '</div></div>';
    $("#plan-calendar").onclick = function () { SA.setTab("calendar"); };
    $("#plan-add").onclick = addWindow;
    $("#plan-save").onclick = saveAvailability;
    $("#plan-generate").onclick = generate;
    $("#plan-windows").onclick = function (e) {
      var b = e.target.closest("[data-remove]");
      if (!b) return;
      windows.splice(Number(b.getAttribute("data-remove")), 1);
      dirty = true; render(); persist();
    };
    $("#plan-suggestions").onclick = function (e) {
      var b = e.target.closest("[data-accept]");
      if (b) accept(Number(b.getAttribute("data-accept")), b);
    };
    $("#plan-saved").onclick = function (e) {
      var update = e.target.closest("[data-update]"), del = e.target.closest("[data-delete]");
      if (update) editSession(Number(update.getAttribute("data-update")), update);
      if (del) deleteSession(Number(del.getAttribute("data-delete")), del);
    };
  }
  function addWindow() {
    var day = +$("#plan-day").value, start = $("#plan-from").value, end = $("#plan-until").value;
    if (!start || !end || start >= end || (minutes(end) - minutes(start)) < 30) {
      SA.toast("Choose a time range of at least 30 minutes.", "bad"); return;
    }
    if (windows.some(function (w) { return w.day === day && start < w.end && end > w.start; })) {
      SA.toast("That availability overlaps an existing time range.", "bad"); return;
    }
    windows.push({ day: day, start: start, end: end });
    windows.sort(function (a, b) { return a.day - b.day || a.start.localeCompare(b.start); });
    dirty = true; render(); persist();
  }
  function minutes(t) { return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); }
  async function persist(quiet) {
    try {
      var r = await SA.api("/api/study/availability", { method: "PUT", body: { windows: windows } });
      if (r.ok) { dirty = false; if (!quiet) SA.toast("Availability saved.", "good"); return true; }
      SA.toast(error(r, "Could not save availability."), "bad");
    } catch (_) { SA.toast("Cannot reach the server.", "bad"); }
    return false;
  }
  async function saveAvailability() {
    var button = $("#plan-save"); button.disabled = true;
    await persist();
    if (button.isConnected) button.disabled = false;
  }
  async function generate() {
    if (loading) return;
    loading = true; var b = $("#plan-generate"); b.disabled = true; b.textContent = "Working…";
    try {
      if (dirty && !(await persist(true))) return;
      var r = await SA.api("/api/study/recommendations", {
        method: "POST", body: { startDate: localDate(new Date()), days: 7, localNow: localNow() }
      });
      if (!r.ok) SA.toast(error(r, "Could not create suggestions."), "bad");
      else {
        suggestions = r.data.suggestions || [];
        if (!suggestions.length) SA.toast("No free time found. Try adding availability or assignments.", "bad");
        render();
      }
    } catch (_) { SA.toast("Cannot reach the server.", "bad"); }
    finally { loading = false; if (b.isConnected) { b.disabled = false; b.textContent = "Recommend next 7 days"; } }
  }
  function values(row) {
    return { date: $('[data-field="date"]', row).value,
      start: $('[data-field="start"]', row).value,
      end: $('[data-field="end"]', row).value };
  }
  async function accept(i, button) {
    var s = suggestions[i], row = button.closest("[data-suggestion]");
    if (!s || !row) return;
    button.disabled = true;
    try {
      var r = await SA.api("/api/study/planned", { method: "POST", body: Object.assign({ assignmentId: s.assignmentId }, values(row)) });
      if (!r.ok) { SA.toast(error(r, "Could not save study session."), "bad"); return; }
      suggestions.splice(i, 1);
      var refreshed = await SA.api("/api/study/planned");
      if (refreshed.ok && Array.isArray(refreshed.data)) planned = refreshed.data;
      else planned.push(r.data);
      SA.toast("Saved to calendar.", "good"); render();
    } catch (_) { SA.toast("Cannot reach the server.", "bad"); }
    finally { button.disabled = false; }
  }
  async function editSession(i, button) {
    var s = planned[i], row = button.closest("[data-planned]"); if (!s || !row) return;
    button.disabled = true;
    try {
      var r = await SA.api("/api/study/planned/" + encodeURIComponent(s.id), {
        method: "PUT", body: Object.assign({ assignmentId: s.assignmentId }, values(row))
      });
      if (!r.ok) { SA.toast(error(r, "Couldn't reschedule session."), "bad"); return; }
      planned[i] = r.data;
      SA.toast("Study session updated.", "good"); render();
    } catch (_) { SA.toast("Cannot reach the server.", "bad"); }
    finally { button.disabled = false; }
  }
  async function deleteSession(i, button) {
    var s = planned[i]; if (!s || !confirm("Delete this study session from your calendar?")) return;
    button.disabled = true;
    try {
      var r = await SA.api("/api/study/planned/" + encodeURIComponent(s.id), { method: "DELETE" });
      if (!r.ok) { SA.toast(error(r, "Couldn't delete session."), "bad"); return; }
      planned.splice(i, 1); SA.toast("Session deleted.", "good"); render();
    } catch (_) { SA.toast("Cannot reach the server.", "bad"); }
    finally { button.disabled = false; }
  }
})();
