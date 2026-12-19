import { handle } from "@/server/http";
import { nameGuarantor } from "@/server/actions";

export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { forMemberId, ...g } = await req.json();
  return nameGuarantor(id, g, forMemberId);
});
