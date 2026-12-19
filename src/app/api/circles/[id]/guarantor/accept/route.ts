import { handle } from "@/server/http";
import { acceptGuarantee } from "@/server/actions";

export const POST = handle(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return acceptGuarantee(id);
});
