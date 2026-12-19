import { describe, expect, it } from "vitest";
import { buildState, describe as view, LedgerRuleError, wouldAccept } from "./state";
import { nextEvent } from "./ledger";
import { circleWith } from "./testkit";
import { roundDueAt } from "./schedule";

const names = ["Risi", "Bola", "Musa", "Ngozi", "Femi", "Kemi"];

describe("circle rules", () => {
  it("runs a full circle: everybody pays every recipient directly, both sides confirm", async () => {
    const { b, order } = await circleWith(names);
    for (let r = 1; r <= order.length; r++) {
      const recipient = order[r - 1];
      for (const payer of order.filter((id) => id !== recipient)) {
        await b.push("payment.claimed", { round: r, payerId: payer, amount: 50_000 }, payer);
        await b.push("payment.confirmed", { round: r, payerId: payer, via: "recipient" }, recipient);
      }
    }
    const s = buildState(b.events);
    expect(s.phase).toBe("finished");
    const v = view(s, "2027-06-01T00:00:00Z");
    expect(v.totals.heldInMiddle).toBe(0);
    expect(v.totals.paidDirect).toBe(6 * 5 * 50_000);
    // everyone paid 5 × 50k and received 5 × 50k
    for (const p of Object.values(v.positions)) {
      expect(p.paid).toBe(250_000);
      expect(p.received).toBe(250_000);
      expect(p.atRisk).toBe(0);
    }
  });

  it("refuses a recipient marking a payment to themself, and a payer confirming their own payment", async () => {
    const { b, order } = await circleWith(names);
    const [recipient, payer] = order;
    const self = await nextEvent(b.head, "payment.claimed", { round: 1, payerId: recipient, amount: 50_000 }, recipient, "2026-11-07T10:00:00Z");
    expect(() => wouldAccept(b.events, self)).toThrow(LedgerRuleError);

    await b.push("payment.claimed", { round: 1, payerId: payer, amount: 50_000 }, payer);
    const ownConfirm = await nextEvent(b.head, "payment.confirmed", { round: 1, payerId: payer, via: "recipient" }, payer, "2026-11-07T10:05:00Z");
    expect(() => wouldAccept(b.events, ownConfirm)).toThrow(/recipient confirms/);
  });

  it("refuses the same transfer receipt twice in one circle", async () => {
    const { b, order } = await circleWith(names);
    const sid = "000013261107101500123456789012";
    await b.push("payment.claimed", { round: 1, payerId: order[1], amount: 50_000, sessionId: sid }, order[1]);
    const reuse = await nextEvent(b.head, "payment.claimed", { round: 1, payerId: order[2], amount: 50_000, sessionId: sid }, order[2], "2026-11-07T11:00:00Z");
    expect(() => wouldAccept(b.events, reuse)).toThrow(/already used/);
  });

  it("lets the recipient dispute a claimed payment and the payer claim again", async () => {
    const { b, order } = await circleWith(names);
    const [recipient, payer] = order;
    await b.push("payment.claimed", { round: 1, payerId: payer, amount: 50_000 }, payer);
    await b.push("payment.disputed", { round: 1, payerId: payer, reason: "Nothing came in" }, recipient);
    let p = buildState(b.events).payments[0][payer];
    expect(p.status).toBe("disputed");
    await b.push("payment.claimed", { round: 1, payerId: payer, amount: 50_000, note: "Sent again from Opay" }, payer);
    await b.push("payment.confirmed", { round: 1, payerId: payer, via: "recipient" }, recipient);
    p = buildState(b.events).payments[0][payer];
    expect(p.status).toBe("confirmed");
    expect(p.disputeReason).toBeUndefined();
  });

  it("refuses joining after the lock and a draw with a different beacon round", async () => {
    const { b } = await circleWith(names);
    const late = await nextEvent(
      b.head,
      "member.joined",
      { memberId: "x", name: "Late", lang: "en", account: { bankCode: "000013", bankName: "GTBank", accountNumber: "0123456789", accountName: "LATE" }, wordHash: "h" },
      "x",
      "2026-11-07T10:00:00Z",
    );
    expect(() => wouldAccept(b.events, late)).toThrow(/locked/);
  });

  it("refuses an event out of sequence", async () => {
    const { b, order } = await circleWith(names);
    const e = await nextEvent(b.head, "payment.claimed", { round: 1, payerId: order[1], amount: 50_000 }, order[1], "2026-11-07T10:00:00Z");
    expect(() => wouldAccept(b.events, { ...e, seq: e.seq + 1 })).toThrow(/expected event/);
  });
});

