import { handle, HttpError } from "@/server/http";
import { demoToken, rememberToken } from "@/server/auth";
import { DEMO_ID, PEOPLE } from "@/server/demo/people";
import { guarantorActor } from "@/core/state";

/** Act as one of the demo group's members (or a guarantor) without signing in. Demo group only. */
export const POST = handle(async (req: Request) => {
  const { memberId, asGuarantor } = await req.json();
  if (!PEOPLE.some((p) => p.id === memberId)) throw new HttpError(400, "Pick someone from the demo group.");
  const subject = asGuarantor ? guarantorActor(memberId) : memberId;
  await rememberToken(DEMO_ID, demoToken(DEMO_ID, subject));
  return { ok: true, subject };
});
