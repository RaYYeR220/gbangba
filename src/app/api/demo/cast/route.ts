import { handle } from "@/server/http";
import { ensureDemo } from "@/server/demo/seed";
import { PEOPLE, accountNameOf } from "@/server/demo/people";
import { SAMPLE_KINDS } from "@/server/demo/receipts";

/** Who to play in the demo, sample receipts, and a sample bank alert for the collector. */
export const GET = handle(async () => {
  const cast = await ensureDemo();
  const payer = PEOPLE.find((p) => p.id === cast.payerId)!;
  return {
    ...cast,
    samples: SAMPLE_KINDS,
    people: PEOPLE.map((p) => ({ id: p.id, name: p.name, lang: p.lang })),
    you: { id: payer.id, name: payer.name, accountName: accountNameOf(payer) },
  };
});
