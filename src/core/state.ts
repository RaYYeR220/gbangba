import { beaconRandomness, drandRoundTime, drawOrder, drawSeed, verifyBeacon } from "./draw";
import { roundDueAt, roundOpensAt } from "./schedule";
import type {
  AnyEvent,
  BankAccount,
  Beacon,
  BeaconValue,
  CircleConfig,
  Lang,
  LedgerEvent,
  ReceiptSummary,
} from "./types";

export class LedgerRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LedgerRuleError";
  }
}

export interface Member {
  id: string;
  name: string;
  lang: Lang;
  account: BankAccount;
  wordHash: string;
  phoneLast4?: string;
  joinedSeq: number;
  guarantor?: { name: string; relation: string; accepted: boolean; phoneLast4?: string };
}

export type PayStatus = "due" | "claimed" | "confirmed" | "disputed";

export interface Payment {
  payerId: string;
  amount: number;
  status: PayStatus;
  paidBy?: "self" | "guarantor";
  claimedAt?: string;
  claimSeq?: number;
  confirmedAt?: string;
  confirmSeq?: number;
  via?: "recipient" | "alert" | "import";
  sessionId?: string;
  receipt?: ReceiptSummary;
  note?: string;
  disputeReason?: string;
  source?: "app" | "import";
}

export type Phase = "gathering" | "locked" | "running" | "finished";

export interface CircleState {
  config: CircleConfig;
  organiserId: string;
  demo: boolean;
  members: Member[];
  phase: Phase;
  /** `guaranteed`: members whose guarantor had accepted at lock time; this is what the draw uses */
  locked?: { memberIds: string[]; beacon: Beacon; at: string; guaranteed: string[] };
  draw?: { beacon: BeaconValue; seed: string; order: string[]; at: string };
  /** payments[round - 1][payerId] */
  payments: Record<string, Payment>[];
  guarantorCalls: { round: number; memberId: string; at: string }[];
  imports: { messages: number; payments: number; issues: number; at: string }[];
  /** NIP session ID → the payment ("round:payerId") it was first shown for */
  usedSessionIds: Map<string, string>;
  head: { seq: number; hash: string } | null;
}

const empty = (): CircleState => ({
  config: { name: "", contribution: 0, frequency: "weekly", startDate: "1970-01-01", size: 0, graceHours: 0, guaranteedSlots: 0 },
  organiserId: "",
  demo: false,
  members: [],
  phase: "gathering",
  payments: [],
  guarantorCalls: [],
  imports: [],
  usedSessionIds: new Map(),
  head: null,
});

/** The actor name a guarantor signs with (from their own link). */
export const guarantorActor = (memberId: string) => `g:${memberId}`;

/** Session IDs are compared digits-only; anything that is not 30 digits is refused. */
export function normaliseSessionId(raw: string): string {
  const s = raw.replace(/\s+/g, "");
  if (!/^\d{30}$/.test(s)) throw new LedgerRuleError("a NIP session ID has 30 digits");
  return s;
}

function member(s: CircleState, id: string): Member {
  const m = s.members.find((x) => x.id === id);
  if (!m) throw new LedgerRuleError(`unknown member ${id}`);
  return m;
}

export function roundsCount(s: CircleState): number {
  return s.draw ? s.draw.order.length : 0;
}

export function recipientOf(s: CircleState, round: number): string {
  if (!s.draw) throw new LedgerRuleError("the order has not been drawn yet");
  const id = s.draw.order[round - 1];
  if (!id) throw new LedgerRuleError(`there is no round ${round}`);
  return id;
}

function payment(s: CircleState, round: number, payerId: string): Payment {
  const r = s.payments[round - 1];
  if (!r) throw new LedgerRuleError(`there is no round ${round}`);
  const p = r[payerId];
  if (!p) throw new LedgerRuleError(`${payerId} does not pay in round ${round}`);
  return p;
}

function refreshPhase(s: CircleState) {
  if (!s.draw) return;
  const done = s.payments.every((r) => Object.values(r).every((p) => p.status === "confirmed"));
  s.phase = done ? "finished" : "running";
}

