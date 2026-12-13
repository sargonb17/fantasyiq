import { connection } from "next/server";
import { readTokens, yahooConfigured } from "@/lib/integrations/yahoo/client";

export async function GET() {
  await connection();
  const configured = yahooConfigured();
  const connected = configured ? Boolean(await readTokens()) : false;
  return Response.json({ configured, connected });
}
