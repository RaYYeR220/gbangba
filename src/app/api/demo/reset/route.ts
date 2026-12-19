import { handle, HttpError } from "@/server/http";
import { isDemoCircle, seedDemo } from "@/server/demo/seed";

export const maxDuration = 60;

export const POST = handle(async (req: Request) => {
  const { circleId } = await req.json();
  if (typeof circleId !== "string" || !(await isDemoCircle(circleId))) throw new HttpError(400, "Not a demo group.");
  return { cast: await seedDemo(circleId) };
});