/** Apply one event, enforcing the circle's rules. Throws LedgerRuleError on anything illegal. */
export function applyEvent(s: CircleState, e: AnyEvent): CircleState {
  const expectedSeq = (s.head?.seq ?? 0) + 1;
  if (e.seq !== expectedSeq) throw new LedgerRuleError(`expected event #${expectedSeq}, got #${e.seq}`);

  switch (e.type) {
    case "circle.created": {
      if (e.seq !== 1) throw new LedgerRuleError("a circle is created once, as its first event");
      const c = e.data.config;
      if (c.size < 2 || c.size > 60) throw new LedgerRuleError("a circle needs 2 to 60 members");
      if (!(c.contribution > 0)) throw new LedgerRuleError("the contribution must be above zero");
      if (c.guaranteedSlots < 0 || c.guaranteedSlots > c.size) throw new LedgerRuleError("guaranteed turns out of range");
      s.config = { ...c };
      s.organiserId = e.data.organiser.memberId;
      s.demo = !!e.data.demo;
      break;
    }
    case "member.joined": {
      if (s.phase !== "gathering") throw new LedgerRuleError("the circle is locked; nobody can join now");
      if (s.members.length >= s.config.size) throw new LedgerRuleError("the circle is full");
      if (s.members.some((m) => m.id === e.data.memberId)) throw new LedgerRuleError("this member already joined");
      if (!/^\d{10}$/.test(e.data.account.accountNumber)) throw new LedgerRuleError("an account number has 10 digits");
      s.members.push({
        id: e.data.memberId,
        name: e.data.name,
        lang: e.data.lang,
        account: e.data.account,
        wordHash: e.data.wordHash,
        phoneLast4: e.data.phoneLast4,
        joinedSeq: e.seq,
      });
      break;
    }
    case "guarantor.named": {
      const m = member(s, e.data.memberId);
      if (e.actor !== m.id) throw new LedgerRuleError("members name their own guarantor");
      // after the lock a guarantee is part of the deal: nobody can swap theirs out once they hold an early turn
      if (s.phase !== "gathering") throw new LedgerRuleError("guarantors are fixed once the list is locked");
      m.guarantor = { name: e.data.guarantorName, relation: e.data.relation, accepted: false, phoneLast4: e.data.phoneLast4 };
      break;
    }
    case "guarantor.accepted": {
      const m = member(s, e.data.memberId);
      if (e.actor !== guarantorActor(m.id) && e.actor !== "system") {
        throw new LedgerRuleError("only the guarantor, from their own link, can accept");
      }
      if (!m.guarantor) throw new LedgerRuleError("no guarantor was named for this member");
      if (m.guarantor.name !== e.data.guarantorName) throw new LedgerRuleError("that is not the named guarantor");
      m.guarantor.accepted = true;
      break;
    }
    case "circle.locked": {
      if (s.phase !== "gathering") throw new LedgerRuleError("the circle is already locked");
      if (e.actor !== s.organiserId && e.actor !== "system") throw new LedgerRuleError("only the organiser locks the circle");
      if (s.members.length < 2) throw new LedgerRuleError("a circle needs at least 2 members");
      const ids = s.members.map((m) => m.id).sort();
      const given = [...e.data.memberIds].sort();
      if (ids.join() !== given.join()) throw new LedgerRuleError("the locked list must be exactly the joined members");
      // the beacon round must still be in the future when the list is locked, so nobody can know its value yet
      if (drandRoundTime(e.data.beacon.round) * 1000 <= Date.parse(e.at)) {
        throw new LedgerRuleError("the draw must use a beacon round that has not happened yet");
      }
      s.locked = {
        memberIds: e.data.memberIds,
        beacon: e.data.beacon,
        at: e.at,
        guaranteed: s.members.filter((m) => m.guarantor?.accepted).map((m) => m.id),
      };
      s.config = { ...s.config, size: s.members.length, guaranteedSlots: Math.min(s.config.guaranteedSlots, s.members.length) };
      s.phase = "locked";
      break;
    }
    case "draw.completed": {
      if (s.phase !== "locked" || !s.locked) throw new LedgerRuleError("lock the circle before the draw");
      if (e.actor !== "system") throw new LedgerRuleError("the draw is computed, not chosen by a person");
      const { beacon, order } = e.data;
      if (beacon.round !== s.locked.beacon.round || beacon.chain !== s.locked.beacon.chain) {
        throw new LedgerRuleError("the draw must use the beacon round fixed at lock time");
      }
      // the League of Entropy's BLS signature over exactly this round, checked here, in the rules
      if (!verifyBeacon(beacon)) throw new LedgerRuleError("the beacon signature does not verify for this round");
      const seed = drawSeed(
        s.members.map((m) => ({ memberId: m.id, wordHash: m.wordHash })),
        beaconRandomness(beacon.signature),
      );
      if (seed !== e.data.seed) throw new LedgerRuleError("the seed does not follow from the members' words and the beacon");
      const expected = drawOrder({
        memberIds: s.locked.memberIds,
        guaranteed: new Set(s.locked.guaranteed),
        guaranteedSlots: s.config.guaranteedSlots,
        seed,
      });
      if (expected.join() !== order.join()) throw new LedgerRuleError("the order does not follow from the seed");
      s.draw = { beacon, seed: e.data.seed, order, at: e.at };
      s.payments = order.map((recipientId) => {
        const round: Record<string, Payment> = {};
        for (const id of order) {
          if (id !== recipientId) round[id] = { payerId: id, amount: s.config.contribution, status: "due" };
        }
        return round;
      });
      s.phase = "running";
      break;
    }
    case "payment.claimed": {
      if (s.phase !== "running") throw new LedgerRuleError("payments start after the draw");
      const p = payment(s, e.data.round, e.data.payerId);
      const recipient = recipientOf(s, e.data.round);
      const payer = member(s, e.data.payerId);
      const byGuarantor = e.data.paidBy === "guarantor";
      const guarantorSigned = byGuarantor && e.actor === guarantorActor(payer.id) && !!payer.guarantor?.accepted;
      if (e.actor !== payer.id && e.actor !== "system" && !guarantorSigned) {
        throw new LedgerRuleError("only the payer, or their accepted guarantor, marks a payment");
      }
      if (e.actor === recipient) throw new LedgerRuleError("the recipient cannot mark a payment to themself");
      if (p.status === "confirmed") throw new LedgerRuleError("this payment is already confirmed");
      if (!(e.data.amount > 0)) throw new LedgerRuleError("the amount must be above zero");
      let sessionId: string | undefined;
      if (e.data.sessionId !== undefined) {
        sessionId = normaliseSessionId(e.data.sessionId);
        const owner = s.usedSessionIds.get(sessionId);
        const self = `${e.data.round}:${e.data.payerId}`;
        // the same transfer may be shown again for the same payment (after a dispute), never for another one
        if (owner && owner !== self) throw new LedgerRuleError("this transfer receipt was already used in this circle");
        s.usedSessionIds.set(sessionId, self);
      }
      Object.assign(p, {
        status: "claimed" as const,
        amount: e.data.amount,
        paidBy: e.data.paidBy ?? "self",
        claimedAt: e.at,
        claimSeq: e.seq,
        sessionId,
        receipt: e.data.receipt,
        note: e.data.note,
        source: e.data.source ?? "app",
        disputeReason: undefined,
      });
      break;
    }
    case "payment.confirmed": {
      if (s.phase !== "running") throw new LedgerRuleError("payments start after the draw");
      const p = payment(s, e.data.round, e.data.payerId);
      const recipient = recipientOf(s, e.data.round);
      if (e.actor !== recipient && e.actor !== "system") throw new LedgerRuleError("only this round's recipient confirms money arrived");
      if (p.status === "confirmed") throw new LedgerRuleError("this payment is already confirmed");
      Object.assign(p, { status: "confirmed" as const, confirmedAt: e.at, confirmSeq: e.seq, via: e.data.via, disputeReason: undefined });
      refreshPhase(s);
      break;
    }
    case "payment.disputed": {
      const p = payment(s, e.data.round, e.data.payerId);
      const recipient = recipientOf(s, e.data.round);
      if (e.actor !== recipient) throw new LedgerRuleError("only this round's recipient can say money did not arrive");
      if (p.status !== "claimed") throw new LedgerRuleError("you can only dispute a payment that was marked as paid");
      Object.assign(p, { status: "disputed" as const, disputeReason: e.data.reason });
      break;
    }
    case "guarantor.called": {
      const m = member(s, e.data.memberId);
      if (e.actor !== recipientOf(s, e.data.round) && e.actor !== s.organiserId && e.actor !== "system") {
        throw new LedgerRuleError("only the round's recipient or the organiser calls a guarantor");
      }
      if (!m.guarantor?.accepted) throw new LedgerRuleError("this member has no accepted guarantor");
      const p = payment(s, e.data.round, m.id);
      if (p.status === "confirmed") throw new LedgerRuleError("this payment is already settled");
      s.guarantorCalls.push({ round: e.data.round, memberId: m.id, at: e.at });
      break;
    }
    case "history.imported": {
      s.imports.push({ ...e.data, at: e.at });
      break;
    }
    default: {
      const never: never = e;
      throw new LedgerRuleError(`unknown event ${(never as LedgerEvent).type}`);
    }
  }

  s.head = { seq: e.seq, hash: e.hash };
  return s;
}

