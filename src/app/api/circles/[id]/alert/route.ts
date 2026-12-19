import { handle, HttpError, unauthorized } from "@/server/http";
import { currentActor } from "@/server/auth";
import { loadState } from "@/server/repo";
import { readAlert } from "@/server/ai/extract";
import { limit } from "@/server/ratelimit";
import { describe as view, recipientOf } from "@/core/state";
import { nameOverlap } from "@/core/receipt";

export const maxDuration = 30;

/** The collector pastes a bank alert; we read it and suggest whose payment it is. Confirming stays a separate tap. */
export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const actor = await currentActor(id);
  if (!actor || actor.role === "guarantor") throw unauthorized();
  const { text, round } = await req.json();
  if (typeof text !== "string" || text.trim().length < 10) throw new HttpError(400, "Paste the full alert text.");
  await limit(req, "alert");
  const { state } = await loadState(id);
  const v = view(state, new Date().toISOString());
  const r = Number(round) || v.currentRound || 1;
  if (recipientOf(state, r) !== actor.subject) throw new HttpError(403, "Only this round's collector reads alerts for it.");
  const reading = await readAlert(text);
  const open = v.rounds[r - 1].payments.filter((p) => p.status !== "confirmed");
  const matches = open
    .map((p) => {
      const m = state.members.find((x) => x.id === p.payerId)!;
      const nameScore = reading.senderName ? Math.max(nameOverlap(reading.senderName, m.account.accountName), nameOverlap(reading.senderName, m.name)) : 0;
      const amountOk = reading.amount !== undefined && Math.abs(reading.amount - p.amount) < 0.01;
      return { payerId: p.payerId, name: m.name, status: p.status, nameScore, amountOk };
    })
    .filter((x) => x.nameScore >= 0.5)
    .sort((a, b) => b.nameScore - a.nameScore);
  return { round: r, reading, matches };
});
