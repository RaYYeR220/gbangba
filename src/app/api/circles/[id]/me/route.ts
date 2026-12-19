import { handle } from "@/server/http";
import { currentActor } from "@/server/auth";

export const GET = handle(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const a = await currentActor(id);
  return { actor: a };
});
