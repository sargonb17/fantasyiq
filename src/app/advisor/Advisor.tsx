"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Database, Sparkles, Square, Trash2 } from "lucide-react";
import { Markdown } from "@/components/ai/Markdown";
import { Button, ButtonLink, Card, EmptyState, Modal, Notice, PageHeader, cn } from "@/components/ui";
import { buildAdvisorContext } from "@/lib/ai/context";
import { streamAdvisor, useAiStatus } from "@/lib/ai/client";
import { useModel, useToday } from "@/lib/store/hooks";
import { useApp, type ChatMessage } from "@/lib/store/store";

const SUGGESTIONS = [
  "Who should I target in a trade?",
  "Who is my most expendable player?",
  "What is my biggest category weakness, and how do I fix it?",
  "Which teams are the best trade partners for me?",
  "Who should I stream this week?",
  "Which categories should I punt or concede this week?",
];

const HISTORY_LIMIT = 20;

export function Advisor() {
  const status = useAiStatus();
  const model = useModel();
  const today = useToday();
  const params = useSearchParams();
  const chat = useApp((s) => s.chat);
  const setChat = useApp((s) => s.setChat);
  const untouchable = useApp((s) => s.untouchable);
  const [input, setInput] = useState(() => params.get("q") ?? "");
  const [streaming, setStreaming] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [showContext, setShowContext] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [chat.length, streaming]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const hasRoster = (model.myTeam?.playerIds.length ?? 0) > 0;

  async function send(text: string) {
    const q = text.trim();
    if (!q || streaming !== undefined) return;
    setError(undefined);
    const userMsg: ChatMessage = { role: "user", content: q, at: new Date().toISOString() };
    const history = [...chat, userMsg];
    setChat(history);
    setInput("");
    setStreaming("");
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let partial = "";
    try {
      const context = buildAdvisorContext(model, today, untouchable);
      const full = await streamAdvisor(
        {
          mode: "chat",
          messages: history.slice(-HISTORY_LIMIT).map(({ role, content }) => ({ role, content })),
          context,
        },
        (t) => {
          partial = t;
          setStreaming(t);
        },
        ctrl.signal,
      );
      setChat([...history, { role: "assistant", content: full, at: new Date().toISOString() }]);
    } catch (e) {
      if (ctrl.signal.aborted) {
        if (partial) setChat([...history, { role: "assistant", content: `${partial}\n\n_(stopped)_`, at: new Date().toISOString() }]);
      } else {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setStreaming(undefined);
      abortRef.current = null;
    }
  }

  if (!hasRoster) {
    return (
      <>
        <PageHeader title="AI advisor" />
        <EmptyState title="No roster yet" action={<ButtonLink href="/data">Import data</ButtonLink>}>
          The advisor only answers from your league data, so add your roster first.
        </EmptyState>
      </>
    );
  }

  const configured = status?.configured;

  return (
    <>
      <PageHeader
        title="AI advisor"
        description="Answers use only the data in this app: your rosters, stats, settings, matchup and the model's analysis. When something isn't in the data, it says so."
        actions={
          <>
            <Button variant="ghost" onClick={() => setShowContext(true)}>
              <Database size={13} /> Data sent
            </Button>
            {chat.length > 0 && (
              <Button variant="ghost" onClick={() => setChat([])} disabled={streaming !== undefined}>
                <Trash2 size={13} /> Clear chat
              </Button>
            )}
          </>
        }
      />

      {status && !configured && (
        <Notice tone="warn" className="mb-4">
          The AI advisor isn&apos;t configured. Set <code>ANTHROPIC_API_KEY</code> in the server environment and restart. Every other page works without it.
        </Notice>
      )}
      {model.data.settings.settingsSource === "sample" && (
        <Notice tone="sample" className="mb-4">
          You&apos;re in sample mode. The advisor is told the league is fictional and will say so.
        </Notice>
      )}

      <Card bodyClassName="flex min-h-[60vh] flex-col p-0">
        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {chat.length === 0 && streaming === undefined && (
            <div className="mx-auto max-w-xl py-8 text-center">
              <Sparkles size={20} className="mx-auto text-accent" />
              <h2 className="mt-3 text-sm font-semibold">Ask about your team</h2>
              <p className="mt-1 text-xs text-ink-3">Trades, drops, streaming, category strategy. Pick a starter or write your own.</p>
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    disabled={!configured}
                    className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-left text-xs text-ink-2 transition-colors hover:border-line-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {chat.map((m, i) => (
            <Message key={i} m={m} />
          ))}
          {streaming !== undefined && <Message m={{ role: "assistant", content: streaming || "Thinking…", at: "" }} pending={!streaming} />}
          {error && <Notice tone="bad">{error}</Notice>}
          <div ref={endRef} />
        </div>

        <form
          className="border-t border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <div className="flex items-end gap-2 rounded-lg border border-line-strong bg-surface-2 p-2 focus-within:border-accent">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              rows={Math.min(6, Math.max(1, input.split("\n").length))}
              placeholder={configured ? "Ask about trades, waivers, matchups…" : "Advisor not configured"}
              disabled={!configured}
              className="max-h-40 min-h-[28px] flex-1 resize-none bg-transparent px-1 py-1 text-[13px] text-ink outline-none placeholder:text-ink-3"
              aria-label="Message the advisor"
            />
            {streaming !== undefined ? (
              <Button type="button" size="sm" onClick={() => abortRef.current?.abort()} aria-label="Stop">
                <Square size={12} /> Stop
              </Button>
            ) : (
              <Button type="submit" size="sm" variant="primary" disabled={!configured || !input.trim()} aria-label="Send">
                <ArrowUp size={13} />
              </Button>
            )}
          </div>
          <p className="mt-1.5 px-1 text-[11px] text-ink-3">
            {status?.model ? `${status.model} · ` : ""}Advice is an opinion based on your data and model estimates, not a guarantee. Chat history is stored in this browser.
          </p>
        </form>
      </Card>

      <Modal open={showContext} onClose={() => setShowContext(false)} title="Data sent with each question" wide>
        <p className="mb-3 text-xs text-ink-3">
          This JSON is built from your app data when you send a message, and it&apos;s all the advisor sees besides the conversation. No credentials are included.
        </p>
        {showContext && (
          <pre className="max-h-[60vh] overflow-auto rounded-lg border border-line bg-bg p-3 text-[11px] leading-relaxed text-ink-2">
            {JSON.stringify(buildAdvisorContext(model, today, untouchable), null, 2)}
          </pre>
        )}
      </Modal>
    </>
  );
}

function Message({ m, pending }: { m: ChatMessage; pending?: boolean }) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-lg bg-surface-3 px-3 py-2 text-[13px] text-ink">{m.content}</div>
      </div>
    );
  }
  return (
    <div className="flex gap-3">
      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
        <Sparkles size={12} />
      </div>
      <div className={cn("min-w-0 flex-1", pending && "animate-pulse")}>
        <Markdown>{m.content}</Markdown>
      </div>
    </div>
  );
}
