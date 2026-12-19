import { handle } from "@/server/http";
import { callGuarantor } from "@/server/actions";

export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return callGuarantor(id, await req.json());
});
