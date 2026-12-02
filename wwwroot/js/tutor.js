(function () {
  "use strict";
  var SA = window.SA;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = SA.esc;
  var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };

  var root, classes = [], mode = "explain", selClass = "", planned = [];
  var chat = [];
  var quiz = null, deck = null;
  var timer = { running: false, paused: false, seconds: 0, iv: null, lastAct: 0, rewarded: 0, prompting: false };
  var INACTIVE_MS = 120000;

  SA.register("tutor", show);

  async function show() {
    root = $('.tab[data-tab="tutor"]');
    var r = await SA.api("/api/classes"); classes = (r.ok && Array.isArray(r.data)) ? r.data : [];
    var pl = await SA.api("/api/study/planned"); planned = (pl.ok && Array.isArray(pl.data)) ? pl.data : [];
    render();
  }

  function subject() { return selClass || "general study skills"; }

  function render() {
    var p = SA.getProfile() || {}, eqId = p.equipped || "bucky", c = SA.byId(eqId) || { name: eqId };
    root.innerHTML =
      '<div class="sec-head"><h2>Study Tutor</h2></div>' +
      '<div class="toolbar"><div class="seg" id="t-modes">' +
        mt("explain", "Explain a concept") + mt("quiz", "Practice quiz") + mt("flash", "Flashcards") + '</div></div>' +
      '<div class="tutor-layout">' +
        '<div class="card tutor-main" id="t-main"></div>' +
        '<aside class="tutor-side">' +
          '<div class="card" style="padding:14px"><label style="font-size:12px;font-weight:700;color:var(--body);display:block;margin-bottom:7px">Class</label>' +
            '<select class="selectw" id="t-class" style="width:100%"><option value="">General study</option>' +
            classes.filter(function (x) { return !x.archived; }).map(function (x) { return '<option' + (selClass === x.name ? " selected" : "") + ">" + esc(x.name) + "</option>"; }).join("") + "</select></div>" +
          '<div class="card timer-card" id="t-timer"></div>' +
          '<div class="card" id="t-plan" style="padding:14px"></div>' +
          '<div class="card side-companion"><div class="cstage"><img class="bg" src="' + SA.charAsset(eqId, "backgrounds") + '" onerror="this.style.display=\'none\'"/><img class="hero" src="' + SA.charAsset(eqId, "portraits") + '"/></div><b>' + esc(c.name) + "</b></div>" +
        "</aside></div>";
    $("#t-modes").onclick = function (e) { var b = e.target.closest("[data-m]"); if (b) { mode = b.getAttribute("data-m"); render(); } };
    $("#t-class").onchange = function () { selClass = this.value; };
    renderTimer();
    renderPlan();
    renderMode();
  }
  function renderPlan() {
    var box = $("#t-plan"); if (!box) return;
    var d = new Date(), today = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
    var upcoming = planned.filter(function (x) { return x && x.date >= today; })
      .sort(function (a, b) { return (a.date + (a.start || "")).localeCompare(b.date + (b.start || "")); }).slice(0, 5);
    box.innerHTML = '<div style="font-size:12px;font-weight:700;color:var(--body);margin-bottom:8px">Planned study sessions</div>' +
      (upcoming.length ? upcoming.map(function (x) {
        var when = new Date(x.date + "T00:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) +
          (x.start ? " · " + clock(x.start) + (x.end ? "–" + clock(x.end) : "") : "");
        return '<div style="border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin-bottom:7px">' +
          '<div style="font-size:13px;font-weight:700">' + esc(x.title) + '</div>' +
          '<div style="font-size:12px;color:var(--muted);margin-top:2px">' + esc(when) + (x.class ? " · " + esc(x.class) : "") + '</div></div>';
      }).join("") : '<div style="font-size:12.5px;color:var(--muted);margin-bottom:8px">No sessions planned yet.</div>') +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost" id="t-plan-go" style="padding:7px 12px;font-size:12px">' + (upcoming.length ? "Open planner" : "Plan study time") + '</button>' +
      (upcoming.length ? '<button class="btn ghost" id="t-plan-cal" style="padding:7px 12px;font-size:12px">Calendar</button>' : "") + '</div>';
    $("#t-plan-go").onclick = function () { SA.setTab("planner"); };
    var c = $("#t-plan-cal"); if (c) c.onclick = function () { SA.setTab("calendar"); };
  }
  function clock(t) { var h = +t.slice(0, 2), m = t.slice(3, 5); return ((h % 12) || 12) + ":" + m + " " + (h < 12 ? "AM" : "PM"); }
  function mt(k, label) { return '<button data-m="' + k + '"' + (mode === k ? ' class="on"' : "") + ">" + label + "</button>"; }

  function renderMode() {
    if (mode === "explain") renderExplain();
    else if (mode === "quiz") renderQuiz();
    else renderFlash();
  }

  function renderTimer() {
    var t = $("#t-timer"); if (!t) return;
    var nextIn = 1200 - (timer.seconds % 1200);
    t.innerHTML = '<div class="tt">' + SA.icon("study-clock", "tt-ic") + 'Study timer</div>' +
      '<div class="big-time' + (timer.running && timer.paused ? " paused" : "") + '" id="tm-time">' + fmt(timer.seconds) + "</div>" +
      '<div class="nxt">' + (timer.running ? "Next reward in " + fmt(nextIn) : "20 focused min → +20 XP · +10 coins") + "</div>" +
      '<div class="tbtns">' + (!timer.running
        ? '<button class="btn" id="tm-start">Start</button>'
        : '<button class="btn ghost" id="tm-pause">' + (timer.paused ? "Resume" : "Pause") + '</button><button class="btn" id="tm-end" style="background:var(--navy);color:#fff">End</button>') + "</div>";
    if (!timer.running) $("#tm-start").onclick = startTimer;
    else { $("#tm-pause").onclick = togglePause; $("#tm-end").onclick = endTimer; }
  }
  function startTimer() {
    timer.running = true; timer.paused = false; timer.seconds = 0; timer.rewarded = 0; timer.lastAct = Date.now();
    if (timer.iv) clearInterval(timer.iv);
    timer.iv = setInterval(tick, 1000);
    renderTimer();
  }
  function togglePause() { timer.paused = !timer.paused; if (!timer.paused) timer.lastAct = Date.now(); renderTimer(); }
  async function tick() {
    if (!timer.running || timer.paused) return;
    timer.seconds++;
    var el = $("#tm-time"); if (el) el.textContent = fmt(timer.seconds);
    var nx = $(".nxt"); if (nx) nx.textContent = "Next reward in " + fmt(1200 - (timer.seconds % 1200));
    if (!timer.prompting && Date.now() - timer.lastAct > INACTIVE_MS) {
      timer.paused = true; timer.prompting = true; renderTimer();
      var keep = window.confirm("Still studying? Your timer paused after a couple of minutes of inactivity.");
      timer.prompting = false;
      if (keep) { timer.paused = false; timer.lastAct = Date.now(); renderTimer(); } else { endTimer(); return; }
    }
    if (Math.floor(timer.seconds / 1200) > timer.rewarded) {
      timer.rewarded = Math.floor(timer.seconds / 1200);
      var r = await SA.api("/api/study/session", { method: "POST", body: { refId: uid(), seconds: 1200 } });
      if (r.ok && r.data.reward && r.data.reward.awarded) {
        if (r.data.profile) SA.setProfile(r.data.profile);
        SA.toast("20 focused minutes!  +" + r.data.reward.xp + " XP · +" + r.data.reward.coins + " coins", "gold");
        if (r.data.reward.newLevel > r.data.reward.oldLevel) setTimeout(function () { SA.toast("Level up! Level " + r.data.reward.newLevel, "gold"); }, 700);
      } else if (r.ok && r.data.reward && r.data.reward.reason === "daily-limit") {
        SA.toast("Nice — daily study reward limit reached (keep going, it still counts!).", "good");
      }
    }
  }
  function endTimer() {
    if (timer.iv) clearInterval(timer.iv);
    var secs = timer.seconds;
    timer.running = false; timer.paused = false; timer.iv = null;
    renderTimer();
    SA.toast("Session ended — " + fmt(secs) + " studied.", "good");
    timer.seconds = 0; renderTimer();
  }
  function fmt(s) { var m = Math.floor(s / 60), x = s % 60, h = Math.floor(m / 60); m = m % 60; return (h ? h + ":" + pad(m) : m) + ":" + pad(x); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  document.addEventListener("click", act, true);
  document.addEventListener("keydown", act, true);
  function act() { if (timer.running && !timer.paused) timer.lastAct = Date.now(); }

  function renderExplain() {
    var m = $("#t-main"); if (!m) return;
    m.classList.remove("card"); m.innerHTML =
      '<div class="card chatwrap"><div style="padding:14px 16px 0"><div class="quickchips">' +
        chip("Explain a concept in simple terms") + chip("Give me an example") + chip("Quiz me on the basics") + chip("Summarize the key points") +
        '<button id="t-new" style="margin-left:auto;border:none;background:none;color:var(--gold-2);font-weight:700;font-size:12.5px;cursor:pointer">New chat</button></div></div>' +
      '<div class="chatbox" id="t-chat"></div>' +
      '<div class="chat-foot"><input id="t-msg" placeholder="Ask about ' + esc(selClass || "anything") + '…"/><button class="btn" id="t-send">Send</button></div></div>';
    paintChat();
    m.querySelector("#t-new").onclick = function () { chat = []; paintChat(); };
    m.querySelector(".quickchips").onclick = function (e) { var b = e.target.closest("[data-chip]"); if (b) { $("#t-msg").value = b.getAttribute("data-chip"); send(); } };
    m.querySelector("#t-send").onclick = send;
    m.querySelector("#t-msg").onkeydown = function (e) { if (e.key === "Enter") send(); };
  }
  function chip(t) { return '<button data-chip="' + esc(t) + '">' + esc(t) + "</button>"; }
  function paintChat() {
    var box = $("#t-chat"); if (!box) return;
    box.innerHTML = chat.length ? chat.map(function (m, i) {
      return '<div class="msg ' + (m.who === "you" ? "you" : "bot") + '">' + esc(m.text) +
        (m.who === "bot" ? '<button class="save" data-save="' + i + '">＋ Save to notes</button>' : "") + "</div>";
    }).join("") : '<div style="margin:auto;color:var(--muted);font-size:13px;text-align:center">Ask a question, or tap a prompt above.<br>Your tutor is grounded in your real course data.</div>';
    box.querySelectorAll("[data-save]").forEach(function (b) { b.onclick = function () { saveNote(chat[+b.getAttribute("data-save")].text); }; });
    box.scrollTop = box.scrollHeight;
  }
  var sending = false;
  async function send() {
    var inp = $("#t-msg"); if (!inp) return; var text = inp.value.trim();
    if (!text || sending) return;
    sending = true; inp.value = "";
    chat.push({ who: "you", text: text }); chat.push({ who: "bot", text: "…" }); paintChat();
    var hist = chat.slice(0, -2).map(function (m) { return { role: m.who === "you" ? "user" : "assistant", content: m.text }; });
    var r = await SA.api("/api/academics/scholar", { method: "POST", body: { message: text, history: hist, class: selClass, target: "hq" } });
    chat.pop();
    if (r.ok && r.data.reply) chat.push({ who: "bot", text: r.data.reply });
    else chat.push({ who: "bot", text: (r.data && r.data.error) ? "Tutor unavailable: " + r.data.error + " (an ANTHROPIC_API_KEY must be set on the server)." : "Couldn't reach the tutor." });
    sending = false; paintChat();
  }
  async function saveNote(text) {
    if (!selClass) { SA.toast("Pick a class first to save notes.", "bad"); return; }
    var c = classes.filter(function (x) { return x.name === selClass; })[0];
    if (!c) { SA.toast("Class not found.", "bad"); return; }
    c.notes = c.notes || []; c.notes.push({ id: "", title: "Tutor: " + text.slice(0, 30), body: text });
    var dto = { name: c.name, code: c.code, color: c.color, instructor: c.instructor, location: c.location, days: c.days, start: c.start, end: c.end, archived: c.archived, notes: c.notes, resources: c.resources || [], grades: c.grades || [], workload: c.workload };
    var r = await SA.api("/api/classes/" + c.id, { method: "PUT", body: dto });
    SA.toast(r.ok ? "Saved to " + selClass + " notes." : "Couldn't save.", r.ok ? "good" : "bad");
  }

  function renderQuiz() {
    var m = $("#t-main"); if (!m) return; m.classList.add("card");
    if (!quiz) { quizSetup(m); return; }
    if (quiz.done) { quizResults(m); return; }
    var q = quiz.questions[quiz.i], picked = quiz.answers[quiz.i];
    m.innerHTML = '<div class="quizq"><div class="qnum">Question ' + (quiz.i + 1) + " of " + quiz.questions.length + "</div>" +
      '<div class="qtext">' + esc(q.q) + "</div>" +
      q.options.map(function (o, oi) {
        var cls = "qopt2"; if (quiz.checked) { if (oi === q.answer) cls += " right"; else if (oi === picked) cls += " wrong"; } else if (oi === picked) cls += " sel";
        return '<button class="' + cls + '" data-opt="' + oi + '"' + (quiz.checked ? " disabled" : "") + ">" + esc(o) + "</button>";
      }).join("") +
      (quiz.checked ? '<div class="qfeed"><b>' + (picked === q.answer ? "Correct!" : "Not quite.") + "</b> " + esc(q.why || "") + "</div>" : "") +
      '<div style="display:flex;gap:10px;margin-top:6px">' +
        (!quiz.checked ? '<button class="btn" id="q-check"' + (picked == null ? " disabled" : "") + ">Check answer</button>"
          : (quiz.i < quiz.questions.length - 1 ? '<button class="btn" id="q-next">Next question</button>' : '<button class="btn" id="q-finish">Finish quiz</button>')) +
      "</div></div>";
    m.querySelectorAll("[data-opt]").forEach(function (b) { b.onclick = function () { if (quiz.checked) return; quiz.answers[quiz.i] = +b.getAttribute("data-opt"); renderQuiz(); }; });
    var q1 = m.querySelector("#q-check"); if (q1) q1.onclick = function () { quiz.checked = true; renderQuiz(); };
    var q2 = m.querySelector("#q-next"); if (q2) q2.onclick = function () { quiz.i++; quiz.checked = false; renderQuiz(); };
    var q3 = m.querySelector("#q-finish"); if (q3) q3.onclick = finishQuiz;
  }
  function quizSetup(m) {
    m.innerHTML = '<div class="setup"><div class="sec-head"><h2 style="font-size:16px">Practice quiz</h2></div>' +
      '<div class="fld2"><label>Topic</label><input id="qz-topic" value="' + esc(selClass || "") + '" placeholder="e.g. Cell biology"/></div>' +
      '<div class="fgrid"><div class="fld2"><label>Difficulty</label><select id="qz-diff"><option>easy</option><option selected>medium</option><option>hard</option></select></div>' +
      '<div class="fld2"><label>Questions</label><select id="qz-count"><option>5</option><option selected>6</option><option>8</option><option>10</option></select></div></div>' +
      '<button class="btn" id="qz-start" style="width:100%;justify-content:center">Start quiz</button>' +
      '<p style="font-size:12px;color:var(--muted);margin-top:12px;text-align:center">Finish a quiz of 5+ questions to earn +25 XP · +15 coins (3/day). Needs the server AI key.</p></div>';
    m.querySelector("#qz-start").onclick = async function () {
      var topic = m.querySelector("#qz-topic").value.trim() || subject();
      this.disabled = true; this.textContent = "Generating…";
      var r = await SA.api("/api/academics/gen-quiz", { method: "POST", body: { subject: topic, count: +m.querySelector("#qz-count").value, difficulty: m.querySelector("#qz-diff").value } });
      if (!r.ok || !r.data.questions) { SA.toast((r.data && r.data.error) ? "Quiz AI error — is ANTHROPIC_API_KEY set?" : "Couldn't generate quiz.", "bad"); this.disabled = false; this.textContent = "Start quiz"; return; }
      quiz = { questions: r.data.questions, i: 0, answers: {}, checked: false, refId: uid(), done: false };
      renderQuiz();
    };
  }
  async function finishQuiz() {
    var correct = quiz.questions.reduce(function (n, q, i) { return n + (quiz.answers[i] === q.answer ? 1 : 0); }, 0);
    quiz.correct = correct; quiz.done = true;
    var r = await SA.api("/api/study/quiz-done", { method: "POST", body: { refId: quiz.refId, questionCount: quiz.questions.length } });
    if (r.ok && r.data.reward && r.data.reward.awarded) {
      if (r.data.profile) SA.setProfile(r.data.profile);
      SA.toast("Quiz complete!  +" + r.data.reward.xp + " XP · +" + r.data.reward.coins + " coins", "gold");
      if (r.data.reward.newLevel > r.data.reward.oldLevel) setTimeout(function () { SA.toast("Level up! Level " + r.data.reward.newLevel, "gold"); }, 700);
    }
    renderQuiz();
  }
  function quizResults(m) {
    m.innerHTML = '<div class="results"><div class="score">' + quiz.correct + '<span> / ' + quiz.questions.length + "</span></div>" +
      '<p style="color:var(--body);margin:8px 0 20px">' + (quiz.correct === quiz.questions.length ? "Perfect!" : "Nice work — review the ones you missed.") + "</p>" +
      '<div style="display:flex;gap:10px;justify-content:center"><button class="btn ghost" id="q-again">New quiz</button></div></div>';
    m.querySelector("#q-again").onclick = function () { quiz = null; renderQuiz(); };
  }

  function renderFlash() {
    var m = $("#t-main"); if (!m) return; m.classList.add("card");
    if (!deck) { flashSetup(m); return; }
    var card = deck.cards[deck.i];
    m.innerHTML = '<div class="fcard"><div style="padding:14px 16px 0"><div class="qnum" style="font-size:12px;color:var(--muted);font-weight:700">Card ' + (deck.i + 1) + " of " + deck.cards.length + " · " + deck.reviewed + " reviewed</div></div>" +
      '<div class="fc-face">' + esc(card.q) + "</div>" +
      (deck.flipped ? '<div class="fc-face answer">' + esc(card.a) + "</div>" : "") +
      '<div class="fc-bar">' + (!deck.flipped ? '<button class="btn" id="fc-flip" style="width:100%">Flip</button>'
        : '<button class="btn ghost" id="fc-again">Again</button><button class="btn" id="fc-got">Got it</button>') + "</div></div>";
    var f = m.querySelector("#fc-flip"); if (f) f.onclick = function () { deck.flipped = true; renderFlash(); };
    var ag = m.querySelector("#fc-again"); if (ag) ag.onclick = function () { advance(); };
    var gt = m.querySelector("#fc-got"); if (gt) gt.onclick = function () { advance(); };
  }
  async function advance() {
    deck.reviewed++; deck.flipped = false; deck.i = (deck.i + 1) % deck.cards.length;
    if (deck.reviewed >= 10 && !deck.counted) {
      deck.counted = true;
      var r = await SA.api("/api/study/flashcards-done", { method: "POST", body: { refId: deck.refId, reviewed: deck.reviewed } });
      if (r.ok && r.data.reward && r.data.reward.awarded) {
        if (r.data.profile) SA.setProfile(r.data.profile);
        SA.toast("10 flashcards reviewed!  +" + r.data.reward.xp + " XP · +" + r.data.reward.coins + " coins", "gold");
        if (r.data.reward.newLevel > r.data.reward.oldLevel) setTimeout(function () { SA.toast("Level up! Level " + r.data.reward.newLevel, "gold"); }, 700);
      }
    }
    renderFlash();
  }
  function flashSetup(m) {
    m.innerHTML = '<div class="setup"><div class="sec-head"><h2 style="font-size:16px">Flashcards</h2></div>' +
      '<div class="fld2"><label>Topic</label><input id="fc-topic" value="' + esc(selClass || "") + '" placeholder="e.g. Photosynthesis"/></div>' +
      '<button class="btn" id="fc-gen" style="width:100%;justify-content:center">Generate deck</button>' +
      '<p style="font-size:12px;color:var(--muted);margin-top:12px;text-align:center">Review 10 cards to earn +15 XP · +5 coins (2/day). Needs the server AI key.</p></div>';
    m.querySelector("#fc-gen").onclick = async function () {
      var topic = m.querySelector("#fc-topic").value.trim() || subject();
      this.disabled = true; this.textContent = "Generating…";
      var r = await SA.api("/api/academics/gen-deck", { method: "POST", body: { subject: topic, count: 10 } });
      if (!r.ok || !r.data.cards) { SA.toast((r.data && r.data.error) ? "Deck AI error — is ANTHROPIC_API_KEY set?" : "Couldn't generate deck.", "bad"); this.disabled = false; this.textContent = "Generate deck"; return; }
      deck = { cards: r.data.cards, i: 0, reviewed: 0, flipped: false, refId: uid(), counted: false };
      renderFlash();
    };
  }
})();
