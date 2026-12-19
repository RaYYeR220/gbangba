import "server-only";
import { db } from "./db";
import { sha256Hex } from "@/core/ledger";

export class RateLimited extends Error {
  constructor(public retryAfterMinutes: number) {
    super("too many requests");
  }
}

/** Hourly caps per visitor on the paid model calls. Visitors are a salted hash, never a stored IP. */
export const LIMITS = { akowe: 40, voice: 20, speak: 20, receipt: 20, alert: 30, import: 6, demo: 20 } as const;

/** Daily caps for the whole site, whoever is asking, so a burst can't run up the model bill. Override with DAILY_CAP_<KIND>. */
export const DAILY = { akowe: 600, voice: 200, speak: 120, receipt: 300, alert: 300, import: 60, demo: 1500 } as const;

export class DailyCapReached extends Error {
  constructor() {
    super("daily cap reached");
  }
}

export async function limit(req: Request, kind: keyof typeof LIMITS) {
  // local development (and the eval scripts that run against it) is not metered
  if (process.env.NODE_ENV === "development") return;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  const day = new Date().toISOString().slice(0, 10);
  const bucket = sha256Hex(`${process.env.SESSION_SECRET}:${day}:${ip}`).slice(0, 24);
  // record first, then count including this request, so parallel requests can't all slip under the cap
  const [{ id }] = await db()<{ id: string }[]>`insert into ai_usage (bucket, kind) values (${bucket}, ${kind}) returning id`;
  const [{ mine, all }] = await db()<{ mine: number; all: number }[]>`
    select count(*) filter (where bucket = ${bucket} and at > now() - interval '1 hour')::int as mine,
           count(*)::int as all
    from ai_usage where kind = ${kind} and at > now() - interval '24 hours'`;
  const daily = Number(process.env[`DAILY_CAP_${kind.toUpperCase()}`]) || DAILY[kind];
  if (mine > LIMITS[kind] || all > daily) {
    await db()`delete from ai_usage where id = ${id}`;
    if (all > daily) throw new DailyCapReached();
    throw new RateLimited(60);
  }
}
