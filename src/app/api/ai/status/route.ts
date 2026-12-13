import { connection } from "next/server";
import { ADVISOR_MODEL, aiConfigured } from "@/lib/ai/server";

export async function GET() {
  await connection();
  return Response.json({ configured: aiConfigured(), model: ADVISOR_MODEL });
}