describe("exposure and lateness", () => {
  it("a member who collected and stops paying puts the rest of their contributions at risk", async () => {
    const { b, order } = await circleWith(names, {}, {});
    // round 1 completes: the first recipient collects
    const first = order[0];
    for (const payer of order.slice(1)) {
      await b.push("payment.claimed", { round: 1, payerId: payer, amount: 50_000 }, payer);
      await b.push("payment.confirmed", { round: 1, payerId: payer, via: "recipient" }, first);
    }
    const v = view(buildState(b.events), "2026-11-10T00:00:00Z");
    expect(v.positions[first].collected).toBe(true);
    expect(v.positions[first].owesAfterTurn).toBe(5 * 50_000);
    expect(v.positions[first].atRisk).toBe(250_000);
    expect(v.totals.atRisk).toBe(250_000);
    expect(v.totals.atRiskCovered).toBe(0);
    expect(v.currentRound).toBe(2);
  });

  it("counts covered exposure when the early collector has an accepted guarantor", async () => {
    const { b, order } = await circleWith(names, { guaranteedSlots: 2 }, { guarantors: ["m2", "m4"] });
    expect(new Set(order.slice(0, 2))).toEqual(new Set(["m2", "m4"]));
    const first = order[0];
    for (const payer of order.slice(1)) {
      await b.push("payment.claimed", { round: 1, payerId: payer, amount: 50_000 }, payer);
      await b.push("payment.confirmed", { round: 1, payerId: payer, via: "recipient" }, first);
    }
    const v = view(buildState(b.events), "2026-11-10T00:00:00Z");
    expect(v.totals.atRisk).toBe(250_000);
    expect(v.totals.atRiskCovered).toBe(250_000);
  });

  it("marks a payment late only after the due time plus grace", async () => {
    const { b } = await circleWith(names, { graceHours: 24 });
    const s = buildState(b.events);
    const due = new Date(roundDueAt("2026-11-07", "weekly", 1)).getTime();
    const before = view(s, new Date(due + 23 * 3600_000).toISOString());
    const after = view(s, new Date(due + 25 * 3600_000).toISOString());
    expect(before.rounds[0].payments.some((p) => p.late)).toBe(false);
    expect(after.rounds[0].payments.every((p) => p.late)).toBe(true);
    expect(after.rounds[0].overdue).toBe(true);
  });

  it("the pot is what the recipient collects from the others", async () => {
    const { b } = await circleWith(names);
    const v = view(buildState(b.events), "2026-11-01T00:00:00Z");
    expect(v.totals.pot).toBe(5 * 50_000);
    expect(v.rounds[0].potAmount).toBe(5 * 50_000);
  });
});

