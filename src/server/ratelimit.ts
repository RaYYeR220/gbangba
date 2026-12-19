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

export async function limit(req: Request, kind: keyof typeof LIMITS) {
  // local development (and the eval scripts that run against it) is not metered
  if (process.env.NODE_ENV === "development") return;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  const day = new Date().toISOString().slice(0, 10);
  const bucket = sha256Hex(`${process.env.SESSION_SECRET}:${day}:${ip}`).slice(0, 24);
  const [{ n }] = await db()<{ n: number }[]>`
    select count(*)::int as n from ai_usage where bucket = ${bucket} and kind = ${kind} and at > now() - interval '1 hour'`;
  if (n >= LIMITS[kind]) throw new RateLimited(60);
  await db()`insert into ai_usage (bucket, kind) values (${bucket}, ${kind})`;
}
