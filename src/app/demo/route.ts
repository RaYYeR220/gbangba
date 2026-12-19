import { NextResponse } from "next/server";
import { forkDemo } from "@/server/demo/seed";
import { demoToken, rememberToken } from "@/server/auth";
import { DailyCapReached, limit, RateLimited } from "@/server/ratelimit";

export const maxDuration = 60;

/** Your own copy of the demo group, opened as the member who still has to pay this round. */
export async function GET(req: Request) {
  try {
    await limit(req, "demo");
  } catch (e) {
    // too many copies made: show the shared, read-only group instead of an error
    if (e instanceof RateLimited || e instanceof DailyCapReached) return NextResponse.redirect(new URL("/c/oja-oba-demo", req.url));
    throw e;
  }
  const { id, cast } = await forkDemo();
  await rememberToken(id, demoToken(id, cast.payerId));
  return NextResponse.redirect(new URL(`/c/${id}`, req.url));
}