export function buildState(events: readonly LedgerEvent[]): CircleState {
  const s = empty();
  for (const e of events) applyEvent(s, e as AnyEvent);
  return s;
}

/** Try an event on a copy of the state: the server never appends an event that breaks a rule. */
export function wouldAccept(events: readonly LedgerEvent[], candidate: LedgerEvent): void {
  const s = buildState(events);
  applyEvent(s, candidate as AnyEvent);
}

export interface PaymentView extends Payment {
  late: boolean;
}

export interface RoundView {
  round: number;
  recipientId: string;
  opensAt: string;
  dueAt: string;
  payments: PaymentView[];
  confirmed: number;
  expected: number;
  receivedAmount: number;
  potAmount: number;
  complete: boolean;
  overdue: boolean;
}

export interface Position {
  memberId: string;
  turn?: number;
  paid: number;
  received: number;
  collected: boolean;
  /** contributions this member still owes in rounds after their own turn */
  owesAfterTurn: number;
  /** what the circle loses if this member stops paying today */
  atRisk: number;
  covered: boolean;
}

export interface CircleView {
  state: CircleState;
  rounds: RoundView[];
  currentRound: number | null;
  /** unpaid contributions from rounds before the current one */
  overdue: { round: number; recipientId: string; payment: PaymentView }[];
  positions: Record<string, Position>;
  totals: {
    pot: number;
    paidDirect: number;
    atRisk: number;
    atRiskCovered: number;
    /** money that ever rested with someone other than its recipient: always zero by design */
    heldInMiddle: 0;
  };
}

