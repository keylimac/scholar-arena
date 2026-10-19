import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { CLASSES, COURSE_INFO, COURSE_DETAIL, LIFE_EVENTS } from "@/lib/academics";

// The tutor ("SCHOLAR"). Grounded in the arena's course data (buildCourseContext)
// — grading weights, due dates, work shifts — so it reasons from the real
// schedule, not guesses. Backed by the Anthropic API.
export const runtime = "nodejs";

const MODEL = process.env.SCHOLAR_MODEL || "claude-sonnet-5";

// Assemble the facts the tutor should reason from, for the class in focus.
function buildCourseContext(klass?: string): string {
  const today = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const lines: string[] = [`Today is ${today.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}.`];

  const cls = klass ? CLASSES.find((c) => c.name === klass || c.id === klass) : undefined;
  if (cls) {
    const info = COURSE_INFO[cls.name];
    const detail = COURSE_DETAIL[cls.id];
    lines.push(`Focus class: ${cls.name} — ${cls.title} (${cls.prof}${cls.crn ? `, CRN ${cls.crn}` : ""}).`);
    if (info?.meeting) lines.push(`Meets: ${info.meeting}${info.room ? ` · ${info.room}` : ""}.`);
    const grading = detail?.grading || info?.grading;
    if (grading?.length) lines.push(`Grade weights: ${grading.map((g) => `${g.component} ${g.weight}`).join(" · ")}.`);
    if (detail?.latePolicy || info?.note) lines.push(`Policy: ${detail?.latePolicy || info?.note}`);
    const up = (detail?.schedule || [])
      .flatMap((w) => w.items)
      .map((it) => ({ ...it, d: new Date(it.due + "T23:59:59") }))
      .filter((it) => it.d >= today)
      .sort((a, b) => +a.d - +b.d)
      .slice(0, 6);
    if (up.length) lines.push(`Upcoming in this class: ${up.map((it) => `${it.name} (${it.kind}, due ${it.due})`).join("; ")}.`);
    else lines.push("No graded items are posted for this class yet.");
  }

  // Work shifts in the next 7 days — so the tutor can plan study around them.
  const wk = LIFE_EVENTS
    .filter((e) => e.kind === "work")
    .map((e) => ({ ...e, d: new Date(e.date + "T00:00:00") }))
    .filter((e) => e.d >= today && +e.d - +today < 7 * 864e5)
    .sort((a, b) => +a.d - +b.d);
  if (wk.length) lines.push(`Work shifts this week: ${wk.map((e) => `${e.d.toLocaleDateString("en-US", { weekday: "short" })} ${e.time || ""}`.trim()).join("; ")}.`);

  const nextPay = LIFE_EVENTS
    .filter((e) => e.kind === "payday")
    .map((e) => new Date(e.date + "T00:00:00"))
    .filter((d) => d >= today)
    .sort((a, b) => +a - +b)[0];
  if (nextPay) lines.push(`Next payday: ${iso(nextPay)}.`);

  return lines.join("\n");
}

function scholarPersona(klass?: string): string {
  return [
    "You are SCHOLAR, the student's academic coach.",
    "Direct, motivating, no fluff. A coach that acts, not a chatbot.",
    klass ? `The student is currently working the class: ${klass}.` : "",
    "Answer concretely and briefly (2-4 sentences unless it needs work shown). If they should study, say exactly what to grind next.",
    "You are given the student's real course facts + schedule below — USE them (dates, grade weights, work shifts). Don't invent anything not in that context.",
    "You help the student learn — you never do graded work for them or write answers to submit.",
  ].filter(Boolean).join("\n");
}

async function ask(message: string, history: unknown, klass: string | undefined, context: string): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set — copy .env.example to .env.local and add your key");

  const client = new Anthropic({ apiKey });
  const msgs = Array.isArray(history)
    ? (history.slice(-10) as Array<{ role?: string; content?: string }>)
        .filter((h) => h && (h.role === "user" || h.role === "assistant") && typeof h.content === "string")
        .map((h) => ({ role: h.role as "user" | "assistant", content: h.content as string }))
    : [];
  msgs.push({ role: "user", content: message });

  const resp = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: `${scholarPersona(klass)}\n\nREAL CONTEXT (ground your answer in this):\n${context}`,
    messages: msgs,
  });

  return resp.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

export async function POST(req: Request) {
  let body: { message?: string; history?: unknown; class?: string; target?: string } = {};
  try { body = await req.json(); } catch { /* tolerate */ }
  if (!body.message || typeof body.message !== "string") {
    return NextResponse.json({ error: "no message" }, { status: 400 });
  }
  const context = buildCourseContext(body.class);
  try {
    const reply = await ask(body.message, body.history, body.class, context);
    if (!reply) throw new Error("tutor answered empty");
    return NextResponse.json({ reply, via: "api" });
  } catch (e) {
    return NextResponse.json(
      { error: `SCHOLAR failed: ${(e as Error).message}` },
      { status: 502 },
    );
  }
}
