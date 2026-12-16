import "server-only";
import { cookies } from "next/headers";
import { seal, sessionConfigured, unseal } from "@/lib/integrations/session";

const AUTH_URL = "https://api.login.yahoo.com/oauth2/request_auth";
const TOKEN_URL = "https://api.login.yahoo.com/oauth2/get_token";
export const API_BASE = "https://fantasysports.yahooapis.com/fantasy/v2";
export const TOKEN_COOKIE = "fiq_yahoo";
export const STATE_COOKIE = "fiq_yahoo_state";

export interface YahooTokens {
  access_token: string;
  refresh_token: string;
  expires_at: number; // epoch ms
}

export function yahooConfigured() {
  return Boolean(process.env.YAHOO_CLIENT_ID && process.env.YAHOO_CLIENT_SECRET && sessionConfigured());
}

/**
 * The origin the browser actually used. Behind a tunnel or proxy (ngrok, Vercel)
 * `req.url` can report the internal host (e.g. localhost:3000), so prefer the
 * forwarded headers.
 */
export function publicOrigin(req: Request): string {
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host")?.split(",")[0].trim() || req.headers.get("host") || url.host;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() || url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

/** Same-origin redirect with a relative Location, so the browser stays on the host it used. */
export function redirectBack(path: string) {
  return new Response(null, { status: 302, headers: { Location: path } });
}

export function redirectUri(origin: string) {
  return process.env.YAHOO_REDIRECT_URI || `${origin}/api/yahoo/callback`;
}

export function authorizeUrl(origin: string, state: string) {
  const u = new URL(AUTH_URL);
  u.searchParams.set("client_id", process.env.YAHOO_CLIENT_ID!);
  u.searchParams.set("redirect_uri", redirectUri(origin));
  u.searchParams.set("response_type", "code");
  u.searchParams.set("state", state);
  u.searchParams.set("language", "en-us");
  return u.toString();
}

async function tokenRequest(params: Record<string, string>): Promise<YahooTokens> {
  const basic = Buffer.from(`${process.env.YAHOO_CLIENT_ID}:${process.env.YAHOO_CLIENT_SECRET}`).toString("base64");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
    cache: "no-store",
  });
  if (!res.ok) throw new YahooError(`Yahoo token request failed (${res.status})`, res.status);
  const j = (await res.json()) as { access_token: string; refresh_token: string; expires_in: number };
  return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in - 60) * 1000 };
}

export function exchangeCode(code: string, origin: string) {
  return tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri(origin) });
}

export class YahooError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

const cookieOpts = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };

export async function saveTokens(t: YahooTokens) {
  (await cookies()).set(TOKEN_COOKIE, seal(t), { ...cookieOpts, maxAge: 60 * 60 * 24 * 60 });
}

export async function readTokens(): Promise<YahooTokens | undefined> {
  return unseal<YahooTokens>((await cookies()).get(TOKEN_COOKIE)?.value);
}

export async function clearTokens() {
  (await cookies()).delete(TOKEN_COOKIE);
}

/** GET a Yahoo Fantasy API resource as JSON, refreshing the access token if needed. */
export async function yahooGet(path: string): Promise<Record<string, unknown>> {
  let tokens = await readTokens();
  if (!tokens) throw new YahooError("Not connected to Yahoo.", 401);
  if (Date.now() >= tokens.expires_at) {
    tokens = await tokenRequest({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, redirect_uri: process.env.YAHOO_REDIRECT_URI || "oob" });
    await saveTokens(tokens);
  }
  const url = `${API_BASE}/${path}${path.includes("?") ? "&" : "?"}format=json`;
  const doFetch = (tok: string) => fetch(url, { headers: { Authorization: `Bearer ${tok}` }, cache: "no-store" });
  let res = await doFetch(tokens.access_token);
  if (res.status === 401) {
    tokens = await tokenRequest({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, redirect_uri: process.env.YAHOO_REDIRECT_URI || "oob" });
    await saveTokens(tokens);
    res = await doFetch(tokens.access_token);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new YahooError(`Yahoo API ${res.status}: ${text.slice(0, 200)}`, res.status);
  }
  return (await res.json()) as Record<string, unknown>;
}
