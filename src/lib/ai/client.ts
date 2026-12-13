"use client";

import { useEffect, useState } from "react";

export interface AiStatus {
  configured: boolean;
  model: string;
}

let cached: Promise<AiStatus> | undefined;
export function fetchAiStatus(): Promise<AiStatus> {
  cached ??= fetch("/api/ai/status")
    .then((r) => r.json())
    .catch(() => ({ configured: false, model: "" }));
  return cached;
}

export function useAiStatus() {
  const [status, setStatus] = useState<AiStatus | undefined>();
  useEffect(() => {
    fetchAiStatus().then(setStatus);
  }, []);
  return status;
}

/** POST to the advisor and stream text chunks to `onText`. Returns the full text. */
export async function streamAdvisor(
  body: { mode: "chat" | "briefing"; messages?: { role: "user" | "assistant"; content: string }[]; context: unknown },
  onText: (full: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const res = await fetch("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({ error: `Request failed (${res.status})` }));
    throw new Error(err.error ?? `Request failed (${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    full += decoder.decode(value, { stream: true });
    onText(full);
  }
  return full;
}
