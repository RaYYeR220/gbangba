import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { LedgerRuleError } from "@/core/state";
import { AIUnavailable } from "./venice";
import { DailyCapReached, RateLimited } from "./ratelimit";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const forbidden = (msg = "You can't do that in this circle.") => new HttpError(403, msg);
export const unauthorized = (msg = "Open your personal link to act in this circle.") => new HttpError(401, msg);
export const notFound = (msg = "Not found.") => new HttpError(404, msg);

/** Wrap a handler: every failure becomes a plain-language JSON error, never a stack trace. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<unknown>) {
  return async (...args: A) => {
    try {
      const out = await fn(...args);
      return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      if (e instanceof LedgerRuleError) return NextResponse.json({ error: e.message, rule: true }, { status: 409 });
      if (e instanceof ZodError) return NextResponse.json({ error: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }, { status: 400 });
      if (e instanceof DailyCapReached) return NextResponse.json({ error: "Akọ̀wé has answered all it can for today. The board still works; try Akọ̀wé again tomorrow." }, { status: 429 });
      if (e instanceof RateLimited) return NextResponse.json({ error: "Akọ̀wé needs a short break. Try again in a while." }, { status: 429 });
      if (e instanceof AIUnavailable) return NextResponse.json({ error: "Akọ̀wé could not answer just now. Nothing was changed.", detail: e.message }, { status: 503 });
      console.error(e);
      return NextResponse.json({ error: "Something went wrong. Nothing was changed." }, { status: 500 });
    }
  };
}
