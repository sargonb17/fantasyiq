import "server-only";
import { BDL_BASE } from "./balldontlie";

export function statsConfigured() {
  return Boolean(process.env.BALLDONTLIE_API_KEY);
}

export class StatsError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET from balldontlie with one retry on 429. */
export async function bdlGet<T>(path: string, params: [string, string | number][] = []): Promise<T> {
  const url = new URL(`${BDL_BASE}/${path}`);
  for (const [k, v] of params) url.searchParams.append(k, String(v));
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, { headers: { Authorization: process.env.BALLDONTLIE_API_KEY! }, cache: "no-store" });
    if (res.status === 429 && attempt === 0) {
      const wait = Number(res.headers.get("retry-after") ?? 12);
      await sleep(Math.min(30, Math.max(1, wait)) * 1000);
      continue;
    }
    if (res.status === 401)
      throw new StatsError("balldontlie rejected the request (401). The API key may be invalid or your plan may not include this endpoint.", 401);
    if (!res.ok) throw new StatsError(`balldontlie error ${res.status}`, res.status);
    return (await res.json()) as T;
  }
  throw new StatsError("balldontlie rate limit reached. Try again in a minute.", 429);
}

/** Fetch every page of a cursor-paginated endpoint (bounded). */
export async function bdlAll<T>(path: string, params: [string, string | number][], maxPages = 40): Promise<T[]> {
  const out: T[] = [];
  let cursor: number | undefined;
  for (let i = 0; i < maxPages; i++) {
    const page = await bdlGet<{ data: T[]; meta?: { next_cursor?: number } }>(path, [
      ...params,
      ["per_page", 100],
      ...(cursor !== undefined ? ([["cursor", cursor]] as [string, number][]) : []),
    ]);
    out.push(...page.data);
    cursor = page.meta?.next_cursor;
    if (cursor === undefined || page.data.length === 0) break;
  }
  return out;
}
