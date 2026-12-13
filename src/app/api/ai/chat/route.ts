import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { ADVISOR_MODEL, aiConfigured, anthropic, MAX_CONTEXT_CHARS, systemBlocks } from "@/lib/ai/server";

const Body = z.object({
  mode: z.enum(["chat", "briefing"]).default("chat"),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(20_000) }))
    .max(40)
    .default([]),
  context: z.unknown(),
});

const BRIEFING_PROMPT = `Write today's daily briefing for my team. Structure:
**Headline** — one sentence on the single most important thing today.
Then 4–6 bullets covering, only where the data supports it: this week's matchup outlook (categories to target / likely concede), injuries on my roster or my opponent's, a hot or cold player on my team (cite recent vs season numbers), the best waiver/streaming option, and one trade angle worth exploring.
Finish with a short line listing any important data that is missing. Keep it under 220 words.`;

export async function POST(req: Request) {
  if (!aiConfigured()) {
    return Response.json(
      { error: "AI advisor is not configured. Set ANTHROPIC_API_KEY in the server environment (see README)." },
      { status: 503 },
    );
  }
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  const contextJson = JSON.stringify(body.context ?? {});
  if (contextJson.length > MAX_CONTEXT_CHARS) {
    return Response.json({ error: "League data is too large to send to the advisor." }, { status: 413 });
  }

  const messages: Anthropic.Beta.BetaMessageParam[] =
    body.mode === "briefing" ? [{ role: "user", content: BRIEFING_PROMPT }] : body.messages;
  if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
    return Response.json({ error: "The last message must be from the user." }, { status: 400 });
  }

  const stream = anthropic().beta.messages.stream({
    model: ADVISOR_MODEL,
    max_tokens: body.mode === "briefing" ? 4000 : 12000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: body.mode === "briefing" ? "low" : "medium" },
    system: systemBlocks(contextJson),
    messages,
  });

  const encoder = new TextEncoder();
  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") {
          controller.enqueue(encoder.encode("\n\n_The model declined to answer this request._"));
        } else if (final.stop_reason === "max_tokens") {
          controller.enqueue(encoder.encode("\n\n_(Response truncated.)_"));
        }
      } catch (err) {
        let msg = "The advisor request failed.";
        if (err instanceof Anthropic.AuthenticationError) msg = "The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.";
        else if (err instanceof Anthropic.RateLimitError) msg = "Rate limited by the Anthropic API. Try again shortly.";
        else if (err instanceof Anthropic.APIError) msg = `Anthropic API error ${err.status ?? ""}: ${err.message}`;
        controller.enqueue(encoder.encode(`\n\n_${msg}_`));
      } finally {
        controller.close();
      }
    },
    cancel() {
      stream.abort();
    },
  });

  return new Response(readable, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
