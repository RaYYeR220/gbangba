import { NextResponse } from "next/server";
import { ensureDemo } from "@/server/demo/seed";
import { demoToken, rememberToken } from "@/server/auth";
import { DEMO_ID } from "@/server/demo/people";

export const maxDuration = 60;

/** Open the demo group as the member who still has to pay this round. */
export async function GET(req: Request) {
  const cast = await ensureDemo();
  await rememberToken(DEMO_ID, demoToken(DEMO_ID, cast.payerId));
  return NextResponse.redirect(new URL(`/c/${DEMO_ID}`, req.url));
}
