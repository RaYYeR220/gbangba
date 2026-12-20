import { NextResponse } from "next/server";
import { db } from "@/server/db";

/**
 * Daily housekeeping (Vercel cron): a tiny query keeps the database active, and
 * old private demo copies and usage counters are cleared so the tables stay small.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "not allowed" }, { status: 401 });
  }
  const sql = db();
  const [{ ok }] = await sql<{ ok: number }[]>`select 1 as ok`;
  const forks = await sql`delete from circles where demo and id like 'demo-%' and created_at < now() - interval '2 days' returning id`;
  const usage = await sql`delete from ai_usage where at < now() - interval '3 days' returning id`;
  return NextResponse.json({ ok: ok === 1, removedDemoCopies: forks.length, removedUsageRows: usage.length, at: new Date().toISOString() });
}
