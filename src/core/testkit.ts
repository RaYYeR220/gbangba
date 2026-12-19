import { nextEvent, sha256Hex } from "./ledger";
import { drawOrder, drawSeed, DRAND_CHAIN } from "./draw";
import type { BankAccount, CircleConfig, EventMap, EventType, LedgerEvent } from "./types";

/** Builds a valid circle log step by step; used by tests and the demo seeder. */
export class LogBuilder {
  events: LedgerEvent[] = [];
  private clock: number;

  constructor(startIso = "2026-11-02T08:00:00.000Z") {
    this.clock = new Date(startIso).getTime();
  }

  get head() {
    const e = this.events[this.events.length - 1];
    return e ? { seq: e.seq, hash: e.hash } : null;
  }

  at(iso: string) {
    this.clock = new Date(iso).getTime();
    return this;
  }

  async push<T extends EventType>(type: T, data: EventMap[T], actor: string, at?: string) {
    const when = at ?? new Date((this.clock += 60_000)).toISOString();
    const e = await nextEvent(this.head, type, data, actor, when);
    this.events.push(e);
    return e;
  }
}

export const account = (n: number, name: string, bankCode = "000013", bankName = "GTBank"): BankAccount => ({
  bankCode,
  bankName,
  accountNumber: String(1000000000 + n).slice(0, 10),
  accountName: name.toUpperCase(),
});

/** A real quicknet beacon (BLS-verifiable), so tests run the same checks as production. */
export const REAL_BEACON = {
  round: 34954261,
  randomness: "bff375ae179a63136e5cc809fd0a23b8489e2308b9e99b76677c0112b82020b8",
  signature: "985317fb19f614a1142ed894d75168b127a0a139cbdb21ade67ef182c69f096127bc6b4a626c7a2c208c08addf573d59",
};

export async function circleWith(
  names: string[],
  config: Partial<CircleConfig> = {},
  opts: { guarantors?: string[] } = {},
) {
  const b = new LogBuilder();
  const ids = names.map((_, i) => `m${i + 1}`);
  await b.push(
    "circle.created",
    {
      config: {
        name: "Test circle",
        contribution: 50_000,
        frequency: "weekly",
        startDate: "2026-11-07",
        size: names.length,
        graceHours: 24,
        guaranteedSlots: 0,
        ...config,
      },
      organiser: { memberId: ids[0], name: names[0] },
    },
    ids[0],
  );
  for (let i = 0; i < names.length; i++) {
    await b.push(
      "member.joined",
      { memberId: ids[i], name: names[i], lang: "en", account: account(i + 1, names[i]), wordHash: await sha256Hex(`word-${i}`) },
      ids[i],
    );
  }
  for (const id of opts.guarantors ?? []) {
    await b.push("guarantor.named", { memberId: id, guarantorName: `G-${id}`, relation: "brother" }, id);
    await b.push("guarantor.accepted", { memberId: id, guarantorName: `G-${id}` }, `g:${id}`);
  }
  const beacon = { chain: DRAND_CHAIN, round: REAL_BEACON.round };
  await b.push("circle.locked", { memberIds: ids, beacon }, ids[0]);
  const { signature, randomness } = REAL_BEACON;
  const seed = drawSeed(
    ids.map((id, i) => ({ memberId: id, wordHash: sha256Hex(`word-${i}`) })),
    randomness,
  );
  const order = drawOrder({
    memberIds: ids,
    guaranteed: new Set(opts.guarantors ?? []),
    guaranteedSlots: config.guaranteedSlots ?? 0,
    seed,
  });
  await b.push("draw.completed", { beacon: { ...beacon, randomness, signature }, seed, order }, "system");
  return { b, ids, order };
}