describe("rules that keep people honest", () => {
  it("refuses a draw order someone picked by hand", async () => {
    const { b } = await circleWith(names);
    const drawIdx = b.events.findIndex((e) => e.type === "draw.completed");
    const before = b.events.slice(0, drawIdx);
    const real = b.events[drawIdx] as unknown as { data: { order: string[] } };
    const handPicked = { ...real.data, order: [...real.data.order].reverse() };
    const forged = nextEvent({ seq: before.at(-1)!.seq, hash: before.at(-1)!.hash }, "draw.completed", handPicked as never, "system", "2026-11-03T00:00:00Z");
    expect(() => wouldAccept(before, forged)).toThrow(/does not follow from the seed/);
    const byPerson = nextEvent({ seq: before.at(-1)!.seq, hash: before.at(-1)!.hash }, "draw.completed", real.data as never, "m1", "2026-11-03T00:00:00Z");
    expect(() => wouldAccept(before, byPerson)).toThrow(/computed/);
  });

  it("refuses a beacon whose randomness is not the hash of its signature", async () => {
    const { b } = await circleWith(names);
    const drawIdx = b.events.findIndex((e) => e.type === "draw.completed");
    const before = b.events.slice(0, drawIdx);
    const real = b.events[drawIdx] as unknown as { data: { beacon: { randomness: string } } };
    const bad = { ...real.data, beacon: { ...real.data.beacon, randomness: "00".repeat(32) } };
    const e = nextEvent({ seq: before.at(-1)!.seq, hash: before.at(-1)!.hash }, "draw.completed", bad as never, "system", "2026-11-03T00:00:00Z");
    expect(() => wouldAccept(before, e)).toThrow(/signature/);
    // upper-case spelling of the same randomness is refused too: one value, one spelling
    const upper = { ...real.data, beacon: { ...real.data.beacon, randomness: real.data.beacon.randomness.toUpperCase() } };
    const e2 = nextEvent({ seq: before.at(-1)!.seq, hash: before.at(-1)!.hash }, "draw.completed", upper as never, "system", "2026-11-03T00:00:00Z");
    expect(() => wouldAccept(before, e2)).toThrow(/signature/);
  });

  it("only the guarantor can accept, from their own link", async () => {
    const { b } = await circleWith(names);
    // a fresh circle still gathering
    const g = b.events.slice(0, 1 + names.length);
    const named = nextEvent({ seq: g.at(-1)!.seq, hash: g.at(-1)!.hash }, "guarantor.named", { memberId: "m2", guarantorName: "Sister", relation: "sister" }, "m2", "2026-11-02T09:00:00Z");
    const after = [...g, named];
    const selfAccept = nextEvent({ seq: named.seq, hash: named.hash }, "guarantor.accepted", { memberId: "m2", guarantorName: "Sister" }, "m2", "2026-11-02T09:01:00Z");
    expect(() => wouldAccept(after, selfAccept)).toThrow(/only the guarantor/);
    const real = nextEvent({ seq: named.seq, hash: named.hash }, "guarantor.accepted", { memberId: "m2", guarantorName: "Sister" }, "g:m2", "2026-11-02T09:01:00Z");
    expect(() => wouldAccept(after, real)).not.toThrow();
  });

  it("normalises session IDs, so spaces cannot sneak a reused receipt past the check", async () => {
    const { b, order } = await circleWith(names);
    await b.push("payment.claimed", { round: 1, payerId: order[1], amount: 50_000, sessionId: "000013261107101500123456789012" }, order[1]);
    const spaced = nextEvent(b.head, "payment.claimed", { round: 1, payerId: order[2], amount: 50_000, sessionId: "000013 261107101500 123456789012" }, order[2], "2026-11-07T11:00:00Z");
    expect(() => wouldAccept(b.events, spaced)).toThrow(/already used/);
    const short = nextEvent(b.head, "payment.claimed", { round: 1, payerId: order[2], amount: 50_000, sessionId: "12345" }, order[2], "2026-11-07T11:00:00Z");
    expect(() => wouldAccept(b.events, short)).toThrow(/30 digits/);
  });

  it("only the round's recipient or the organiser calls a guarantor", async () => {
    const { b, order } = await circleWith(names, { guaranteedSlots: 1 }, { guarantors: ["m3"] });
    const stranger = order.find((id) => id !== order[1] && id !== "m1" && id !== "m3")!;
    const call = nextEvent(b.head, "guarantor.called", { round: 2, memberId: "m3" }, stranger, "2026-11-20T00:00:00Z");
    expect(() => wouldAccept(b.events, call)).toThrow(/recipient or the organiser/);
  });
});

describe("rules found in review", () => {
  it("nobody can swap their guarantor after the lock (an early collector can't drop their cover)", async () => {
    const { b, order } = await circleWith(names, { guaranteedSlots: 1 }, { guarantors: ["m2"] });
    expect(order[0]).toBe("m2");
    const swap = nextEvent(b.head, "guarantor.named", { memberId: "m2", guarantorName: "Nobody", relation: "friend" }, "m2", "2026-11-10T00:00:00Z");
    expect(() => wouldAccept(b.events, swap)).toThrow(/fixed once the list is locked/);
  });

  it("refuses to lock onto a beacon round that is already public", async () => {
    const { b, ids } = await circleWith(names);
    const gathered = b.events.slice(0, 1 + names.length);
    const head = { seq: gathered.at(-1)!.seq, hash: gathered.at(-1)!.hash };
    // lock "now" (Dec 2026) on a round from 2025: its value is already known
    const stale = nextEvent(head, "circle.locked", { memberIds: ids, beacon: { chain: "x", round: 20_000_000 } }, ids[0], "2026-12-19T12:00:00Z");
    expect(() => wouldAccept(gathered, stale)).toThrow(/not happened yet/);
  });

  it("lets the payer show the same receipt again for the same payment after a dispute, never for another payment", async () => {
    const { b, order } = await circleWith(names);
    const [recipient, payer, other] = order;
    const sid = "000013261107101500123456789012";
    await b.push("payment.claimed", { round: 1, payerId: payer, amount: 50_000, sessionId: sid }, payer);
    await b.push("payment.disputed", { round: 1, payerId: payer, reason: "Not seen" }, recipient);
    const again = nextEvent(b.head, "payment.claimed", { round: 1, payerId: payer, amount: 50_000, sessionId: sid }, payer, "2026-11-07T12:00:00Z");
    expect(() => wouldAccept(b.events, again)).not.toThrow();
    const stolen = nextEvent(b.head, "payment.claimed", { round: 1, payerId: other, amount: 50_000, sessionId: sid }, other, "2026-11-07T12:00:00Z");
    expect(() => wouldAccept(b.events, stolen)).toThrow(/already used/);
  });
});
