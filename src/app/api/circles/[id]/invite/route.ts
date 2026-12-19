import { handle, forbidden, notFound } from "@/server/http";
import { getCircle, loadState } from "@/server/repo";
import { sha256Hex } from "@/core/ledger";

/** What someone holding an invite link may see before joining: the circle's terms, not its members' accounts. */
export const GET = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const c = await getCircle(id);
  if (!c) throw notFound("This circle does not exist.");
  const invite = new URL(req.url).searchParams.get("i") ?? "";
  if (!c.invite_hash || sha256Hex(invite) !== c.invite_hash) throw forbidden("This invite link is not valid.");
  const { state } = await loadState(id);
  return {
    name: state.config.name,
    contribution: state.config.contribution,
    frequency: state.config.frequency,
    size: state.config.size,
    joined: state.members.length,
    guaranteedSlots: state.config.guaranteedSlots,
    startDate: state.config.startDate,
    organiser: state.members.find((m) => m.id === state.organiserId)?.name,
    phase: state.phase,
  };
});
