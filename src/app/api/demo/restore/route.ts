import { handle, HttpError } from "@/server/http";
import { restoreHistory } from "@/server/repo";
import { isPrivateDemo } from "@/server/demo/seed";

export const POST = handle(async (req: Request) => {
  const { circleId } = await req.json();
  if (typeof circleId !== "string" || !(await isPrivateDemo(circleId))) throw new HttpError(403, "The shared demo group is read-only. Open your own copy at /demo.");
  await restoreHistory(circleId);
  return { ok: true };
});
