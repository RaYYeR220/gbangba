import { handle, notFound, unauthorized } from "@/server/http";
import { currentActor } from "@/server/auth";
import { getCircle, isTampered, loadEvents } from "@/server/repo";

/** The full record (or the entries after `?after=n`). Every phone re-verifies it. */
export const GET = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const c = await getCircle(id);
  if (!c) throw notFound("This circle does not exist.");
  // a circle's record (names, account numbers) is for its members; only the demo group is public
  if (!c.demo && !(await currentActor(id))) throw unauthorized("Open your personal link to see this circle.");
  const after = Number(new URL(req.url).searchParams.get("after") ?? 0) || 0;
  const events = await loadEvents(id, after);
  const res = Response.json({ events, head: { seq: c.head_seq, hash: c.head_hash }, demo: c.demo, rewritten: c.demo ? await isTampered(id) : false });
  res.headers.set("Cache-Control", "no-store");
  return res;
});
