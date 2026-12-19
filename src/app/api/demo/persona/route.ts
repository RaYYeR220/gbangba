import { handle, HttpError } from "@/server/http";
import { demoToken, rememberToken } from "@/server/auth";
import { PEOPLE } from "@/server/demo/people";
import { isDemoCircle } from "@/server/demo/seed";
import { guarantorActor } from "@/core/state";

/** Act as one of a demo group's members (or a guarantor) without signing in. Demo groups only. */
export const POST = handle(async (req: Request) => {
  const { circleId, memberId, asGuarantor } = await req.json();
  if (typeof circleId !== "string" || !(await isDemoCircle(circleId))) throw new HttpError(400, "Not a demo group.");
  if (!PEOPLE.some((p) => p.id === memberId)) throw new HttpError(400, "Pick someone from the demo group.");
  const subject = asGuarantor ? guarantorActor(memberId) : memberId;
  await rememberToken(circleId, demoToken(circleId, subject));
  return { ok: true, subject };
});
