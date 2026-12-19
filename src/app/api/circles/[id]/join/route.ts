import { handle } from "@/server/http";
import { joinCircle } from "@/server/actions";

export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { invite, ...member } = await req.json();
  const out = await joinCircle(id, String(invite ?? ""), member);
  return { memberId: out.memberId, personalToken: out.token };
});
