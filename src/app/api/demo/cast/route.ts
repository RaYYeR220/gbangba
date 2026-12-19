import { handle, HttpError } from "@/server/http";
import { demoCast, ensureDemo } from "@/server/demo/seed";
import { DEMO_ID, PEOPLE, accountNameOf } from "@/server/demo/people";
import { SAMPLE_KINDS } from "@/server/demo/receipts";

/** Who to play in a demo group, and the sample receipts. */
export const GET = handle(async (req: Request) => {
  const id = new URL(req.url).searchParams.get("c") ?? DEMO_ID;
  const cast = id === DEMO_ID ? await ensureDemo() : await demoCast(id);
  if (!cast) throw new HttpError(404, "Not a demo group.");
  const payer = PEOPLE.find((p) => p.id === cast.payerId)!;
  return {
    round: cast.round,
    recipientId: cast.recipientId,
    payerId: cast.payerId,
    organiserId: cast.organiserId,
    samples: SAMPLE_KINDS,
    people: PEOPLE.map((p) => ({ id: p.id, name: p.name, lang: p.lang })),
    you: { id: payer.id, name: payer.name, accountName: accountNameOf(payer) },
  };
});