export function describe(s: CircleState, nowIso: string): CircleView {
  const now = new Date(nowIso).getTime();
  const c = s.config;
  const graceMs = c.graceHours * 3600_000;
  const rounds: RoundView[] = [];
  if (s.draw) {
    s.draw.order.forEach((recipientId, i) => {
      const round = i + 1;
      const dueAt = roundDueAt(c.startDate, c.frequency, round);
      const opensAt = roundOpensAt(c.startDate, c.frequency, round);
      const overdueMoment = new Date(dueAt).getTime() + graceMs;
      const payments = Object.values(s.payments[i]).map((p) => ({
        ...p,
        late: p.status !== "confirmed" && now > overdueMoment,
      }));
      const confirmed = payments.filter((p) => p.status === "confirmed");
      rounds.push({
        round,
        recipientId,
        opensAt,
        dueAt,
        payments,
        confirmed: confirmed.length,
        expected: payments.length,
        receivedAmount: confirmed.reduce((a, p) => a + p.amount, 0),
        potAmount: c.contribution * (s.draw!.order.length - 1),
        complete: confirmed.length === payments.length,
        overdue: confirmed.length < payments.length && now > overdueMoment,
      });
    });
  }

  // the round being collected now: the first whose due time (plus grace) is still ahead;
  // when the schedule has run out, the first round still missing money
  const currentRound =
    rounds.find((r) => new Date(r.dueAt).getTime() + graceMs > now)?.round ??
    rounds.find((r) => !r.complete)?.round ??
    null;
  const overdue = rounds
    .filter((r) => currentRound === null || r.round < currentRound)
    .flatMap((r) => r.payments.filter((p) => p.late).map((p) => ({ round: r.round, recipientId: r.recipientId, payment: p })));

  const positions: Record<string, Position> = {};
  for (const m of s.members) {
    const turn = s.draw ? s.draw.order.indexOf(m.id) + 1 : undefined;
    let paid = 0;
    let received = 0;
    let owesAfterTurn = 0;
    for (const r of rounds) {
      for (const p of r.payments) {
        if (p.payerId === m.id && p.status === "confirmed") paid += p.amount;
        if (r.recipientId === m.id && p.status === "confirmed") received += p.amount;
        if (turn && p.payerId === m.id && r.round > turn && p.status !== "confirmed") owesAfterTurn += c.contribution;
      }
    }
    const collected = received > 0;
    const covered = !!m.guarantor?.accepted;
    positions[m.id] = {
      memberId: m.id,
      turn,
      paid,
      received,
      collected,
      owesAfterTurn,
      atRisk: collected ? owesAfterTurn : 0,
      covered,
    };
  }

  const all = Object.values(positions);
  return {
    state: s,
    rounds,
    currentRound,
    overdue,
    positions,
    totals: {
      /** what each recipient collects from the others on their turn */
      pot: c.contribution * Math.max(0, (s.draw?.order.length ?? s.members.length) - 1),
      paidDirect: rounds.reduce((a, r) => a + r.receivedAmount, 0),
      atRisk: all.reduce((a, p) => a + p.atRisk, 0),
      atRiskCovered: all.filter((p) => p.covered).reduce((a, p) => a + p.atRisk, 0),
      heldInMiddle: 0,
    },
  };
}
