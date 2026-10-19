// @ts-nocheck — design mockup (placeholder data); typing deferred until wired to real data
"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { CLASSES, COURSE_DETAIL, COURSE_INFO, WEEK, LIFE_EVENTS, TERM } from "@/lib/academics";

/* ═══════════════════════════════════════════════════════
   ACADEMICS — v9 · THE ARENA, ALIVE
   Same black / ivory / crimson. More motion everywhere:
   barber-pole mastery, drifting hatch, red sweep line,
   blinking stamps, self-drawing sparklines.
   STUDY IS PER CLASS — pick a class, train ITS deck,
   ITS match set, ITS written response, ITS mock exam,
   with per-class mastery.
   ═══════════════════════════════════════════════════════ */

const BG = "#0B0B0C";
const PANEL = "#121214";
const PANEL2 = "#18181B";
const LINE = "#232326";
const INK = "#F4F2EE";
const DIM = "#8E8C88";
const MUTE = "#5A5956";
const REDD = "#E5484D";
const GOOD = "#63B57F";

// CLASSES now lives in @/lib/academics (shared with the mobile academics tab).

// Seeded starter decks per class — real fundamentals for each course so the
// arena works from day one. Grows as real coursework lands.
const STUDY = {
  unix: {
    weak: "pipes & permissions",
    flash: [
      { q: "What does chmod 755 grant?", a: "Owner rwx (7), group r-x (5), others r-x (5). Read+execute for everyone, write for the owner only." },
      { q: "What does the pipe | do?", a: "Sends stdout of the left command into stdin of the right — chain small tools, e.g. cat log | grep err | wc -l." },
      { q: "grep vs find?", a: "grep searches file CONTENTS for a pattern; find searches the filesystem for files by name/attributes." },
    ],
    pairs: [["ls", "List directory"], ["grep", "Search text"], ["chmod", "Change permissions"], ["|", "Pipe stdout → stdin"]],
    write: { prompt: "Explain what `cat access.log | grep 404 | wc -l` does, command by command.", keys: ["cat", "grep", "wc", "pipe", "count"], model: "cat prints the file to stdout; the pipe feeds it to grep, which keeps only lines containing 404; that pipes to wc -l, which counts lines. Net: the number of 404 requests in the log." },
    exam: [
      { q: "chmod 644 on a file gives others…", opts: ["read+write", "read only", "nothing", "execute"], ans: 1 },
      { q: "Which sends output of one command into another?", opts: ["&&", "|", ">>", ";"], ans: 1 },
      { q: "To find files named *.log you use…", opts: ["grep", "find", "cat", "chmod"], ans: 1 },
    ],
  },
  web: {
    weak: "REST & status codes",
    flash: [
      { q: "GET vs POST?", a: "GET retrieves data and is idempotent/cacheable with no body; POST sends a body to create/change server state and is not idempotent." },
      { q: "404 vs 500?", a: "404 = client asked for something that isn't there; 500 = the server errored handling a valid request." },
      { q: "What makes an API RESTful?", a: "Resources addressed by URL, HTTP verbs for actions (GET/POST/PUT/DELETE), stateless requests, standard status codes." },
    ],
    pairs: [["GET", "Read a resource"], ["POST", "Create a resource"], ["404", "Not found"], ["500", "Server error"]],
    write: { prompt: "A client PUTs to /users/7 and gets 404. Explain what that means and one likely cause.", keys: ["put", "404", "not found", "resource", "id"], model: "PUT updates a resource at a known URL; 404 means user 7 doesn't exist on the server, so there's nothing to update. Likely cause: the id is wrong or the record was never created/was deleted." },
    exam: [
      { q: "Which verb should create a new resource?", opts: ["GET", "POST", "DELETE", "HEAD"], ans: 1 },
      { q: "A 500 status means…", opts: ["Bad client request", "Resource missing", "Server-side error", "Redirect"], ans: 2 },
      { q: "REST APIs are…", opts: ["Stateful", "Stateless", "Always XML", "Session-bound"], ans: 1 },
    ],
  },
  net: {
    weak: "OSI layers & TCP/IP",
    flash: [
      { q: "TCP vs UDP?", a: "TCP is connection-oriented, ordered, and reliable (handshake + acks); UDP is connectionless and fast with no delivery guarantee — good for streaming/games." },
      { q: "What is a subnet mask?", a: "It splits an IP into network + host portions, e.g. /24 (255.255.255.0) = 256 addresses, 254 usable hosts." },
      { q: "Name the OSI layers, bottom to top.", a: "Physical, Data Link, Network, Transport, Session, Presentation, Application." },
    ],
    pairs: [["TCP", "Reliable, ordered"], ["UDP", "Fast, no guarantee"], ["IP", "Network layer address"], ["/24", "254 usable hosts"]],
    write: { prompt: "Why would a video call use UDP instead of TCP?", keys: ["udp", "fast", "retransmit", "latency", "real"], model: "Real-time calls care about low latency, not perfect delivery. TCP would retransmit lost packets and stall the stream; UDP just keeps going, so a dropped frame is better than a frozen call." },
    exam: [
      { q: "Which is connectionless?", opts: ["TCP", "UDP", "HTTP", "FTP"], ans: 1 },
      { q: "The Transport layer is OSI layer…", opts: ["2", "3", "4", "7"], ans: 2 },
      { q: "A /24 subnet has how many usable hosts?", opts: ["256", "254", "128", "512"], ans: 1 },
    ],
  },
  data: {
    weak: "chart choice & pandas",
    flash: [
      { q: "Bar chart vs line chart — when?", a: "Bar compares discrete categories; line shows a continuous trend over time. Don't use a line for unordered categories." },
      { q: "What is a pandas DataFrame?", a: "A 2-D labeled table — rows + named columns — the core structure for tabular analysis in Python." },
      { q: "Why normalize data before comparing?", a: "Features on different scales (age vs income) distort distance/weight; normalizing puts them on a common 0–1 (or z-score) scale." },
    ],
    pairs: [["Bar chart", "Compare categories"], ["Line chart", "Trend over time"], ["DataFrame", "Labeled table"], ["Histogram", "Distribution of one variable"]],
    write: { prompt: "You have monthly revenue for 3 years. Which chart, and why not the alternative?", keys: ["line", "time", "trend", "continuous", "bar"], model: "A line chart — revenue over time is continuous and ordered, so a line shows the trend and seasonality. A bar chart would work but hides the flow and gets cluttered at 36 points." },
    exam: [
      { q: "Best chart for a trend over time?", opts: ["Pie", "Bar", "Line", "Scatter"], ans: 2 },
      { q: "A pandas DataFrame is…", opts: ["A 1-D array", "A labeled 2-D table", "A plot", "A database"], ans: 1 },
      { q: "A histogram shows…", opts: ["Category totals", "A distribution", "Correlation", "Time trend"], ans: 1 },
    ],
  },
  softeng: {
    weak: "SDLC & testing",
    flash: [
      { q: "Unit vs integration test?", a: "A unit test checks one function/class in isolation; an integration test checks that multiple components work together." },
      { q: "What is Agile in one line?", a: "Iterative delivery in short sprints with continuous feedback, over big up-front planning (waterfall)." },
      { q: "What problem do design patterns solve?", a: "They're reusable, named solutions to common design problems (e.g. Observer, Factory, Singleton) — shared vocabulary + proven structure." },
    ],
    pairs: [["Unit test", "One component, isolated"], ["Integration test", "Components together"], ["Agile", "Iterative sprints"], ["Waterfall", "Sequential phases"]],
    write: { prompt: "Explain why you'd write a unit test before fixing a reported bug.", keys: ["reproduce", "fail", "test", "regression", "pass"], model: "Write a test that reproduces the bug — it should FAIL first, proving you captured the defect. Fix the code until it passes. The test then stays as a regression guard so the bug can't silently return." },
    exam: [
      { q: "Testing one function in isolation is a…", opts: ["Integration test", "Unit test", "Load test", "Smoke test"], ans: 1 },
      { q: "Agile favors…", opts: ["Big up-front design", "Iterative sprints", "No planning", "One release"], ans: 1 },
      { q: "Singleton is a…", opts: ["Data structure", "Design pattern", "Test type", "Protocol"], ans: 1 },
    ],
  },
  biology: {
    weak: "energy: photosynthesis vs respiration",
    flash: [
      { q: "Name the four major biological macromolecules and their monomers.", a: "Carbohydrates (monosaccharides), lipids (fatty acids + glycerol), proteins (amino acids), nucleic acids (nucleotides)." },
      { q: "Prokaryotic vs eukaryotic cell?", a: "Prokaryotes (bacteria) have NO nucleus or membrane-bound organelles; eukaryotes have a true nucleus + organelles (mitochondria, ER, Golgi)." },
      { q: "What is ATP and why does it matter?", a: "Adenosine triphosphate — the cell's energy currency. Breaking a phosphate bond (ATP → ADP) releases energy that powers cellular work." },
      { q: "Cellular respiration vs photosynthesis?", a: "Respiration: glucose + O₂ → CO₂ + H₂O + ATP (releases energy). Photosynthesis: light + CO₂ + H₂O → glucose + O₂ (stores energy). Opposite directions — the products of one feed the other." },
      { q: "Diffusion vs osmosis?", a: "Diffusion = solutes move high → low concentration. Osmosis = WATER moves across a selectively-permeable membrane toward higher solute concentration." },
      { q: "What do enzymes do?", a: "Biological catalysts (usually proteins) that speed reactions by lowering activation energy. Each is specific to its substrate." },
      { q: "Mitosis vs meiosis?", a: "Mitosis → 2 genetically identical diploid cells (growth/repair). Meiosis → 4 genetically varied haploid gametes (sex cells)." },
      { q: "Mendel's law of segregation + genotype vs phenotype?", a: "Each parent passes one of its two alleles per trait; alleles separate during gamete formation. Genotype = the alleles (e.g. Bb); phenotype = the observable trait (e.g. brown eyes)." },
      { q: "Natural selection in one line?", a: "Individuals with heritable traits better suited to their environment survive and reproduce more, so those traits become more common over generations." },
    ],
    pairs: [["Carbohydrate", "Energy + structure (sugars)"], ["Protein", "Enzymes + structure (amino acids)"], ["Mitochondria", "Makes ATP (powerhouse)"], ["Osmosis", "Water across a membrane"], ["Meiosis", "4 varied haploid gametes"], ["Enzyme", "Lowers activation energy"]],
    write: { prompt: "Explain how photosynthesis and cellular respiration are linked in the flow of energy and matter through living things.", keys: ["photosynthesis", "respiration", "glucose", "atp", "oxygen", "co2", "energy"], model: "Photosynthesis uses light energy to build glucose from CO₂ and water, releasing O₂. Cellular respiration then breaks that glucose back down using O₂, releasing CO₂ and water and capturing the energy as ATP. The products of one are the reactants of the other — energy flows in as light and out as ATP + heat, while carbon and oxygen cycle between the two." },
    exam: [
      { q: "Which is the cell's main energy currency?", opts: ["DNA", "ATP", "Glucose", "RNA"], ans: 1 },
      { q: "Osmosis is the movement of…", opts: ["solutes high→low", "water across a membrane", "ATP into the cell", "oxygen out"], ans: 1 },
      { q: "Meiosis produces…", opts: ["2 identical diploid cells", "4 varied haploid gametes", "2 haploid clones", "1 diploid zygote"], ans: 1 },
      { q: "Enzymes speed reactions by…", opts: ["adding heat", "lowering activation energy", "raising pH", "breaking the membrane"], ans: 1 },
    ],
  },
};

