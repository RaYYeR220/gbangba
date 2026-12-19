import { handle } from "@/server/http";
import { nameGuarantor } from "@/server/actions";

export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return nameGuarantor(id, await req.json());
});
