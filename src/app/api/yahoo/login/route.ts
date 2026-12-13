import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { authorizeUrl, STATE_COOKIE, yahooConfigured } from "@/lib/integrations/yahoo/client";

export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  // This is a browser navigation, so send the user back to the setup panel instead of a JSON error.
  if (!yahooConfigured()) return Response.redirect(`${origin}/data?yahoo=not-configured#yahoo`, 302);
  const state = randomBytes(16).toString("hex");
  (await cookies()).set(STATE_COOKIE, state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
  return Response.redirect(authorizeUrl(origin, state), 302);
}