const REPLIES = [
  { match: /unix|2200/i, reply: "CSCI 2200 Unix Fundamentals — Tue/Thu 12:40–2:40 PM. Starter deck is loaded: pipes, permissions, grep/find. No graded work yet — term starts Aug 24. Want me to drill the permissions front?" },
  { match: /web|3110/i, reply: "CSCI 3110 Advanced Web Development — Tue/Thu 10:10 AM–12:10 PM. Deck covers REST, verbs, and status codes. Pick it in the arena and I'll run the mock." },
  { match: /net|3400|network/i, reply: "CSCI 3400 Networking Fundamentals — Mon/Wed 5:00–6:50 PM. Front loaded: OSI layers, TCP vs UDP, subnetting. Say the word and I'll quiz you." },
  { match: /data|4047|analytic/i, reply: "CSCI 4047 Data Analytics & Visualization — ONLINE / async. Deck: chart choice, pandas, normalization. It's the only online class this term." },
  { match: /soft|4250|engineer/i, reply: "CSCI 4250 Software Engineering I — Mon/Wed 12:35–2:35 PM. Deck: SDLC, unit vs integration testing, design patterns." },
  { match: /schedul|class|semester|gpa|load|when/i, reply: "Fall 2026 — 6 classes, starts Aug 24. Tue/Thu: Web Dev 10:10, Unix 12:40. Mon/Wed: Software Eng 12:35, Networking 5:00. Data Analytics and Biology are online. No grades posted yet — I'll track them as they land." },
];
const REPLY_DEFAULT = "I run your Fall 2026 classes, schedule, and decks. Pick a class in the arena and I feed its mock from that subject's fundamentals. Grades start posting once the term begins Aug 24 — ask me about any class or its schedule.";

function useCountUp(target, dur = 600, dec = 1) {
  const [v, setV] = useState(0); const from = useRef(0);
  useEffect(() => {
    const f = from.current, t0 = performance.now(); let raf;
    const tick = t => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); setV(f + (target - f) * e); if (p < 1) raf = requestAnimationFrame(tick); else from.current = target; };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [target]);
  return v.toFixed(dec);
}

