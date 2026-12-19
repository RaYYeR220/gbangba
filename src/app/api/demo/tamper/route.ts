import { handle, HttpError } from "@/server/http";
import { loadEvents, rewriteHistory } from "@/server/repo";
import { isPrivateDemo } from "@/server/demo/seed";
import type { EventMap, LedgerEvent } from "@/core/types";

/**
 * Demo only: do what a dishonest operator with database access could do —
 * change an old payment from ₦20,000 to ₦2,000 and re-seal every later entry
 * so the chain is internally consistent again. Every phone that saw the old
 * record notices anyway.
 */
export const POST = handle(async (req: Request) => {
  const { circleId } = await req.json();
  if (typeof circleId !== "string" || !(await isPrivateDemo(circleId))) throw new HttpError(403, "The shared demo group is read-only. Open your own copy at /demo.");
  const events = await loadEvents(circleId);
  const target = events.find((e) => e.type === "payment.claimed" && (e.data as EventMap["payment.claimed"]).round === 2);
  if (!target) throw new HttpError(409, "Nothing to rewrite yet.");
  await rewriteHistory(circleId, target.seq, (e: LedgerEvent) => ({ ...e, data: { ...(e.data as EventMap["payment.claimed"]), amount: 2_000 } }));
  return { ok: true, seq: target.seq };
});
