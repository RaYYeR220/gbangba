import { handle } from "@/server/http";
import { openLink } from "@/server/actions";

export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { token } = await req.json();
  return { actor: await openLink(id, String(token ?? "")) };
});
