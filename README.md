# Scholar Arena

A gamified academic command center with an AI study tutor. Pick a class, drill
its material four different ways, generate fresh flashcards on demand, and track
your schedule, assignments, and study time — all in one dark, arcade-styled
dashboard.

Built with **Next.js (App Router)**, **React**, **TypeScript**, and the
**Anthropic API**. The UI is a single self-contained component; the AI runs
server-side so your API key never reaches the browser.

![term](https://img.shields.io/badge/term-Fall%202026%20(demo%20data)-E5484D) ![next](https://img.shields.io/badge/Next.js-16-black) ![react](https://img.shields.io/badge/React-19-61dafb)

---

## What it does

Each class is a **"loadout"** you equip. Selecting one loads its deck, its match
set, its written prompt, its mock exam, and its own mastery score.

**Four study modes, per class:**

- **Flash** — flip-card active recall. Cards you miss resurface more often until
  you clear them.
- **Match** — tile-matching between terms and definitions.
- **Write** — a short free-response prompt graded on whether you hit the key
  concepts.
- **Exam** — a multiple-choice mock quiz with scoring.

**AI, server-side:**

- **Generate Cards** — the tutor writes brand-new flashcards for the selected
  subject on demand, so a deck is never just the few hand-seeded cards.
  (`POST /api/academics/gen-deck`)
- **SCHOLAR tutor chat** — an academic coach grounded in your real course data:
  it knows the class's grade weights, due dates, and the week's work shifts, so
  it tells you exactly what to study next. It helps you learn — it never does
  graded work for you. (`POST /api/academics/scholar`)

**Tracking:**

- A month **calendar** overlaying classes, assignment due dates, work shifts,
  and paydays, with a jump-to-next-payday control.
- A **work recorder** — clock in on a class, study, and the session is logged
  toward your streak and per-class mastery.
- **Semester progress**, weeks-left, and total credit hours at a glance.

Mastery, streaks, generated decks, and the tutor source are persisted in
`localStorage`, so your progress survives a refresh.

---

## How it works

```
src/
  app/
    page.tsx                         # mounts the arena at /
    layout.tsx, globals.css          # shell + reset
    api/academics/
      gen-deck/route.ts              # AI flashcard generation (Anthropic)
      scholar/route.ts               # AI tutor chat (Anthropic), grounded in course data
  components/academics/
    AcademicsArena.tsx               # the entire UI — study modes, calendar, chat, recorder
  lib/
    academics.ts                     # the course dataset (classes, schedules, grading)
```

- **The UI** is one client component. It holds hand-seeded starter decks for
  each subject and reads the class list, schedules, and grading rules from
  `src/lib/academics.ts`.
- **The AI** lives entirely in two API routes. The browser sends a subject (for
  deck generation) or a message + short history (for the tutor); the route calls
  the Anthropic API server-side and returns JSON. **Your key stays on the
  server.**
- **Grounding** — before the tutor answers, `buildCourseContext()` assembles the
  focused class's real facts (meeting time, grade weights, late policy, the next
  few due dates, upcoming work shifts, next payday) and passes them as system
  context, so answers are specific to your schedule instead of generic.

---

## Running it

Requirements: Node 18+ and an [Anthropic API key](https://console.anthropic.com/).

```bash
# 1. install
npm install

# 2. add your key
cp .env.example .env.local
#   then edit .env.local and set ANTHROPIC_API_KEY=sk-ant-...

# 3. run
npm run dev
```

Open <http://localhost:3000>.

The study modes, calendar, and recorder work with **no key** — only the
**Generate Cards** button and the **tutor chat** need `ANTHROPIC_API_KEY`. If
it's missing, those two features return a clear error and the rest keeps working.

### Configuration

| Env var              | Required | Default            | Purpose                              |
| -------------------- | -------- | ------------------ | ------------------------------------ |
| `ANTHROPIC_API_KEY`  | for AI   | —                  | Powers the tutor and deck generator. |
| `SCHOLAR_MODEL`      | no       | `claude-sonnet-5`  | Override the model used by both.      |

---

## Using your own classes

All course content lives in **`src/lib/academics.ts`** — this repo ships with a
**fictional demo term** (generic classes, instructors, and a sample schedule) so
it runs out of the box. To make it yours, edit:

- `CLASSES` — your course list (code, title, meeting time, room, credits).
- `COURSE_INFO` / `COURSE_DETAIL` — per-course grading weights, objectives,
  schedule, and policies. The tutor reads these to ground its answers.
- `LIFE_EVENTS` — your work shifts and paydays for the calendar.
- `WEEK` — the weekly timetable view.

The study decks for each subject (flashcards, match pairs, write prompts, exams)
are seeded inside `AcademicsArena.tsx` in the `STUDY` object, keyed by class id.

---

## Privacy & secrets

- No secrets are committed. `ANTHROPIC_API_KEY` is read from `.env.local`, which
  is gitignored.
- All API calls to Anthropic happen server-side — the key is never sent to the
  browser.
- The shipped dataset is entirely fictional sample data — no real people,
  schedules, or contact information.

---

## License

MIT — see [LICENSE](LICENSE).
