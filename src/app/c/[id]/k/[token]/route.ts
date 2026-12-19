import { NextResponse } from "next/server";
import { actorForToken, rememberToken } from "@/server/auth";

/** A personal link: remember the token in this browser, then show the circle. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; token: string }> }) {
  const { id, token } = await params;
  const actor = await actorForToken(id, token);
  if (actor) await rememberToken(id, token);
  return NextResponse.redirect(new URL(`/c/${id}${actor ? "" : "?link=invalid"}`, req.url));
}
