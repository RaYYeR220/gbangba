import { NextResponse } from "next/server";
import { actorForToken, currentActor, rememberToken } from "@/server/auth";

/**
 * A guarantor's link. Opened in a browser that already holds the member's own link for this circle,
 * it is refused: a guarantee has to come from someone else's phone.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; token: string }> }) {
  const { id, token } = await params;
  const actor = await actorForToken(id, token);
  if (!actor || actor.role !== "guarantor") return NextResponse.redirect(new URL(`/c/${id}?link=invalid`, req.url));
  const here = await currentActor(id);
  if (here && here.role !== "guarantor" && `g:${here.subject}` === actor.subject) {
    return NextResponse.redirect(new URL(`/c/${id}?link=own-guarantor`, req.url));
  }
  await rememberToken(id, token);
  return NextResponse.redirect(new URL(`/c/${id}`, req.url));
}