function Spark({ data, risk, w = 92, h = 26 }) {
  const min = Math.min(...data), max = Math.max(...data);
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * (w - 6) + 3},${h - 3 - ((v - min) / (max - min || 1)) * (h - 6)}`).join(" ");
  return (
    <svg width={w} height={h} style={{ display: "block" }}>
      <polyline className="sparkdraw" points={pts} fill="none" stroke={risk ? REDD : DIM} strokeWidth="2" strokeLinecap="round" strokeDasharray="220" />
    </svg>
  );
}

function HardBtn({ children, onClick, disabled, active, danger, style }) {
  return (
    <button onClick={disabled ? undefined : onClick} className="hardbtn"
      style={{
        fontFamily: "'Archivo Black', sans-serif", fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase",
        color: active ? BG : danger ? REDD : INK,
        background: active ? REDD : "transparent",
        border: `2px solid ${active ? REDD : danger ? REDD : INK}`,
        padding: "9px 16px", cursor: disabled ? "default" : "pointer",
        opacity: disabled ? .35 : 1, transition: "transform .12s ease, box-shadow .12s ease, background .15s, color .15s",
        ...style
      }}>{children}</button>
  );
}

export default function Arena() {
  const router = useRouter();
  const [cls, setCls] = useState("biology");
  const [mode, setMode] = useState(0);
  const [openDay, setOpenDay] = useState(null);
  const [openClass, setOpenClass] = useState(null); // course code → detail modal
  const [hoverCol, setHoverCol] = useState(null);    // grid column focus
  const MODES = ["FLASH", "MATCH", "WRITE", "EXAM"];
  // #3 Mastery + streak — PERSISTED so progress survives reloads (was in-memory,
  // which made the meter meaningless). Any study action feeds mastery + the streak.
  const DEFAULT_MASTERY = { unix: 0, web: 0, net: 0, data: 0, softeng: 0, biology: 0 };
  const [mastery, setMastery] = useState(() => {
    try { return { ...DEFAULT_MASTERY, ...JSON.parse(localStorage.getItem("acadMastery") || "{}") }; } catch { return DEFAULT_MASTERY; }
  });
  useEffect(() => { try { localStorage.setItem("acadMastery", JSON.stringify(mastery)); } catch {} }, [mastery]);
  const [streak, setStreak] = useState(() => {
    try { return JSON.parse(localStorage.getItem("acadStreak") || '{"count":0,"last":""}'); } catch { return { count: 0, last: "" }; }
  });
  const touchStreak = () => setStreak(s => {
    const today = new Date().toLocaleDateString("en-CA");
    if (s.last === today) return s;
    const y = new Date(Date.now() - 864e5).toLocaleDateString("en-CA");
    const next = { count: s.last === y ? s.count + 1 : 1, last: today };
    try { localStorage.setItem("acadStreak", JSON.stringify(next)); } catch {}
    return next;
  });
  const S = STUDY[cls];
  const C = CLASSES.find(c => c.id === cls);
  const bump = (d) => { touchStreak(); setMastery(m => ({ ...m, [cls]: Math.max(0, Math.min(100, (m[cls] || 0) + d)) })); };

  // Course intel + live "what's due next" for classes that have a real syllabus.
  const detail = COURSE_DETAIL[cls];
  const now0 = new Date();
  const todayName = now0.toLocaleDateString("en-US", { weekday: "long" });

  // Semester progress — Fall 2026, Aug 24 → Dec 10.
  const SEM_START = new Date("2026-08-24T00:00:00");
  const SEM_END = new Date("2026-12-10T23:59:59");
  const semPct = Math.max(0, Math.min(100, ((now0 - SEM_START) / (SEM_END - SEM_START)) * 100));
  const weeksLeft = Math.max(0, Math.ceil((SEM_END - now0) / (7 * 864e5)));

  // Calendar model — class meetings + due dates mapped onto a month grid.
  // Class accents drawn from the arena palette (crimson / ivory / warm) so the
  // calendar reads as part of the page, not a foreign blue dashboard.
  const CLASS_META = {
    "CSCI 2200": { color: "#63B57F" }, // green
    "CSCI 3110": { color: "#A86DFF" }, // violet
    "CSCI 3400": { color: "#E5484D" }, // crimson
    "CSCI 4047": { color: "#E8912A" }, // amber
    "CSCI 4250": { color: "#D9B15A" }, // gold
    "BIOL 1110": { color: "#4FB0A2" }, // teal
  };
  const KIND_COLOR = { test: "#E5484D", quiz: "#E8912A", lab: "#63B57F", journal: "#A86DFF", assignment: "#E5484D" };
  // Life-event types layered on top of coursework. Paydays pop; work is steel.
  const LIFE_META = {
    payday:     { color: "#3FB950", icon: "💵", label: "Payday" },
    work:       { color: "#6E8BB5", icon: "💼", label: "Work" },
    assignment: { color: "#E5484D", icon: "📝", label: "Assignment" },
  };
  const bioItems = (COURSE_DETAIL.biology?.schedule || [])
    .flatMap(w => w.items.map(it => ({ name: it.name, kind: it.kind, d: new Date(it.due + "T00:00:00") })));
  const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const eventsForDate = (d) => {
    const evs = [];
    const wd = d.toLocaleDateString("en-US", { weekday: "long" });
    const wk = WEEK.find(x => x.day === wd);
    if (wk) for (const c of wk.classes) evs.push({ code: c.code, title: c.code, sub: c.title, time: c.time, room: c.room, color: (CLASS_META[c.code] || {}).color || REDD, kind: "class" });
    for (const it of bioItems) if (sameDay(it.d, d)) evs.push({ code: "BIOL 1110", title: it.name, sub: "General Biology I · due", time: "11:59p", room: "online", color: KIND_COLOR[it.kind] || "#4FB0A2", kind: it.kind });
    if (wd === "Monday" && d >= SEM_START && d <= SEM_END) evs.push({ code: "CSCI 4047", title: "Quiz + Exercise due", sub: "Data Analytics · online", time: "11:59p", room: "online", color: "#E8912A", kind: "quiz" });
    const iso = isoLocal(d);
    for (const le of LIFE_EVENTS) if (le.date === iso) {
      const m = LIFE_META[le.kind] || {};
      const amt = le.amount != null ? `$${le.amount.toLocaleString()}` : "";
      const defSub = le.kind === "payday" ? (amt || "Direct deposit") : le.kind === "work" ? "Shift" : "Due";
      evs.push({ code: le.title, title: `${m.icon || ""} ${le.title}`.trim(), sub: le.sub || defSub, time: le.time || (le.kind === "payday" ? "" : ""), room: le.kind === "payday" && amt ? amt : "", color: m.color || DIM, kind: le.kind, icon: m.icon });
    }
    // paydays/work first so they read at a glance, then classes, then due dates
    const rank = { payday: 0, work: 1, class: 2 };
    return evs.sort((a, b) => (rank[a.kind] ?? 3) - (rank[b.kind] ?? 3));
  };
  const nextPayday = LIFE_EVENTS
    .filter(le => le.kind === "payday")
    .map(le => ({ le, d: new Date(le.date + "T00:00:00") }))
    .filter(x => x.d >= now0)
    .sort((a, b) => a.d - b.d)[0];
  const nextPaydayDays = nextPayday ? Math.ceil((nextPayday.d - now0) / 864e5) : null;
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const [monthCursor, setMonthCursor] = useState(() => ({ y: now0.getFullYear(), m: now0.getMonth() }));
  const [selDate, setSelDate] = useState(() => isoLocal(now0));
  const firstOfMonth = new Date(monthCursor.y, monthCursor.m, 1);
  const gridStart = new Date(firstOfMonth); gridStart.setDate(1 - firstOfMonth.getDay());
  const calCells = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(gridStart); d.setDate(gridStart.getDate() + i);
    return { d, inMonth: d.getMonth() === monthCursor.m, iso: isoLocal(d), isToday: sameDay(d, now0), events: eventsForDate(d) };
  });
  const selDateObj = new Date(selDate + "T12:00:00");
  const selEvents = eventsForDate(selDateObj);
  const stepMonth = (dir) => setMonthCursor(mc => { const nm = mc.m + dir; return { y: mc.y + Math.floor(nm / 12), m: ((nm % 12) + 12) % 12 }; });
  const upcoming = (detail?.schedule || [])
    .flatMap(w => w.items.map(it => ({ ...it, week: w.week })))
    .map(it => ({ ...it, d: new Date(it.due + "T23:59:59") }))
    .filter(it => it.d >= now0)
    .sort((a, b) => a.d - b.d)
    .slice(0, 5);
  const daysUntil = (d) => Math.ceil((d - now0) / 864e5);

  // #3 Spaced repetition — per-class set of flashcard indices you MISSED, persisted.
  // Missed cards resurface until you get them right; a review-queue count surfaces it.
  const [missed, setMissed] = useState(() => {
    try { return JSON.parse(localStorage.getItem("acadMissed") || "{}"); } catch { return {}; }
  });
  useEffect(() => { try { localStorage.setItem("acadMissed", JSON.stringify(missed)); } catch {} }, [missed]);
  const missCount = (missed[cls] || []).length;
  const markCard = (idx, wasMissed) => setMissed(mm => {
    const cur = new Set(mm[cls] || []);
    if (wasMissed) cur.add(idx); else cur.delete(idx);
    return { ...mm, [cls]: [...cur] };
  });
  // #1 Deck generation — SCHOLAR-written cards appended per class, persisted, and
  // merged into `deck` below so FLASH is never just the ~4 hand-seeded cards.
  const [extraCards, setExtraCards] = useState(() => {
    try { return JSON.parse(localStorage.getItem("acadExtra") || "{}"); } catch { return {}; }
  });
  useEffect(() => { try { localStorage.setItem("acadExtra", JSON.stringify(extraCards)); } catch {} }, [extraCards]);
  const [genning, setGenning] = useState(false);
  const genDeck = async () => {
    if (genning) return;
    setGenning(true);
    try {
      const avoid = [...STUDY[cls].flash, ...(extraCards[cls] || [])].map(c => c.q);
      const r = await fetch("/api/academics/gen-deck", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ subject: `${C.name} ${C.title}`, count: 8, avoid }),
      });
      const j = await r.json();
      if (j.cards?.length) setExtraCards(x => ({ ...x, [cls]: [...(x[cls] || []), ...j.cards] }));
    } catch { /* ignore */ } finally { setGenning(false); }
  };

  // Next card: 55% of the time resurface a still-missed card (not the current one),
  // otherwise walk forward. So weak cards keep coming back until cleared.
  const nextCard = () => setFIdx(cur => {
    const len = STUDY[cls].flash.length + (extraCards[cls]?.length || 0);
    const pool = (missed[cls] || []).filter(i => i !== cur && i < len);
    if (pool.length && Math.random() < 0.55) return pool[Math.floor(Math.random() * pool.length)];
    return (cur + 1) % len;
  });

  // Live flashcard deck = hand-seeded + SCHOLAR-generated (merged, per class).
  const deck = [...S.flash, ...(extraCards[cls] || [])];

  const [fIdx, setFIdx] = useState(0);
  const [showA, setShowA] = useState(false);

  const makeTiles = (pairs) => {
    const t = [];
    pairs.forEach(([a, b], i) => { t.push({ id: i + "t", pair: i, text: a }); t.push({ id: i + "d", pair: i, text: b }); });
    for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[t[i], t[j]] = [t[j], t[i]]; }
    return t;
  };
  const [tiles, setTiles] = useState(() => makeTiles(STUDY.biology.pairs));
  const [sel, setSel] = useState(null);
  const [locked, setLocked] = useState([]);
  const [wrong, setWrong] = useState([]);
  const clickTile = (t) => {
    if (locked.includes(t.id) || wrong.length) return;
    if (!sel) return setSel(t);
    if (sel.id === t.id) return setSel(null);
    if (sel.pair === t.pair) { setLocked(l => [...l, sel.id, t.id]); setSel(null); bump(+1); }
    else { setWrong([sel.id, t.id]); setTimeout(() => { setWrong([]); setSel(null); }, 420); }
  };
  const matchDone = locked.length === tiles.length;

  const [essay, setEssay] = useState("");
  const [graded, setGraded] = useState(null);
  const gradeEssay = () => {
    const hits = S.write.keys.filter(k => essay.toLowerCase().includes(k)).length;
    const s = Math.min(10, 4 + hits * 1.5);
    setGraded(s.toFixed(1)); bump(Math.round(s / 3));
  };

  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const score = S.exam.reduce((s, q, i) => s + (answers[i] === q.ans ? 1 : 0), 0);

  const switchClass = (id) => {
    if (id === cls) return;
    setCls(id);
    setFIdx(0); setShowA(false);
    setTiles(makeTiles(STUDY[id].pairs)); setSel(null); setLocked([]); setWrong([]);
    setEssay(""); setGraded(null);
    setAnswers({}); setSubmitted(false);
  };

  const [msgs, setMsgs] = useState([{ who: "agent", text: "I'm SCHOLAR, your study coach. Pick a class, then Flash / Match / Write / Exam to drill it, hit Generate Cards for a fresh AI deck, or ask me anything about the material. I run active-recall and never submit work for you." }]);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const [src, setSrc] = useState(() => { try { return localStorage.getItem("scholarSrc") || "hq"; } catch { return "hq"; } });
  useEffect(() => { try { localStorage.setItem("scholarSrc", src); } catch {} }, [src]);
  const chatBoxRef = useRef(null);
  // Scroll the chat's OWN container — never scrollIntoView, which on mount drags
  // the whole page down to the chat and lands you at the bottom of the tab.
  useEffect(() => { const el = chatBoxRef.current; if (el) el.scrollTop = el.scrollHeight; }, [msgs, typing]);
  const send = async () => {
    const text = draft.trim(); if (!text || typing) return;
    const history = msgs.map(m => ({ role: m.who === "you" ? "user" : "assistant", content: m.text }));
    setMsgs(m => [...m, { who: "you", text }]); setDraft(""); setTyping(true);
    try {
      const r = await fetch("/api/academics/scholar", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: text, history, class: C?.name ?? "", target: src }),
      });
      const j = await r.json();
      setMsgs(m => [...m, { who: "agent", text: j.reply || j.error || "SCHOLAR is offline." }]);
    } catch {
      setMsgs(m => [...m, { who: "agent", text: "Can't reach SCHOLAR right now." }]);
    } finally { setTyping(false); }
  };

  /* work recorder — clock in on a class, do the work, session gets logged */
  const [rec, setRec] = useState(null); // {task, cls, secs, paused}
  const [task, setTask] = useState("");
  const [sessions, setSessions] = useState<any[]>([]);
  useEffect(() => {
    if (!rec || rec.paused) return;
    const iv = setInterval(() => setRec(r => r ? { ...r, secs: r.secs + 1 } : r), 1000);
    return () => clearInterval(iv);
  }, [rec?.paused, !!rec]);
  const fmt = (sec) => {
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`;
  };
  const startRec = () => setRec({ task: task.trim() || "untitled session", cls: C.name, secs: 0, paused: false });
  const stopRec = () => {
    if (rec && rec.secs > 0) setSessions(sl => [{ cls: rec.cls, task: rec.task, secs: rec.secs, when: "just now" }, ...sl]);
    setRec(null); setTask("");
  };
  const todaySecs = sessions.filter(x => x.when.includes("today") || x.when === "just now").filter(x => x.cls === C.name).reduce((a, b) => a + b.secs, 0) + (rec && rec.cls === C.name ? rec.secs : 0);

  const totalCr = CLASSES.reduce((a, c) => a + (c.credits || 0), 0);
  const pctShown = useCountUp(semPct, 900, 0);
  const mShown = mastery[cls] || 0;

  return (
    <div style={{ height: "100vh", background: BG, color: INK, fontFamily: "'Inter', ui-sans-serif, sans-serif", fontSize: 13.5, WebkitFontSmoothing: "antialiased", overflowX: "hidden", overflowY: "auto", position: "relative" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Archivo+Black&family=Inter:wght@400;500;600;700&display=swap');
        * { box-sizing: border-box; }
        .disp { font-family: 'Archivo Black', sans-serif; }

        /* layout grids — desktop values; stacked on phones so the SAME arena
           fits the mobile academics tab (/m/academics) without overflow. */
        .sa-wrap  { padding: 26px 34px 20px; }
        .sa-stat  { display: grid; grid-template-columns: 320px 1fr; gap: 26px; align-items: end; }
        .sa-tiles { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; }
        .sa-main  { display: grid; grid-template-columns: 1fr 350px; gap: 26px; align-items: start; }
        .sa-g4    { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
        .sa-week  { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; }
        @media (max-width: 820px) {
          .sa-wrap  { padding: 18px 14px 20px; }
          .sa-stat  { grid-template-columns: 1fr; gap: 16px; }
          .sa-tiles { grid-template-columns: repeat(2, 1fr); }
          .sa-main  { grid-template-columns: 1fr; gap: 16px; }
          .sa-g4    { grid-template-columns: repeat(2, 1fr); }
          .sa-week  { grid-template-columns: 1fr; }
          .sa-hide-sm { display: none !important; }
          .sa-head { padding: 0 14px !important; }
        }
        .num { font-variant-numeric: tabular-nums; }
        .hardbtn:hover { transform: translate(-2px,-2px); box-shadow: 3px 3px 0 ${REDD}; }
        .hardbtn:active { transform: translate(0,0); box-shadow: 0 0 0 ${REDD}; }
        .ctile { transition: transform .12s ease, box-shadow .12s ease, background .15s, border-color .15s; cursor: pointer; }
        .ctile:hover { transform: translate(-2px,-2px); box-shadow: 4px 4px 0 rgba(229,72,77,.85); }
        .qopt { transition: transform .1s ease, background .12s, border-color .12s; }
        .qopt:hover { transform: translateX(4px); }
        .gridrow { transition: background .12s ease; }
        .gridrow:hover { background: rgba(229,72,77,.07) !important; }
        .gcell { transition: background .14s ease, color .12s ease; cursor: pointer; }
        .gcol-head { cursor: pointer; transition: color .14s ease, background .14s ease; }
        .gcol-head:hover { color: ${REDD} !important; background: rgba(229,72,77,.08); }
        .kdot { display:inline-block; width:7px; height:7px; border-radius:99px; }
        .legchip { display:inline-flex; align-items:center; gap:6px; }
        @keyframes shimmer { from { transform: translateX(-140%); } to { transform: translateX(140%); } }
        @keyframes rowin { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
        .rowin { animation: rowin .34s cubic-bezier(.2,.9,.3,1) both; }
        .daycard { animation: dropIn .34s cubic-bezier(.2,.9,.3,1) both; }
        .daycard:hover { transform: translate(-2px,-3px); box-shadow: 5px 6px 0 rgba(229,72,77,.85); border-color: ${REDD} !important; }
        .sa-cal { display: grid; grid-template-columns: 1fr 340px; gap: 18px; align-items: start; }
        @media (max-width: 820px) { .sa-cal { grid-template-columns: 1fr; } }
        .calnav { width: 30px; height: 30px; border-radius: 99px; border: 1px solid ${LINE}; background: ${PANEL2}; color: ${INK}; font-size: 15px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: background .14s, border-color .14s, color .14s; }
        .calnav:hover { background: ${REDD}; border-color: ${REDD}; color: ${BG}; }
        .calnav.sm { width: 26px; height: 26px; font-size: 13px; }
        .caltoday { padding: 0 13px; height: 30px; border-radius: 99px; border: 1px solid ${LINE}; background: ${PANEL2}; color: ${INK}; font-size: 11.5px; font-weight: 600; cursor: pointer; transition: background .14s, color .14s; }
        .caltoday:hover { background: rgba(229,72,77,.2); color: ${INK}; }
        .calcell { transition: transform .14s ease, border-color .14s ease, box-shadow .14s ease; }
        .calcell:hover { transform: translateY(-3px); border-color: rgba(229,72,77,.6) !important; box-shadow: 0 10px 22px -10px rgba(0,0,0,.8), 0 0 0 1px rgba(229,72,77,.25); z-index: 2; }
        .evpill { display:flex; align-items:center; gap:5px; padding:2px 5px 2px 4px; border-radius:5px; min-width:0; transition: transform .12s ease; }
        .calcell:hover .evpill { transform: translateX(1px); }
        @keyframes cashglow { 0%,100% { box-shadow: inset 0 0 14px rgba(63,185,80,.10), 0 0 0 1px rgba(63,185,80,.18); } 50% { box-shadow: inset 0 0 20px rgba(63,185,80,.22), 0 0 0 1px rgba(63,185,80,.4); } }
        .paycell { animation: cashglow 3.4s ease-in-out infinite; }
        .agcard { transition: transform .14s ease, background .14s ease; }
        .agcard:hover { transform: translateX(3px); background: ${PANEL2} !important; }
        textarea { resize: none; } textarea:focus, input:focus { outline: none; border-color: ${REDD} !important; }
        @keyframes shake { 0%,100% { transform: translateX(0);} 25% { transform: translateX(-5px);} 75% { transform: translateX(5px);} }
        @keyframes slideIn { from { opacity: 0; transform: translateX(-16px);} to { opacity: 1; transform: none;} }
        @keyframes dropIn { from { opacity: 0; transform: translateY(-10px);} to { opacity: 1; transform: none;} }
        @keyframes tick { from { transform: translateX(0);} to { transform: translateX(-50%);} }
        @keyframes blink { 0%,80%,100% { opacity:.2;} 40% { opacity:1;} }
        @keyframes stampblink { 0%,100% { opacity: 1;} 50% { opacity: .35;} }
        @keyframes pole { from { background-position: 0 0;} to { background-position: 34px 0;} }
        @keyframes drift { from { background-position: 0 0;} to { background-position: 240px 240px;} }
        @keyframes sweep { from { left: -12%; } to { left: 112%; } }
        @keyframes drawline { from { stroke-dashoffset: 220; } to { stroke-dashoffset: 0; } }
        @keyframes pulse { 0%,100% { box-shadow: 0 0 0 0 rgba(99,181,127,.5);} 70% { box-shadow: 0 0 0 7px rgba(99,181,127,0);} }
        .slide { animation: slideIn .3s cubic-bezier(.2,.9,.3,1) both; }
        .drop { animation: dropIn .3s cubic-bezier(.2,.9,.3,1) both; }
        .sparkdraw { animation: drawline .9s cubic-bezier(.2,.9,.3,1) both .15s; }
        .dot { width:5px; height:5px; background:${DIM}; display:inline-block; animation: blink 1.1s infinite; }
        ::-webkit-scrollbar { width: 8px; } ::-webkit-scrollbar-thumb { background: #26262a; }
        @keyframes drawline2 { from { stroke-dashoffset: 220; } to { stroke-dashoffset: 0; } }
        .bignum { transition: text-shadow .16s ease, transform .16s ease; cursor: default; display: inline-block; }
        .bignum:hover { text-shadow: 7px 7px 0 ${REDD}; transform: translate(-3px,-3px); }
        .ctile:hover .sparkdraw { animation: drawline2 .7s cubic-bezier(.2,.9,.3,1) both; }
        .modetab { position: relative; border: none; cursor: pointer; background: transparent; color: ${DIM}; transition: color .15s, transform .18s ease; }
        .modetab::after { content:''; position: absolute; left: 18%; right: 18%; bottom: 6px; height: 2px; background: ${REDD}; transform: scaleX(0); transition: transform .18s ease; }
        .modetab:hover:not(.on) { color: ${INK}; transform: translateY(-2px); }
        .modetab:hover:not(.on)::after { transform: scaleX(1); }
        .modetab.on { background: ${REDD}; color: ${BG}; transform: skewX(-6deg); }
        .qopt { position: relative; }
        .qopt::before { content:''; position: absolute; left: 0; top: 0; bottom: 0; width: 0; background: ${REDD}; transition: width .14s ease; }
        .qopt:hover::before { width: 4px; }
        .polefill { animation: pole 1.1s linear infinite; }
        .polebox:hover .polefill { animation-duration: .3s; }
        .polebox:hover { border-color: ${REDD} !important; }
        .msgb { transition: transform .15s ease, border-color .15s ease; }
        .msgb:hover { transform: translateX(3px); }
        .tickerwrap { animation: tick 26s linear infinite; }
        .tickerwrap:hover { animation-play-state: paused; }
        .tickitem { transition: color .15s ease; cursor: default; }
        .tickitem:hover { color: ${INK}; }
        .headmark { transition: transform .18s ease, text-shadow .18s ease; cursor: default; }
        .headmark:hover { transform: skewX(-6deg) translate(-2px,-2px); text-shadow: 4px 4px 0 ${REDD}; }
      `}</style>

      {/* drifting hatch — the room breathes */}
      <div style={{
        position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none", opacity: .05,
        backgroundImage: `repeating-linear-gradient(-45deg, ${INK} 0 1px, transparent 1px 24px)`,
        animation: "drift 40s linear infinite",
      }} />
      {/* red scan sweep across the top */}
      <div style={{ position: "fixed", top: 0, left: "-12%", width: "60%", height: 2, background: `linear-gradient(90deg, transparent, ${REDD}, transparent)`, zIndex: 3, animation: "sweep 7s ease-in-out infinite", opacity: .6, pointerEvents: "none" }} />

      {/* ══ HEADER ══ */}
      <div className="sa-head" style={{ borderBottom: `2px solid ${INK}`, padding: "0 34px", display: "flex", alignItems: "stretch", justifyContent: "space-between", position: "sticky", top: 0, zIndex: 6, background: BG }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px 0" }}>
          <button
            onClick={() => router.back()}
            className="sa-back"
            style={{ background: PANEL, color: INK, border: `1px solid ${LINE}`, padding: "7px 13px", fontSize: 12, letterSpacing: ".08em", cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}
            onMouseEnter={(e) => { e.currentTarget.style.borderColor = REDD; }}
            onMouseLeave={(e) => { e.currentTarget.style.borderColor = LINE; }}
          >‹ BACK</button>
          <div className="disp headmark" style={{ fontSize: 20, letterSpacing: "-.01em", transform: "skewX(-6deg)" }}>
            ACADEMICS<span style={{ color: REDD }}>.</span>
          </div>
          <div className="sa-hide-sm" style={{ fontSize: 11, color: DIM, letterSpacing: ".14em", paddingTop: 4 }}>FALL 2026 — STARTS AUG 24</div>
        </div>
        <div className="sa-hide-sm" style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 11.5, color: DIM, letterSpacing: ".08em" }}>
          <span style={{ width: 8, height: 8, background: GOOD, display: "inline-block", animation: "pulse 2.2s infinite" }} />
          {rec && <span className="disp num" style={{ display: "flex", alignItems: "center", gap: 7, color: REDD, marginRight: 16 }}>
            <span style={{ width: 8, height: 8, background: REDD, borderRadius: 99, animation: "stampblink 1s steps(1) infinite", display: "inline-block" }} />
            REC {fmt(rec.secs)}
          </span>}
          AGENT ONLINE · SYNCED 2 MIN AGO
        </div>
      </div>

      <div className="sa-wrap" style={{ maxWidth: 1280, margin: "0 auto", position: "relative", zIndex: 1 }}>

        {/* ══ STAT SCREEN ══ */}
        <div className="sa-stat" style={{ marginBottom: 24 }}>
          <div className="slide">
            <div style={{ fontSize: 11, letterSpacing: ".22em", color: DIM, marginBottom: 2 }}>FALL 2026 · SEMESTER PROGRESS</div>
            <span className="disp num bignum" style={{ fontSize: 108, lineHeight: .95, letterSpacing: "-.03em" }}>{pctShown.replace(/^-/, "")}<span style={{ fontSize: 46, color: GOOD }}>%</span></span>
            <div style={{ height: 9, background: PANEL, border: `1.5px solid ${LINE}`, marginTop: 6, position: "relative", maxWidth: 300, overflow: "hidden" }}>
              <div style={{ position: "absolute", inset: 1.5, width: `calc(${Math.max(0, semPct)}% - 3px)`, background: GOOD, transition: "width .9s cubic-bezier(.22,1,.36,1)" }} />
              <div style={{ position: "absolute", top: 0, bottom: 0, width: "38%", background: "linear-gradient(90deg, transparent, rgba(99,181,127,.5), transparent)", animation: "shimmer 2.8s ease-in-out infinite", pointerEvents: "none" }} />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
              <span className="disp" style={{ fontSize: 11, color: BG, background: GOOD, padding: "3px 8px" }}>{CLASSES.length} CLASSES · {totalCr} HRS</span>
              <span style={{ fontSize: 11.5, color: MUTE }}>{semPct <= 0 ? "starts Aug 24" : `${weeksLeft} weeks left`} · {TERM.name}</span>
            </div>
          </div>

          {/* class tiles — click one to load its arena */}
          <div className="sa-tiles">
            {CLASSES.map((c, i) => {
              const active = c.id === cls;
              return (
                <div key={c.id} onClick={() => switchClass(c.id)} className="ctile slide" style={{
                  animationDelay: `${i * 70}ms`, background: active ? PANEL2 : PANEL,
                  border: `2px solid ${active ? REDD : c.risk ? "rgba(229,72,77,.5)" : LINE}`,
                  boxShadow: active ? `5px 5px 0 rgba(229,72,77,.9)` : "none",
                  transform: active ? "translate(-2px,-2px)" : "none",
                  padding: "13px 15px", position: "relative",
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 3 }}>
                    <span className="disp" style={{ fontSize: 12, letterSpacing: ".05em", color: active ? INK : DIM }}>{c.name}</span>
                    <span className="disp num" style={{ fontSize: 9, color: DIM }}>{c.credits}.0 HR</span>
                  </div>
                  <div style={{ fontSize: 11, color: active ? INK : MUTE, marginBottom: 9, lineHeight: 1.25, minHeight: 28 }}>{c.title}</div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                    <span className="disp num" style={{ fontSize: c.time === "ONLINE" ? 17 : 23, letterSpacing: "-.02em" }}>{c.time}</span>
                    <span className="disp" style={{ fontSize: 13, color: DIM }}>{c.days}</span>
                  </div>
                  <div style={{ fontSize: 10.5, color: MUTE, marginTop: 7, lineHeight: 1.45 }}>
                    {c.room}<br />{c.prof} · CRN {c.crn}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ══ CALENDAR — month view + agenda ══ */}
        <div className="slide sa-cal" style={{ marginBottom: 24 }}>

          <div style={{ background: `linear-gradient(180deg, ${PANEL}, ${BG})`, border: `1px solid ${LINE}`, borderRadius: 14, padding: "18px 20px 20px", position: "relative", overflow: "hidden" }}>
            <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 2, background: `linear-gradient(90deg, ${REDD}, transparent 70%)`, opacity: .7 }} />
            <div style={{ position: "absolute", top: -60, right: -60, width: 180, height: 180, borderRadius: "50%", background: "radial-gradient(circle, rgba(63,185,80,.10), transparent 70%)", pointerEvents: "none" }} />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, position: "relative" }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span className="disp" style={{ fontSize: 21, color: INK, letterSpacing: "-.01em", textTransform: "uppercase" }}>{MONTHS[monthCursor.m]}</span>
                <span className="disp num" style={{ fontSize: 16, color: REDD }}>{monthCursor.y}</span>
                {nextPaydayDays != null && (
                  <button onClick={() => { const d = nextPayday.d; setMonthCursor({ y: d.getFullYear(), m: d.getMonth() }); setSelDate(isoLocal(d)); }}
                    title="Jump to next payday"
                    style={{ marginLeft: 4, display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(63,185,80,.12)", border: "1px solid rgba(63,185,80,.4)", borderRadius: 99, padding: "3px 11px", cursor: "pointer", color: "#3FB950", fontSize: 11.5, fontWeight: 600, fontFamily: "inherit" }}>
                    💵 {nextPaydayDays === 0 ? "Payday today" : `Payday in ${nextPaydayDays}d`}
                  </button>
                )}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => stepMonth(-1)} className="calnav">‹</button>
                <button onClick={() => { setMonthCursor({ y: now0.getFullYear(), m: now0.getMonth() }); setSelDate(isoLocal(now0)); }} className="caltoday">Today</button>
                <button onClick={() => stepMonth(1)} className="calnav">›</button>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6, marginBottom: 8 }}>
              {DOW.map((w, wi) => <div key={w} className="disp" style={{ fontSize: 10, color: wi === 0 || wi === 6 ? "rgba(184,182,177,.4)" : MUTE, textAlign: "center", letterSpacing: ".14em" }}>{w.toUpperCase()}</div>)}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
              {calCells.map((cell, i) => {
                const sel = cell.iso === selDate;
                const isPayday = cell.events.some(e => e.kind === "payday");
                const isWork = cell.events.some(e => e.kind === "work");
                const weekend = i % 7 === 0 || i % 7 === 6;
                const bg = isPayday ? "linear-gradient(158deg, rgba(63,185,80,.20), rgba(63,185,80,.03))"
                  : cell.isToday ? "linear-gradient(158deg, rgba(229,72,77,.22), rgba(229,72,77,.04))"
                  : sel ? `linear-gradient(158deg, ${PANEL2}, ${BG})`
                  : weekend ? `linear-gradient(158deg, ${PANEL}, ${BG})`
                  : `linear-gradient(158deg, ${PANEL2}, ${BG})`;
                return (
                  <div key={i} onClick={() => setSelDate(cell.iso)} className={`calcell${isPayday ? " paycell" : ""}`} style={{
                    minHeight: 84, borderRadius: 10, padding: "6px 7px", cursor: "pointer", position: "relative", background: bg,
                    border: sel ? `1.5px solid ${REDD}` : isPayday ? "1px solid rgba(63,185,80,.45)" : cell.isToday ? "1px solid rgba(229,72,77,.4)" : `1px solid ${LINE}`,
                    opacity: cell.inMonth ? 1 : .3,
                    display: "flex", flexDirection: "column", gap: 3, overflow: "hidden",
                  }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <span className={cell.isToday ? "disp" : ""} style={{ fontSize: cell.isToday ? 13.5 : 12.5, fontWeight: cell.isToday ? 400 : 600, color: cell.isToday ? REDD : isPayday ? "#4EC16A" : weekend ? MUTE : INK, lineHeight: 1 }}>{cell.d.getDate()}</span>
                      {isPayday && <span style={{ fontSize: 11, lineHeight: 1 }}>💵</span>}
                      {!isPayday && isWork && <span style={{ fontSize: 10, lineHeight: 1, opacity: .85 }}>💼</span>}
                    </div>
                    {cell.events.slice(0, 3).map((e, ei) => {
                      const label = e.kind === "class" ? e.title.replace("CSCI ", "") : e.kind === "payday" ? "Payday" : e.kind === "work" ? "Work" : e.title.replace(/^[^\w]+\s*/, "");
                      return (
                        <div key={ei} className="evpill" style={{ background: `${e.color}1c`, boxShadow: `inset 2.5px 0 0 ${e.color}` }}>
                          <span style={{ fontSize: 9, fontWeight: 700, color: e.color, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", letterSpacing: ".01em" }}>{label}</span>
                        </div>
                      );
                    })}
                    {cell.events.length > 3 && <span style={{ fontSize: 8.5, color: MUTE, paddingLeft: 4, letterSpacing: ".04em" }}>+{cell.events.length - 3} more</span>}
                  </div>
                );
              })}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", marginTop: 14, paddingTop: 12, borderTop: `1px solid ${LINE}` }}>
              {[["💵", "#3FB950", "Payday"], ["💼", "#6E8BB5", "Work shift"], ["📝", "#E5484D", "Assignment / due"], ["🎓", "#A86DFF", "Class"]].map(([ic, col, lab]) => (
                <span key={lab} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 10.5, color: MUTE }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: col }} />{lab}
                </span>
              ))}
            </div>
          </div>

          <div style={{ background: `linear-gradient(180deg, ${PANEL}, ${BG})`, border: `1px solid ${LINE}`, borderRadius: 14, padding: "18px 18px 20px", display: "flex", flexDirection: "column", position: "relative", overflow: "hidden" }}>
            <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 2, background: `linear-gradient(90deg, ${REDD}, transparent 70%)`, opacity: .7 }} />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <span className="disp" style={{ fontSize: 15, color: INK, letterSpacing: ".02em", textTransform: "uppercase" }}>Scheduled</span>
              <div style={{ display: "flex", gap: 6 }}>
                <button onClick={() => setSelDate(isoLocal(new Date(selDateObj.getTime() - 864e5)))} className="calnav sm">‹</button>
                <button onClick={() => setSelDate(isoLocal(new Date(selDateObj.getTime() + 864e5)))} className="calnav sm">›</button>
              </div>
            </div>
            <div style={{ fontSize: 12, color: DIM, marginBottom: 14, letterSpacing: ".02em" }}>{selDateObj.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 11, overflowY: "auto", maxHeight: 540 }}>
              {selEvents.length === 0
                ? <div style={{ fontSize: 12.5, color: MUTE, padding: "28px 0", textAlign: "center", lineHeight: 1.5 }}>Nothing scheduled.<br /><span style={{ color: "rgba(184,182,177,.5)" }}>You&apos;re clear.</span></div>
                : selEvents.map((e, i) => {
                  const kindLabel = e.kind === "class" ? "CLASS" : e.kind === "payday" ? "PAYDAY" : e.kind === "work" ? "WORK" : e.kind.toUpperCase();
                  return (
                  <div key={i} onClick={() => e.kind === "class" && setOpenClass(e.code)} className="agcard" style={{
                    background: `linear-gradient(120deg, ${e.color}14, ${PANEL2} 55%)`, borderRadius: 11, padding: "12px 14px 12px 15px",
                    borderLeft: `3px solid ${e.color}`, boxShadow: `inset 0 0 22px -12px ${e.color}`,
                    cursor: e.kind === "class" ? "pointer" : "default", position: "relative",
                  }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 3 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 700, color: INK }}>{e.kind === "class" ? e.code : e.title}</span>
                      <span style={{ fontSize: 8.5, fontWeight: 700, letterSpacing: ".12em", color: e.color, background: `${e.color}22`, padding: "2px 6px", borderRadius: 4 }}>{kindLabel}</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: DIM, marginBottom: e.time || e.room ? 9 : 0, lineHeight: 1.35 }}>{e.sub}</div>
                    {(e.time || e.room) && (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, color: MUTE }}>
                        <span className="num" style={{ display: "flex", alignItems: "center", gap: 6, color: e.color, fontWeight: 600 }}>
                          <span style={{ width: 6, height: 6, borderRadius: 99, background: e.color, boxShadow: `0 0 6px ${e.color}` }} />{e.time}
                        </span>
                        <span>{e.room}</span>
                      </div>
                    )}
                  </div>
                  );
                })}
            </div>
          </div>
        </div>

        {/* ══ MASTERY — barber pole, per selected class ══ */}
        <div className="slide" key={"m" + cls} style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
            <span style={{ fontSize: 11, letterSpacing: ".22em", color: DIM }}>
              <span className="disp" style={{ color: REDD }}>{C.name}</span>&nbsp; MASTERY — WHAT THE AGENT SAYS YOU ACTUALLY KNOW
            </span>
            <span style={{ display: "inline-flex", alignItems: "baseline", gap: 12 }}>
              {streak.count > 0 && (
                <span className="disp num" style={{ fontSize: 11, letterSpacing: ".08em", color: "#E8912A" }} title="Daily study streak — study any day to keep it alive">
                  🔥 {streak.count}-DAY STREAK
                </span>
              )}
              <span className="disp num" style={{ fontSize: 15 }}>{mShown}<span style={{ fontSize: 11 }}>%</span></span>
            </span>
          </div>
          <div className="polebox" style={{ height: 14, background: PANEL, border: `2px solid ${LINE}`, position: "relative", transition: "border-color .2s" }}>
            <div className="polefill" style={{
              position: "absolute", inset: 2, width: `calc(${mShown}% - 4px)`,
              background: `repeating-linear-gradient(-45deg, ${REDD} 0 8px, #C43A3F 8px 17px)`,
              backgroundSize: "34px 34px",
              transition: "width .5s cubic-bezier(.22,1,.36,1)",
            }} />
          </div>
          <div style={{ fontSize: 11.5, color: MUTE, marginTop: 6 }}>weakest front: <span style={{ color: DIM }}>{S.weak}</span> — this class's deck is weighted toward it</div>
        </div>

        {/* ══ COURSE INTEL + WHAT'S DUE NEXT (classes with a real syllabus) ══ */}
        {detail && (
          <div className="slide" key={"intel" + cls} style={{ marginBottom: 24, background: PANEL, border: `2px solid ${LINE}` }}>
            <div style={{ padding: "12px 18px", borderBottom: `2px solid ${INK}`, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span className="disp" style={{ fontSize: 13, letterSpacing: ".04em", transform: "skewX(-6deg)" }}>{C.name}<span style={{ color: REDD }}>//</span>INTEL</span>
              {detail.term && <span className="num" style={{ marginLeft: "auto", fontSize: 10, color: MUTE, letterSpacing: ".08em" }}>{detail.term}</span>}
            </div>
            <div style={{ padding: "14px 18px" }}>
              <div style={{ fontSize: 12.5, color: DIM, lineHeight: 1.55, marginBottom: 16 }}>{detail.overview}</div>
              <div style={{ fontSize: 10.5, letterSpacing: ".18em", color: MUTE, marginBottom: 8 }}>WHAT&apos;S DUE NEXT</div>
              {upcoming.length === 0
                ? <div style={{ fontSize: 12, color: MUTE }}>Nothing upcoming — you&apos;re clear.</div>
                : upcoming.map((it, i) => {
                    const du = daysUntil(it.d);
                    const urgent = du <= 2;
                    return (
                      <div key={i} style={{ display: "flex", alignItems: "baseline", gap: 12, padding: "8px 0", borderBottom: i < upcoming.length - 1 ? `1px solid ${LINE}` : "none" }}>
                        <span className="disp num" style={{ fontSize: 11, color: urgent ? REDD : GOOD, minWidth: 62, letterSpacing: ".04em" }}>{du <= 0 ? "TODAY" : `IN ${du}D`}</span>
                        <span style={{ flex: 1, fontSize: 12.5, color: INK, lineHeight: 1.35 }}>{it.name}</span>
                        <span style={{ fontSize: 9.5, color: MUTE, textTransform: "uppercase", letterSpacing: ".1em", flexShrink: 0 }}>{it.kind}</span>
                      </div>
                    );
                  })}
              {detail.latePolicy && <div style={{ marginTop: 14, fontSize: 11, color: "#E8912A", lineHeight: 1.5, borderLeft: `3px solid #E8912A`, paddingLeft: 11 }}>⚠ {detail.latePolicy}</div>}
              {detail.gradingRule && <div style={{ marginTop: 8, fontSize: 11, color: MUTE, lineHeight: 1.5, borderLeft: `3px solid ${LINE}`, paddingLeft: 11 }}>{detail.gradingRule}</div>}

              {detail.objectives?.length > 0 && (
                <div style={{ marginTop: 18 }}>
                  <div style={{ fontSize: 10.5, letterSpacing: ".18em", color: MUTE, marginBottom: 8 }}>LEARNING OBJECTIVES</div>
                  {detail.objectives.map((o, i) => (
                    <div key={i} style={{ display: "flex", gap: 8, fontSize: 11.5, color: DIM, lineHeight: 1.5, padding: "3px 0" }}>
                      <span style={{ color: REDD, flexShrink: 0 }}>▸</span><span>{o}</span>
                    </div>
                  ))}
                </div>
              )}

              {detail.materials?.length > 0 && (
                <div style={{ marginTop: 18 }}>
                  <div style={{ fontSize: 10.5, letterSpacing: ".18em", color: MUTE, marginBottom: 8 }}>MATERIALS</div>
                  {detail.materials.map((m, i) => (
                    <div key={i} style={{ fontSize: 11.5, color: DIM, lineHeight: 1.5, padding: "2px 0" }}>{m}</div>
                  ))}
                </div>
              )}

              {detail.files?.length > 0 && (
                <div style={{ marginTop: 18 }}>
                  <div style={{ fontSize: 10.5, letterSpacing: ".18em", color: MUTE, marginBottom: 8 }}>COURSE FILES</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {detail.files.map((f, i) => (
                      <a key={i} href={f.url} target="_blank" rel="noreferrer"
                        style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 11.5, color: INK, textDecoration: "none", background: BG, border: `1.5px solid ${LINE}`, padding: "7px 11px" }}>
                        <span style={{ fontSize: 9, letterSpacing: ".1em", color: REDD, textTransform: "uppercase" }}>{f.kind}</span>
                        <span>{f.name}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ══ ARENA + TUTOR ══ */}
        <div className="sa-main">

          {/* ── PER-CLASS STUDY ARENA ── */}
          <div className="slide" style={{ animationDelay: "120ms" }}>
            <div className="sa-moderow" style={{ display: "flex", gap: 0, borderBottom: `2px solid ${INK}` }}>
              <span className="disp sa-modeclass" style={{ fontSize: 12, letterSpacing: ".08em", padding: "11px 16px 11px 0", color: REDD, alignSelf: "center" }}>{C.name} ▸</span>
              {MODES.map((m, i) => (
                <button key={m} onClick={() => setMode(i)} className={`disp modetab${mode === i ? " on" : ""}`}
                  style={{ fontSize: 12, letterSpacing: ".1em", padding: "11px 20px" }}>{m}</button>
              ))}
              <span className="sa-modehint" style={{ marginLeft: "auto", fontSize: 10.5, color: MUTE, alignSelf: "center", letterSpacing: ".1em" }}>FED FROM ITS WEAK TOPICS</span>
            </div>

            <div key={cls + mode} className="drop" style={{ background: PANEL, border: `2px solid ${LINE}`, borderTop: "none", padding: "24px 26px", minHeight: 330 }}>

              {/* FLASH */}
              {mode === 0 && (
                <div className="slide" key={"f" + fIdx + showA}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14 }}>
                    <span style={{ fontSize: 10.5, letterSpacing: ".18em", color: MUTE }}>{C.name} · CARD {fIdx + 1} / {deck.length}{(extraCards[cls]?.length > 0 && fIdx >= S.flash.length) && <span style={{ color: "#63B57F" }}> · GENERATED</span>}{(missed[cls] || []).includes(fIdx) && <span style={{ color: "#E8912A" }}> · ↻ REVIEW</span>}</span>
                    {missCount > 0 && <span style={{ fontSize: 10.5, letterSpacing: ".14em", color: "#E8912A" }}>{missCount} TO REVIEW</span>}
                  </div>
                  <div style={{ fontSize: 17, lineHeight: 1.5, minHeight: 86, fontWeight: 500 }}>
                    {(deck[fIdx] || deck[0]).q}
                    {showA && <div className="slide" style={{ color: DIM, marginTop: 12, fontSize: 14, fontWeight: 400, borderLeft: `3px solid ${REDD}`, paddingLeft: 12 }}>{(deck[fIdx] || deck[0]).a}</div>}
                  </div>
                  <div style={{ display: "flex", gap: 10, marginTop: 18, alignItems: "center" }}>
                    {!showA ? <HardBtn active onClick={() => setShowA(true)}>Reveal</HardBtn> : <>
                      <HardBtn danger onClick={() => { bump(-2); markCard(fIdx, true); setShowA(false); nextCard(); }}>Missed it</HardBtn>
                      <HardBtn onClick={() => { bump(+1); markCard(fIdx, false); setShowA(false); nextCard(); }}>Had it</HardBtn>
                    </>}
                    <button onClick={genDeck} disabled={genning} title="SCHOLAR writes 8 fresh cards for this class"
                      style={{ marginLeft: "auto", background: "transparent", border: `1.5px solid ${LINE}`, color: genning ? MUTE : DIM, fontSize: 11, letterSpacing: ".08em", padding: "7px 12px", cursor: genning ? "default" : "pointer", fontFamily: "inherit" }}>
                      {genning ? "GENERATING…" : "＋ GENERATE CARDS"}
                    </button>
                  </div>
                </div>
              )}

              {/* MATCH */}
              {mode === 1 && (
                <div className="slide">
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14 }}>
                    <span style={{ fontSize: 10.5, letterSpacing: ".18em", color: MUTE }}>{C.name} · PAIR TERM ↔ DEFINITION</span>
                    <span className="disp num" style={{ fontSize: 12 }}>{locked.length / 2} / {S.pairs.length}</span>
                  </div>
                  <div className="sa-g4">
                    {tiles.map(t => {
                      const isL = locked.includes(t.id), isS = sel?.id === t.id, isW = wrong.includes(t.id);
                      return (
                        <div key={t.id} onClick={() => clickTile(t)} className={isL ? "" : "ctile"} style={{
                          padding: "16px 12px", fontSize: 12.5, lineHeight: 1.4, minHeight: 76,
                          display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center",
                          background: isL ? "#10150F" : isS ? PANEL2 : BG,
                          border: `2px solid ${isW ? REDD : isL ? GOOD : isS ? INK : LINE}`,
                          color: isL ? GOOD : INK, opacity: isL ? .65 : 1, cursor: isL ? "default" : "pointer",
                          animation: isW ? "shake .3s" : "none",
                        }}>{t.text}</div>
                      );
                    })}
                  </div>
                  {matchDone && (
                    <div style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 14 }} className="slide">
                      <span className="disp" style={{ color: GOOD, fontSize: 13, letterSpacing: ".06em" }}>CLEARED.</span>
                      <HardBtn onClick={() => { setTiles(makeTiles(S.pairs)); setLocked([]); setSel(null); }}>Run it back</HardBtn>
                    </div>
                  )}
                </div>
              )}

              {/* WRITE */}
              {mode === 2 && (
                <div className="slide">
                  <div style={{ fontSize: 10.5, letterSpacing: ".18em", color: MUTE, marginBottom: 10 }}>{C.name} · CONSTRUCTED RESPONSE</div>
                  <div style={{ fontSize: 16, lineHeight: 1.5, marginBottom: 14, fontWeight: 500 }}>{S.write.prompt}</div>
                  <textarea value={essay} onChange={e => setEssay(e.target.value)} rows={5} placeholder="Write your answer — the agent grades it against the rubric…"
                    style={{ width: "100%", fontFamily: "inherit", fontSize: 13.5, lineHeight: 1.6, color: INK, background: BG, border: `2px solid ${LINE}`, padding: "13px 15px" }} />
                  <div style={{ display: "flex", gap: 14, marginTop: 12, alignItems: "center" }}>
                    <HardBtn active onClick={gradeEssay} disabled={!essay.trim()}>Submit to agent</HardBtn>
                    {graded && <span className="disp num slide" style={{ fontSize: 14, color: graded >= 7 ? GOOD : REDD }}>{graded} / 10</span>}
                  </div>
                  {graded && (
                    <div className="slide" style={{ marginTop: 14, padding: "13px 16px", background: BG, borderLeft: `3px solid ${REDD}` }}>
                      <div style={{ fontSize: 10, letterSpacing: ".18em", color: MUTE, marginBottom: 6 }}>MODEL ANSWER</div>
                      <div style={{ fontSize: 13, color: DIM, lineHeight: 1.6 }}>{S.write.model}</div>
                    </div>
                  )}
                </div>
              )}

              {/* EXAM */}
              {mode === 3 && (
                <div className="slide">
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 16 }}>
                    <span style={{ fontSize: 10.5, letterSpacing: ".18em", color: MUTE }}>{C.name} · MOCK EXAM — BUILT FROM ITS SYLLABUS</span>
                    {submitted && <span className="disp num slide" style={{ fontSize: 15, color: score === S.exam.length ? GOOD : score >= 2 ? INK : REDD }}>{score} / {S.exam.length}</span>}
                  </div>
                  {S.exam.map((q, qi) => (
                    <div key={qi} style={{ marginBottom: 20 }}>
                      <div style={{ fontSize: 14.5, marginBottom: 9, fontWeight: 500 }}><span className="disp num" style={{ color: REDD, marginRight: 10, fontSize: 12 }}>{String(qi + 1).padStart(2, "0")}</span>{q.q}</div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                        {q.opts.map((o, oi) => {
                          const chosen = answers[qi] === oi;
                          const right = submitted && oi === q.ans;
                          const missed = submitted && chosen && oi !== q.ans;
                          return (
                            <div key={oi} onClick={() => !submitted && setAnswers(a => ({ ...a, [qi]: oi }))} className="qopt" style={{
                              padding: "10px 14px", fontSize: 12.5, cursor: submitted ? "default" : "pointer",
                              background: right ? "#10150F" : missed ? "#1A0E0F" : chosen ? PANEL2 : BG,
                              border: `2px solid ${right ? GOOD : missed ? REDD : chosen ? INK : LINE}`,
                              color: right ? GOOD : missed ? REDD : INK,
                            }}>{o}</div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {!submitted ? (
                    <HardBtn active onClick={() => { setSubmitted(true); bump(score * 2); }} disabled={Object.keys(answers).length < S.exam.length}>Submit exam</HardBtn>
                  ) : (
                    <div style={{ display: "flex", gap: 14, alignItems: "center" }} className="slide">
                      <HardBtn onClick={() => { setAnswers({}); setSubmitted(false); }}>Retake</HardBtn>
                      <span style={{ fontSize: 12, color: MUTE }}>missed questions were fed back into this class's deck</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* ── TUTOR LINE ── */}
          <div className="slide" style={{ animationDelay: "200ms", position: "sticky", top: 20, display: "flex", flexDirection: "column", gap: 20 }}>

            {/* ── WORK LOG · RECORD ── */}
            <div style={{ background: PANEL, border: `2px solid ${rec ? REDD : LINE}`, transition: "border-color .25s" }}>
              <div style={{ padding: "12px 18px", borderBottom: `2px solid ${INK}`, display: "flex", alignItems: "center", gap: 10 }}>
                <span className="disp" style={{ fontSize: 13, letterSpacing: ".04em", transform: "skewX(-6deg)" }}>WORK<span style={{ color: REDD }}>//</span>LOG</span>
                {rec && <span style={{ width: 8, height: 8, background: REDD, borderRadius: 99, animation: "stampblink 1s steps(1) infinite", marginLeft: "auto" }} />}
                {!rec && <span className="num" style={{ marginLeft: "auto", fontSize: 10.5, color: MUTE, letterSpacing: ".1em" }}>TODAY ON {C.name}: {fmt(todaySecs)}</span>}
              </div>
              <div style={{ padding: "14px 16px" }}>
                {!rec ? (
                  <div>
                    <input value={task} onChange={e => setTask(e.target.value)} onKeyDown={e => e.key === "Enter" && startRec()}
                      placeholder={`what are you working on? (${C.name})`}
                      style={{ width: "100%", fontFamily: "inherit", fontSize: 12.5, color: INK, background: BG, border: `2px solid ${LINE}`, padding: "9px 12px", marginBottom: 10 }} />
                    <HardBtn active onClick={startRec} style={{ width: "100%", padding: "10px 0" }}>● Start recording</HardBtn>
                  </div>
                ) : (
                  <div className="slide">
                    <div style={{ fontSize: 11, color: MUTE, letterSpacing: ".12em", marginBottom: 2 }}>{rec.cls} — {rec.task.toUpperCase()}</div>
                    <div className="disp num" style={{ fontSize: 40, letterSpacing: "-.02em", lineHeight: 1.1, color: rec.paused ? DIM : INK }}>{fmt(rec.secs)}</div>
                    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                      <HardBtn onClick={() => setRec(r => ({ ...r, paused: !r.paused }))} style={{ flex: 1, padding: "8px 0" }}>{rec.paused ? "Resume" : "Pause"}</HardBtn>
                      <HardBtn danger onClick={stopRec} style={{ flex: 1, padding: "8px 0" }}>■ Stop & log</HardBtn>
                    </div>
                  </div>
                )}
                <div style={{ marginTop: 12, borderTop: `1px solid ${LINE}`, paddingTop: 8 }}>
                  {sessions.slice(0, 3).map((x, i) => (
                    <div key={i} className="msgb" style={{ display: "flex", gap: 10, padding: "6px 0", fontSize: 11.5, alignItems: "baseline" }}>
                      <span className="disp num" style={{ color: REDD, fontSize: 10, minWidth: 44 }}>{fmt(x.secs)}</span>
                      <span style={{ color: INK, fontWeight: 600, whiteSpace: "nowrap" }}>{x.cls}</span>
                      <span style={{ color: MUTE, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>{x.task}</span>
                      <span style={{ color: MUTE, fontSize: 10.5, whiteSpace: "nowrap" }}>{x.when}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

          <div style={{ display: "flex", flexDirection: "column", height: 480, background: PANEL, border: `2px solid ${LINE}` }}>
            <div style={{ padding: "13px 18px", borderBottom: `2px solid ${INK}`, display: "flex", alignItems: "center", gap: 10 }}>
              <span className="disp" style={{ fontSize: 13, letterSpacing: ".04em", transform: "skewX(-6deg)" }}>TUTOR<span style={{ color: REDD }}>//</span>LINE</span>
              <div style={{ marginLeft: "auto", display: "flex", border: `1px solid ${LINE}` }}>
                {["laptop", "hq"].map(t => (
                  <button key={t} onClick={() => setSrc(t)} style={{
                    padding: "3px 9px", fontSize: 10, letterSpacing: ".08em", textTransform: "uppercase",
                    cursor: "pointer", border: "none", fontWeight: 700,
                    background: src === t ? REDD : "transparent", color: src === t ? "#fff" : MUTE,
                  }}>{t}</button>
                ))}
              </div>
            </div>
            <div ref={chatBoxRef} style={{ flex: 1, overflowY: "auto", padding: "16px 14px 6px" }}>
              {msgs.map((m, i) => (
                <div key={i} className="slide" style={{ marginBottom: 12, display: "flex", justifyContent: m.who === "you" ? "flex-end" : "flex-start" }}>
                  <div className="msgb" style={{
                    maxWidth: "88%", padding: "10px 13px", fontSize: 12.5, lineHeight: 1.55,
                    background: m.who === "you" ? INK : BG,
                    color: m.who === "you" ? BG : DIM,
                    border: m.who === "you" ? "none" : `2px solid ${LINE}`,
                    borderLeft: m.who === "you" ? "none" : `3px solid ${REDD}`,
                  }}>{m.text}</div>
                </div>
              ))}
              {typing && (
                <div className="slide" style={{ display: "flex", marginBottom: 12 }}>
                  <div style={{ padding: "11px 14px", background: BG, border: `2px solid ${LINE}`, borderLeft: `3px solid ${REDD}`, display: "flex", gap: 4 }}>
                    <span className="dot" /><span className="dot" style={{ animationDelay: ".18s" }} /><span className="dot" style={{ animationDelay: ".36s" }} />
                  </div>
                </div>
              )}
            </div>
            <div style={{ padding: 13, borderTop: `2px solid ${LINE}`, display: "flex", gap: 8 }}>
              <input value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => e.key === "Enter" && send()}
                placeholder="Talk to him…"
                style={{ flex: 1, fontFamily: "inherit", fontSize: 13, color: INK, background: BG, border: `2px solid ${LINE}`, padding: "10px 13px" }} />
              <HardBtn active onClick={send} style={{ padding: "9px 14px" }}>Send</HardBtn>
            </div>
          </div>
          </div>
        </div>
      </div>

      {/* ══ DAY DETAIL — click a day in THE WEEK ══ */}
      {openDay && (
        <div onClick={() => setOpenDay(null)} style={{ position: "fixed", inset: 0, zIndex: 20, background: "rgba(6,6,7,.82)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "40px 20px", overflowY: "auto" }}>
          <div onClick={e => e.stopPropagation()} className="drop" style={{ width: "min(680px, 100%)", background: PANEL, border: `2px solid ${REDD}`, boxShadow: "8px 8px 0 rgba(229,72,77,.55)" }}>
            <div style={{ position: "sticky", top: 0, background: PANEL, padding: "14px 20px", borderBottom: `2px solid ${INK}`, display: "flex", alignItems: "center", justifyContent: "space-between", zIndex: 1 }}>
              <span className="disp" style={{ fontSize: 16, letterSpacing: ".02em", transform: "skewX(-6deg)" }}>{openDay.day.toUpperCase()}<span style={{ color: REDD }}>//</span>DETAIL</span>
              <button onClick={() => setOpenDay(null)} className="hardbtn" style={{ fontFamily: "'Archivo Black', sans-serif", fontSize: 10, letterSpacing: ".08em", color: INK, background: "transparent", border: `2px solid ${INK}`, padding: "6px 12px", cursor: "pointer" }}>✕ CLOSE</button>
            </div>
            <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 18 }}>
              {openDay.classes.map((c, i) => {
                const info = COURSE_INFO[c.code];
                return (
                  <div key={i} style={{ border: `2px solid ${LINE}`, background: BG }}>
                    <div style={{ padding: "12px 15px", borderBottom: `1px solid ${LINE}` }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                        <span className="disp" style={{ fontSize: 14, letterSpacing: ".02em" }}>{c.code}</span>
                        <span className="num" style={{ fontSize: 12, color: c.time === "async" ? MUTE : GOOD }}>{info?.meeting || c.time}</span>
                      </div>
                      <div style={{ fontSize: 12.5, color: DIM, marginTop: 3 }}>{c.title}</div>
                      <div style={{ fontSize: 11, color: MUTE, marginTop: 4 }}>{c.room}</div>
                    </div>
                    {info ? (
                      <div style={{ padding: "13px 15px", display: "flex", flexDirection: "column", gap: 11 }}>
                        <div>
                          <div style={{ fontSize: 12.5, color: INK }}>{info.instructor}{info.email && <span style={{ color: DIM }}> · {info.email}</span>}</div>
                          {info.office && <div style={{ fontSize: 11, color: MUTE, marginTop: 2 }}>{info.office}</div>}
                          {info.format && <div style={{ fontSize: 11.5, color: DIM, lineHeight: 1.45, marginTop: 4 }}>{info.format}</div>}
                        </div>
                        <div>
                          <div style={{ fontSize: 10, letterSpacing: ".18em", color: MUTE, marginBottom: 6 }}>GRADE BREAKDOWN</div>
                          {info.grading.map((g, gi) => (
                            <div key={gi} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "5px 0", borderBottom: gi < info.grading.length - 1 ? `1px solid ${LINE}` : "none" }}>
                              <span style={{ fontSize: 12, color: DIM, lineHeight: 1.35 }}>{g.component}</span>
                              <span className="disp num" style={{ fontSize: 12, color: INK, whiteSpace: "nowrap" }}>{g.weight}</span>
                            </div>
                          ))}
                        </div>
                        {info.note && <div style={{ fontSize: 11, color: "#E8912A", lineHeight: 1.5, borderLeft: "3px solid #E8912A", paddingLeft: 11 }}>⚠ {info.note}</div>}
                      </div>
                    ) : (
                      <div style={{ padding: "13px 15px", fontSize: 11.5, color: MUTE }}>No syllabus detail yet.</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ══ CLASS DETAIL — tap a column in the SEMESTER GRID ══ */}
      {openClass && (() => {
        const info = COURSE_INFO[openClass];
        return (
          <div onClick={() => setOpenClass(null)} style={{ position: "fixed", inset: 0, zIndex: 21, background: "rgba(6,6,7,.82)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "40px 20px", overflowY: "auto" }}>
            <div onClick={e => e.stopPropagation()} className="drop" style={{ width: "min(560px, 100%)", background: PANEL, border: `2px solid ${REDD}`, boxShadow: "8px 8px 0 rgba(229,72,77,.55)" }}>
              <div style={{ padding: "14px 20px", borderBottom: `2px solid ${INK}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span className="disp" style={{ fontSize: 16, letterSpacing: ".02em", transform: "skewX(-6deg)" }}>{openClass}<span style={{ color: REDD }}>//</span>DETAIL</span>
                <button onClick={() => setOpenClass(null)} className="hardbtn" style={{ fontFamily: "'Archivo Black', sans-serif", fontSize: 10, letterSpacing: ".08em", color: INK, background: "transparent", border: `2px solid ${INK}`, padding: "6px 12px", cursor: "pointer" }}>✕ CLOSE</button>
              </div>
              {info ? (
                <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 13 }}>
                  <div>
                    <div style={{ fontSize: 12.5, color: INK }}>{info.instructor}{info.email && <span style={{ color: DIM }}> · {info.email}</span>}</div>
                    {info.office && <div style={{ fontSize: 11, color: MUTE, marginTop: 2 }}>{info.office}</div>}
                    <div className="num" style={{ fontSize: 12, color: GOOD, marginTop: 5 }}>{info.meeting}{info.room ? ` · ${info.room}` : ""}</div>
                    {info.format && <div style={{ fontSize: 11.5, color: DIM, lineHeight: 1.45, marginTop: 5 }}>{info.format}</div>}
                  </div>
                  <div>
                    <div style={{ fontSize: 10, letterSpacing: ".18em", color: MUTE, marginBottom: 6 }}>GRADE BREAKDOWN</div>
                    {info.grading.map((g, gi) => (
                      <div key={gi} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "5px 0", borderBottom: gi < info.grading.length - 1 ? `1px solid ${LINE}` : "none" }}>
                        <span style={{ fontSize: 12, color: DIM, lineHeight: 1.35 }}>{g.component}</span>
                        <span className="disp num" style={{ fontSize: 12, color: INK, whiteSpace: "nowrap" }}>{g.weight}</span>
                      </div>
                    ))}
                  </div>
                  {info.note && <div style={{ fontSize: 11, color: "#E8912A", lineHeight: 1.5, borderLeft: "3px solid #E8912A", paddingLeft: 11 }}>⚠ {info.note}</div>}
                </div>
              ) : <div style={{ padding: "18px 20px", fontSize: 12, color: MUTE }}>No syllabus detail yet.</div>}
            </div>
          </div>
        );
      })()}

      {/* ══ AGENT TICKER ══ */}
      <div className="sa-ticker" style={{ borderTop: `2px solid ${INK}`, overflow: "hidden", padding: "9px 0", background: BG, position: "sticky", bottom: 0, zIndex: 2 }}>
        <div className="tickerwrap" style={{ display: "flex", whiteSpace: "nowrap", width: "max-content" }}>
          {[0, 1].map(rep => (
            <div key={rep} style={{ display: "flex", gap: 44, paddingRight: 44 }}>
              {[
                "FALL 2026 REGISTERED · 5 CLASSES · 15 CREDIT HOURS",
                "TERM BEGINS AUG 24 — NO GRADES POSTED YET",
                "STARTER DECKS SEEDED · UNIX · WEB · NET · DATA · SOFTENG",
                "TUE/THU: WEB 10:10 · UNIX 12:40  |  MON/WED: SOFTENG 12:35 · NET 5:00",
                "AGENT DOWNLOADS & TRACKS ONLY — NEVER SUBMITS",
              ].map((t, i) => (
                <span key={i} className="tickitem" style={{ fontSize: 10.5, letterSpacing: ".16em", color: t.includes("NEVER") ? REDD : MUTE }}>
                  <span style={{ color: REDD, marginRight: 10 }}>■</span>{t}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
