import { handle } from "@/server/http";
import { guarantorPays } from "@/server/actions";

export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { round } = await req.json();
  return guarantorPays(id, Number(round));
});
