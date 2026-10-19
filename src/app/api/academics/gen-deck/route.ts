import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";

// Deck generation — the tutor writes fresh flashcards for a class/subject so the
// deck is never just the hand-seeded cards. Works off the subject alone.
export const runtime = "nodejs";

const MODEL = process.env.SCHOLAR_MODEL || "claude-sonnet-5";

async function genCards(subject: string, count: number, avoid: string[]): Promise<Array<{ q: string; a: string }>> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set — copy .env.example to .env.local and add your key");

  const client = new Anthropic({ apiKey });
  const sys = [
    "You write accurate, concise study flashcards for an undergraduate student.",
    'Output ONLY a JSON array of {"q","a"} objects — no prose, no markdown, no code fences.',
    "Questions are short and specific. Answers are correct and 1-2 sentences. Cover the real fundamentals of the subject.",
  ].join("\n");
  const user = [
    `Generate ${count} NEW flashcards for: ${subject}.`,
    avoid.length ? `Do NOT repeat these existing questions: ${avoid.slice(0, 30).join(" | ")}.` : "",
    `Return ONLY the JSON array of ${count} {"q","a"} objects.`,
  ].filter(Boolean).join("\n");

  const resp = await client.messages.create({
    model: MODEL,
    max_tokens: 2048,
    system: sys,
    messages: [{ role: "user", content: user }],
  });

  const out = resp.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  if (!out) throw new Error("deck-gen answered empty");

  const m = out.match(/\[[\s\S]*\]/);
  const arr = JSON.parse(m ? m[0] : out);
  return (Array.isArray(arr) ? arr : [])
    .filter((c) => c && typeof c.q === "string" && typeof c.a === "string")
    .map((c) => ({ q: String(c.q).trim(), a: String(c.a).trim() }));
}

export async function POST(req: Request) {
  let body: { subject?: string; count?: number; avoid?: string[] } = {};
  try { body = await req.json(); } catch { /* tolerate */ }
  const subject = (body.subject || "").trim();
  if (!subject) return NextResponse.json({ error: "no subject" }, { status: 400 });
  const count = Math.max(3, Math.min(20, Number(body.count) || 8));
  try {
    const cards = await genCards(subject, count, Array.isArray(body.avoid) ? body.avoid : []);
    if (!cards.length) throw new Error("model returned no valid cards");
    return NextResponse.json({ cards });
  } catch (e) {
    return NextResponse.json({ error: `deck-gen failed: ${(e as Error).message}` }, { status: 502 });
  }
}
