import { connection } from "next/server";
import { statsConfigured } from "@/lib/integrations/stats/server";

export async function GET() {
  await connection();
  return Response.json({ provider: "balldontlie", configured: statsConfigured(), attribution: "Data provided by balldontlie.io" });
}
