import { handle, HttpError } from "@/server/http";
import { restoreHistory } from "@/server/repo";
import { isDemoCircle } from "@/server/demo/seed";

export const POST = handle(async (req: Request) => {
  const { circleId } = await req.json();
  if (typeof circleId !== "string" || !(await isDemoCircle(circleId))) throw new HttpError(400, "Not a demo group.");
  await restoreHistory(circleId);
  return { ok: true };
});
