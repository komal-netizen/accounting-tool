import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";

/**
 * Optional Claude-backed categorization for bank transactions the rule
 * engine couldn't classify. Returns 204 when ANTHROPIC_API_KEY is not set —
 * the app is fully functional without it.
 *
 * Suggestions from this route are never auto-posted; the user always
 * confirms them on the Review page.
 */

export const runtime = "nodejs";

interface Item {
  id: string;
  narration: string;
  direction: "credit" | "debit";
  amount: number;
}

interface Body {
  items: Item[];
  ledgers: { id: string; name: string }[];
}

const SYSTEM = `You classify Indian bank statement transactions into accounting ledgers.

You receive transactions (narration, direction, amount) and the list of available ledgers.
"credit" means money came INTO the user's bank account; "debit" means money went OUT.

Rules:
- Pick the single most appropriate ledgerId for each transaction.
- Credits are usually income (fees, salary, interest, refunds); debits are usually expenses, transfers or investments.
- If you genuinely cannot tell, omit that transaction from your answer instead of guessing.
- Respond with ONLY valid JSON, no markdown fences, in exactly this shape:
{"suggestions":[{"id":"<transaction id>","ledgerId":"<ledger id>"}]}`;

export async function POST(request: NextRequest) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || apiKey.trim() === "") {
    return new NextResponse(null, { status: 204 });
  }

  let body: Body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!Array.isArray(body.items) || !Array.isArray(body.ledgers)) {
    return NextResponse.json(
      { error: "items (array) and ledgers (array) are required" },
      { status: 400 }
    );
  }

  const items = body.items.slice(0, 100).map((i) => ({
    id: String(i.id),
    narration: String(i.narration).slice(0, 200),
    direction: i.direction === "credit" ? "credit" : "debit",
    amount: Number(i.amount) || 0,
  }));
  const ledgers = body.ledgers
    .slice(0, 200)
    .map((l) => ({ id: String(l.id), name: String(l.name).slice(0, 80) }));
  const validLedgerIds = new Set(ledgers.map((l) => l.id));
  const validItemIds = new Set(items.map((i) => i.id));

  const client = new Anthropic({ apiKey });

  try {
    const response = await client.messages.create({
      model: "claude-opus-4-8",
      max_tokens: 4096,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: JSON.stringify({ ledgers, transactions: items }),
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      return NextResponse.json({ suggestions: [] });
    }

    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return NextResponse.json({ suggestions: [] });

    const parsed = JSON.parse(jsonMatch[0]) as {
      suggestions?: { id?: unknown; ledgerId?: unknown }[];
    };
    const suggestions = (parsed.suggestions ?? [])
      .map((s) => ({ id: String(s.id ?? ""), ledgerId: String(s.ledgerId ?? "") }))
      .filter((s) => validItemIds.has(s.id) && validLedgerIds.has(s.ledgerId));

    return NextResponse.json({ suggestions });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "AI is rate-limited, try again shortly" }, { status: 429 });
    }
    if (err instanceof Anthropic.AuthenticationError) {
      return NextResponse.json({ error: "Invalid ANTHROPIC_API_KEY on server" }, { status: 500 });
    }
    if (err instanceof Anthropic.APIError) {
      return NextResponse.json({ error: `AI request failed (${err.status})` }, { status: 502 });
    }
    return NextResponse.json({ error: "AI request failed" }, { status: 502 });
  }
}
