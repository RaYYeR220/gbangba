import { handle } from "@/server/http";
import { disputePayment } from "@/server/actions";

export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return disputePayment(id, await req.json());
});
