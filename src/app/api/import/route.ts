import { handle, HttpError } from "@/server/http";
import { proposeImport } from "@/server/ai/importer";
import { limit } from "@/server/ratelimit";
import { parseWhatsAppExport, reconcileImport } from "@/core/whatsapp";

export const maxDuration = 120;

/** Read an exported WhatsApp chat. Nothing is stored: the chat stays on the person's phone and in this request. */
export const POST = handle(async (req: Request) => {
  const { text } = await req.json();
  if (typeof text !== "string" || text.length < 40) throw new HttpError(400, "Paste or upload the exported chat (.txt).");
  if (text.length > 400_000) throw new HttpError(400, "That chat is very long; export a shorter period.");
  const messages = parseWhatsAppExport(text);
  if (messages.length < 3) throw new HttpError(400, "This does not look like a WhatsApp export. Use Export chat → Without media.");
  await limit(req, "import");
  const proposal = await proposeImport(messages);
  if (!proposal.order?.length) throw new HttpError(422, "I could not find a payout order in this chat.");
  const lastRound = proposal.payments.reduce((a, p) => Math.max(a, p.round), 0);
  const report = reconcileImport(proposal, lastRound);
  return {
    messages: messages.length,
    authors: [...new Set(messages.map((m) => m.author))],
    proposal,
    report,
    quotes: Object.fromEntries(
      proposal.payments.map((p) => [p.message, messages[p.message] ? `${messages[p.message].author}: ${messages[p.message].text.slice(0, 160)}` : ""]),
    ),
  };
});
