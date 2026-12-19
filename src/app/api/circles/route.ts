import { handle } from "@/server/http";
import { createCircle } from "@/server/actions";

export const POST = handle(async (req: Request) => {
  const out = await createCircle(await req.json());
  return { id: out.id, memberId: out.memberId, invite: out.invite, personalToken: out.token };
});
