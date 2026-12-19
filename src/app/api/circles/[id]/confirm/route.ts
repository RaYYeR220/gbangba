import { handle } from "@/server/http";
import { confirmArrived } from "@/server/actions";

export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return confirmArrived(id, await req.json());
});
