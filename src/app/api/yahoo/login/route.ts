import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { authorizeUrl, STATE_COOKIE, yahooConfigured } from "@/lib/integrations/yahoo/client";

export async function GET(req: Request) {
  if (!yahooConfigured()) return Response.json({ error: "Yahoo integration is not configured on the server." }, { status: 503 });
  const origin = new URL(req.url).origin;
  const state = randomBytes(16).toString("hex");
  (await cookies()).set(STATE_COOKIE, state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
  return Response.redirect(authorizeUrl(origin, state), 302);
}
