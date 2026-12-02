/* ═══════════════════════════════════════════════════════
   SCHOLAR ARENA — Study Tutor tab
   Study timer (+20/+10 per 20 focused min), AI chat (Explain),
   AI quizzes (+25/+15), and flashcards (+15/+5). Rewards and
   daily limits are enforced server-side.

   How this plugs into the app: same shape as the other tabs — an
   IIFE that registers show() with SA.register("tutor", show), and
   reaches the rest of the app only through window.SA (SA.api for
   fetches, SA.toast for pop-ups, SA.getProfile/setProfile for the
   cached coins/XP/level, SA.byId/charAsset for the companion
   picture, SA.icon for pixel icons, SA.setTab to switch tabs).

   The AI features (chat, quiz, flashcards) all call the backend,
   which talks to Claude. If the server has no ANTHROPIC_API_KEY
   set, those calls fail and we show a friendly "needs the AI key"
   message — the timer still works without it.

   Important: this tab never grants coins or XP itself. It reports
   what you did to the server ("20 minutes elapsed", "quiz
   finished") and the server decides the reward, applies the
   daily limits, and sends back your updated profile. We just toast
   the result. That's the "no fake buttons" rule in action.
   ═══════════════════════════════════════════════════════ */
(function () {
  "use strict";
  var SA = window.SA;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = SA.esc;
  // Random-ish id used to tag each study session / quiz / deck. The server
  // uses it to recognize repeat posts so one activity can't be rewarded twice.
  var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };

  // Module state:
  //   mode     — which panel is showing: "explain" | "quiz" | "flash"
  //   selClass — the class the student picked (scopes the AI to that subject)
  //   chat     — the Explain conversation, array of { who, text }
  //   quiz/deck — the in-progress quiz and flashcard deck (null until started)
  var root, classes = [], mode = "explain", selClass = "";
  var chat = [];
  var quiz = null, deck = null;
  // The study timer's whole state lives here so it survives re-renders:
  //   seconds  — elapsed focused seconds (doesn't advance while paused)
  //   iv       — the setInterval handle that ticks once a second
  //   lastAct  — timestamp of the student's last click/keypress (for idle detection)
  //   rewarded — how many 20-min rewards we've already posted this session
  //   prompting — true while the "still studying?" confirm box is open
  var timer = { running: false, paused: false, seconds: 0, iv: null, lastAct: 0, rewarded: 0, prompting: false };
  var INACTIVE_MS = 120000; // pause the timer after 2 minutes with no interaction

  SA.register("tutor", show);

  async function show() {
    root = $('.tab[data-tab="tutor"]');
    var r = await SA.api("/api/classes"); classes = (r.ok && Array.isArray(r.data)) ? r.data : [];
    render();
  }

  // What subject to feed the AI when no class is picked.
  function subject() { return selClass || "general study skills"; }

  // Rebuilds the tab: mode tabs across the top, the main panel on the left,
  // and a sidebar with the class picker, the study timer, and a portrait of
  // your currently-equipped companion (clicking it jumped to Collection; that tab is currently disabled). The
  // companion shown is whatever the cached profile says is equipped, defaulting
  // to "bucky" (the ETSU mascot, the starter companion everyone owns).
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
          // My Collection tab disabled: data-goto="collection" removed from side-companion below (restore to re-enable the click-through)
          '<div class="card side-companion"><div class="cstage"><img class="bg" src="' + SA.charAsset(eqId, "backgrounds") + '" onerror="this.style.display=\'none\'"/><img class="hero" src="' + SA.charAsset(eqId, "portraits") + '"/></div><b>' + esc(c.name) + "</b></div>" +
        "</aside></div>";
    $("#t-modes").onclick = function (e) { var b = e.target.closest("[data-m]"); if (b) { mode = b.getAttribute("data-m"); render(); } };
    $("#t-class").onchange = function () { selClass = this.value; };
    renderTimer();
    renderMode();
  }
  function mt(k, label) { return '<button data-m="' + k + '"' + (mode === k ? ' class="on"' : "") + ">" + label + "</button>"; }

  function renderMode() {
    if (mode === "explain") renderExplain();
    else if (mode === "quiz") renderQuiz();
    else renderFlash();
  }

  // ── timer ──
  // Draws the timer card. The reward boundary is every 1200 seconds (20 min),
  // so "next reward in" counts down to the next multiple of 1200. The card
  // swaps between a Start button and the Pause/End pair depending on whether
  // a session is running, and shows a "paused" style when paused.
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
  // Starting a session resets the clock and counters and kicks off a 1-second
  // interval. We clear any stray old interval first so we never end up with
  // two running at once.
  function startTimer() {
    timer.running = true; timer.paused = false; timer.seconds = 0; timer.rewarded = 0; timer.lastAct = Date.now();
    if (timer.iv) clearInterval(timer.iv);
    timer.iv = setInterval(tick, 1000);
    renderTimer();
  }
  // Pause just stops `seconds` from advancing (tick early-returns while
  // paused). On resume we reset lastAct so the idle timer doesn't immediately
  // fire from time spent paused.
  function togglePause() { timer.paused = !timer.paused; if (!timer.paused) timer.lastAct = Date.now(); renderTimer(); }
  // Runs once a second while a session is live. Three jobs: count the second,
  // handle inactivity, and post a reward at each 20-minute mark.
  async function tick() {
    if (!timer.running || timer.paused) return;
    timer.seconds++;
    // Update just the time + countdown text in place (cheaper than a full
    // renderTimer every second).
    var el = $("#tm-time"); if (el) el.textContent = fmt(timer.seconds);
    var nx = $(".nxt"); if (nx) nx.textContent = "Next reward in " + fmt(1200 - (timer.seconds % 1200));
    // Inactivity check: if it's been more than 2 minutes since the last click
    // or keypress, we pause and ask "still studying?". The `prompting` flag
    // keeps us from stacking up confirm boxes on each tick while it's open.
    // Answer yes and we resume and reset the idle clock; no and we end the
    // session. This stops the timer from racking up rewards while you're away.
    if (!timer.prompting && Date.now() - timer.lastAct > INACTIVE_MS) {
      timer.paused = true; timer.prompting = true; renderTimer();
      var keep = window.confirm("Still studying? Your timer paused after a couple of minutes of inactivity.");
      timer.prompting = false;
      if (keep) { timer.paused = false; timer.lastAct = Date.now(); renderTimer(); } else { endTimer(); return; }
    }
    // 20-minute reward boundary. Each time we cross another full 1200 seconds
    // of *focused* time (paused seconds never count, since they don't tick),
    // we bump `rewarded` and tell the server one 20-min chunk was completed.
    // Comparing floor(seconds/1200) to rewarded means we fire exactly once per
    // boundary even though tick runs every second. Each post gets a fresh uid.
    if (Math.floor(timer.seconds / 1200) > timer.rewarded) {
      timer.rewarded = Math.floor(timer.seconds / 1200);
      var r = await SA.api("/api/study/session", { method: "POST", body: { refId: uid(), seconds: 1200 } });
      if (r.ok && r.data.reward && r.data.reward.awarded) {
        if (r.data.profile) SA.setProfile(r.data.profile);
        SA.toast("20 focused minutes!  +" + r.data.reward.xp + " XP · +" + r.data.reward.coins + " coins", "gold");
        if (r.data.reward.newLevel > r.data.reward.oldLevel) setTimeout(function () { SA.toast("Level up! Level " + r.data.reward.newLevel, "gold"); }, 700);
      } else if (r.ok && r.data.reward && r.data.reward.reason === "daily-limit") {
        // Server caps how many study rewards you can earn per day. Once you
        // hit it the minutes still count toward the weekly goal, just no more
        // coins/XP — so we say so encouragingly rather than silently.
        SA.toast("Nice — daily study reward limit reached (keep going, it still counts!).", "good");
      }
    }
  }
  // Ending stops the interval and resets the clock to 0. We grab `seconds`
  // before clearing it so the "you studied X" toast shows the real total.
  function endTimer() {
    if (timer.iv) clearInterval(timer.iv);
    var secs = timer.seconds;
    timer.running = false; timer.paused = false; timer.iv = null;
    renderTimer();
    SA.toast("Session ended — " + fmt(secs) + " studied.", "good");
    timer.seconds = 0; renderTimer();
  }
  // Seconds -> clock string, e.g. 65 -> "1:05", 3700 -> "1:01:40" (hours only
  // appear once you pass an hour).
  function fmt(s) { var m = Math.floor(s / 60), x = s % 60, h = Math.floor(m / 60); m = m % 60; return (h ? h + ":" + pad(m) : m) + ":" + pad(x); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  // Any click or keypress anywhere counts as "still active" and refreshes
  // lastAct, which is what the inactivity check watches. We listen in the
  // capture phase (the `true`) so we see the interaction even if something
  // else stops it from bubbling. These listeners are registered once for the
  // life of the page, hence the guard on timer.running inside act().
  document.addEventListener("click", act, true);
  document.addEventListener("keydown", act, true);
  function act() { if (timer.running && !timer.paused) timer.lastAct = Date.now(); }

  // ── explain / chat ──
  // The Explain mode: a chat window with a few quick-prompt chips, a message
  // box, and a "New chat" button that clears the history. There's no reward
  // for chatting — it's purely the AI tutor.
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
  // Repaints just the message list from the `chat` array. Each bot message
  // gets a "Save to notes" button. We always esc() the text since it's a mix
  // of what the student typed and what the AI returned. Auto-scrolls to the
  // bottom so the newest message is visible.
  function paintChat() {
    var box = $("#t-chat"); if (!box) return;
    box.innerHTML = chat.length ? chat.map(function (m, i) {
      return '<div class="msg ' + (m.who === "you" ? "you" : "bot") + '">' + esc(m.text) +
        (m.who === "bot" ? '<button class="save" data-save="' + i + '">＋ Save to notes</button>' : "") + "</div>";
    }).join("") : '<div style="margin:auto;color:var(--muted);font-size:13px;text-align:center">Ask a question, or tap a prompt above.<br>Your tutor is grounded in your real course data.</div>';
    box.querySelectorAll("[data-save]").forEach(function (b) { b.onclick = function () { saveNote(chat[+b.getAttribute("data-save")].text); }; });
    box.scrollTop = box.scrollHeight;
  }
  // `sending` guards against firing a second request while one's in flight.
  var sending = false;
  async function send() {
    var inp = $("#t-msg"); if (!inp) return; var text = inp.value.trim();
    if (!text || sending) return;
    sending = true; inp.value = "";
    // Optimistically show the student's message plus a "…" placeholder for the
    // bot, so the UI feels instant while we wait on the server.
    chat.push({ who: "you", text: text }); chat.push({ who: "bot", text: "…" }); paintChat();
    // Send the prior turns as history (everything except the two we just
    // pushed), mapped into the role/content shape the API expects. `class`
    // scopes the tutor to the selected course; target "hq" picks the model.
    var hist = chat.slice(0, -2).map(function (m) { return { role: m.who === "you" ? "user" : "assistant", content: m.text }; });
    var r = await SA.api("/api/academics/scholar", { method: "POST", body: { message: text, history: hist, class: selClass, target: "hq" } });
    // Drop the "…" placeholder, then add either the real reply or an error
    // line (the key-missing case is the common one in local dev).
    chat.pop();
    if (r.ok && r.data.reply) chat.push({ who: "bot", text: r.data.reply });
    else chat.push({ who: "bot", text: (r.data && r.data.error) ? "Tutor unavailable: " + r.data.error + " (an ANTHROPIC_API_KEY must be set on the server)." : "Couldn't reach the tutor." });
    sending = false; paintChat();
  }
  // "Save to notes" attaches a bot reply to the selected class's notes. We
  // need a class to save into, so we nudge the student to pick one first.
  // Then we append a note and PUT the whole class back (the API replaces the
  // record, so we resend every field to avoid wiping anything).
  async function saveNote(text) {
    if (!selClass) { SA.toast("Pick a class first to save notes.", "bad"); return; }
    var c = classes.filter(function (x) { return x.name === selClass; })[0];
    if (!c) { SA.toast("Class not found.", "bad"); return; }
    c.notes = c.notes || []; c.notes.push({ id: "", title: "Tutor: " + text.slice(0, 30), body: text });
    var dto = { name: c.name, code: c.code, color: c.color, instructor: c.instructor, location: c.location, days: c.days, start: c.start, end: c.end, archived: c.archived, notes: c.notes, resources: c.resources || [], grades: c.grades || [], workload: c.workload };
    var r = await SA.api("/api/classes/" + c.id, { method: "PUT", body: dto });
    SA.toast(r.ok ? "Saved to " + selClass + " notes." : "Couldn't save.", r.ok ? "good" : "bad");
  }

  // ── quiz ──
  // The quiz panel is a little state machine driven by the `quiz` object:
  //   quiz == null        → show the setup form (quizSetup)
  //   quiz.done == true    → show the results screen (quizResults)
  //   otherwise            → show the current question (below)
  // quiz.i is the current question index, quiz.answers maps question index ->
  // picked option index, and quiz.checked is true once the student hits
  // "Check answer" (which locks the options and reveals right/wrong + why).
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
  // Quiz setup form: topic, difficulty, number of questions. "Start quiz"
  // asks the backend AI to generate the questions. Note the reward rule in the
  // caption: finishing a quiz of 5+ questions earns +25 XP / +15 coins, up to
  // 3 times a day — but that's all enforced server-side, this is just the fine
  // print. Generation fails without the server AI key.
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
      // Fresh quiz: hold the questions and a refId so the finish-reward post
      // can be matched to this attempt.
      quiz = { questions: r.data.questions, i: 0, answers: {}, checked: false, refId: uid(), done: false };
      renderQuiz();
    };
  }
  // Finishing tallies the score locally (just for the results screen), then
  // tells the server the quiz is done and how many questions it had. The
  // server decides the reward — it checks the 5+ question rule and the daily
  // cap, so we don't gate anything here; we just toast whatever it awards.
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

  // ── flashcards ──
  // Flashcards work much like the quiz: deck == null shows the setup form,
  // otherwise we show the current card. deck.i is the card index, deck.flipped
  // is whether the answer side is showing, and deck.reviewed counts how many
  // cards the student has worked through (it can exceed the deck size because
  // the deck loops).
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
  // Both "Again" and "Got it" just move to the next card (wrapping around with
  // the modulo). The reward threshold is 10 reviews: the first time reviewed
  // hits 10 we post once (guarded by deck.counted so looping past 10 doesn't
  // post again), and the server grants +15 XP / +5 coins up to its daily cap.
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
  // Flashcard setup: pick a topic and generate a 10-card deck from the AI.
  // Same key requirement as the quiz.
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
      // counted stays false until the 10-review reward has been posted once.
      deck = { cards: r.data.cards, i: 0, reviewed: 0, flipped: false, refId: uid(), counted: false };
      renderFlash();
    };
  }
})();
