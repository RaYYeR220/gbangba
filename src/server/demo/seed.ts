import "server-only";
import { db } from "../db";
import { demoToken } from "../auth";
import { customAlphabet } from "nanoid";

const forkSuffix = customAlphabet("23456789abcdefghjkmnpqrstuvwxyz", 10);
import { beaconForRound } from "../drand";
import { DEMO_ID, PEOPLE, accountNameOf } from "./people";
import { canonical, nextEvent, sha256Hex } from "@/core/ledger";
import { beaconRandomness, DRAND_CHAIN, drandRoundAt, drawOrder, drawSeed, SeedStream } from "@/core/draw";
import { applyEvent, buildState, guarantorActor, type CircleState } from "@/core/state";
import { lagosDate, roundDueAt, roundOpensAt } from "@/core/schedule";
import { checkReceipt } from "@/core/receipt";
import type { AnyEvent, CircleConfig, EventMap, EventType, LedgerEvent } from "@/core/types";

const CONTRIBUTION = 20_000;
const DAY = 86_400_000;

/** Deterministic 30-digit NIP session ID for a demo transfer made at `ms` from `bankCode`. */
export function demoSessionId(bankCode: string, ms: number, salt: string): string {
  const t = new Date(ms + 3600_000); // Lagos local
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${p(t.getUTCFullYear() % 100)}${p(t.getUTCMonth() + 1)}${p(t.getUTCDate())}${p(t.getUTCHours())}${p(t.getUTCMinutes())}${p(t.getUTCSeconds())}`;
  const seq = BigInt("0x" + sha256Hex(salt).slice(0, 15)).toString().padStart(12, "0").slice(-12);
  return `${bankCode}${stamp}${seq}`;
}

interface Draft {
  type: EventType;
  data: EventMap[EventType];
  actor: string;
  atMs: number;
  n: number;
}

/** Collects drafts, then records them in time order; every entry passes the same rules a real circle does. */
class Log {
  private drafts: Draft[] = [];
  events: LedgerEvent[] = [];
  state: CircleState = buildState([]);
  usedSessionIds = new Set<string>();
  push<T extends EventType>(type: T, data: EventMap[T], actor: string, atMs: number) {
    this.drafts.push({ type, data, actor, atMs, n: this.drafts.length });
  }
  /** record everything drafted so far, oldest first (ties keep drafting order) */
  flush() {
    const ordered = [...this.drafts].sort((a, b) => a.atMs - b.atMs || a.n - b.n);
    this.drafts = [];
    for (const d of ordered) {
      const head = this.events.at(-1);
      const e = nextEvent(head ? { seq: head.seq, hash: head.hash } : null, d.type, d.data as never, d.actor, new Date(d.atMs).toISOString());
      applyEvent(this.state, e as AnyEvent);
      this.events.push(e);
    }
  }
}

export interface DemoCast {
  round: number;
  recipientId: string;
  payerId: string;
  organiserId: string;
}

/**
 * Build the demo group relative to `now`: rounds 1–4 settled (one rescued by a
 * guarantor), round 5 under way with every state a payment can be in, and one
 * member who still has to pay — the judge plays that member.
 */
export async function buildDemoLog(nowMs = Date.now()): Promise<{ events: LedgerEvent[]; cast: DemoCast }> {
  const rnd = new SeedStream(`demo:${lagosDate(new Date(nowMs).toISOString())}`);
  const jitter = (maxMin: number) => rnd.below(maxMin) * 60_000;

  // round 5 is due three days from now
  const startDate = lagosDate(new Date(nowMs + 3 * DAY - 28 * DAY).toISOString());
  const config: CircleConfig = {
    name: "Oja-Oba Traders Ajo",
    contribution: CONTRIBUTION,
    frequency: "weekly",
    startDate,
    size: PEOPLE.length,
    graceHours: 24,
    guaranteedSlots: 3,
  };
  const round1Opens = new Date(roundOpensAt(startDate, "weekly", 1)).getTime();
  let t = round1Opens - 9 * DAY;

  const log = new Log();
  const organiser = PEOPLE[0];
  log.push("circle.created", { config, organiser: { memberId: organiser.id, name: organiser.name }, demo: true }, organiser.id, t);
  for (const p of PEOPLE) {
    t += 3 * 3600_000 + jitter(300);
    log.push(
      "member.joined",
      {
        memberId: p.id,
        name: p.name,
        lang: p.lang,
        account: { bankCode: p.bankCode, bankName: p.bankName, accountNumber: p.accountNumber, accountName: accountNameOf(p) },
        wordHash: sha256Hex(`gbangba-draw:${p.word}`),
      },
      p.id,
      t,
    );
  }
  for (const p of PEOPLE.filter((x) => x.guarantor)) {
    t += 2 * 3600_000 + jitter(120);
    log.push("guarantor.named", { memberId: p.id, guarantorName: p.guarantor!.name, relation: p.guarantor!.relation }, p.id, t);
    t += 5 * 3600_000 + jitter(300);
    log.push("guarantor.accepted", { memberId: p.id, guarantorName: p.guarantor!.name }, guarantorActor(p.id), t);
  }

  // lock two days before round 1 opens; the beacon round is ~9 s after the lock
  log.flush();
  const lockMs = round1Opens - 2 * DAY;
  const beaconRound = drandRoundAt(Math.floor(lockMs / 1000)) + 3;
  log.push("circle.locked", { memberIds: PEOPLE.map((p) => p.id), beacon: { chain: DRAND_CHAIN, round: beaconRound } }, organiser.id, lockMs);
  log.flush();
  const beacon = await beaconForRound(beaconRound);
  if (!beacon) throw new Error("demo beacon round is in the future");
  const seed = drawSeed(log.state.members.map((m) => ({ memberId: m.id, wordHash: m.wordHash })), beaconRandomness(beacon.signature));
  const order = drawOrder({ memberIds: log.state.locked!.memberIds, guaranteed: new Set(log.state.locked!.guaranteed), guaranteedSlots: 3, seed });
  log.push(
    "draw.completed",
    { beacon: { chain: DRAND_CHAIN, round: beacon.round, randomness: beacon.randomness, signature: beacon.signature }, seed, order },
    "system",
    lockMs + 12_000,
  );
  log.flush();

  const person = (id: string) => PEOPLE.find((p) => p.id === id)!;
  const pay = (round: number, payerId: string, atMs: number, opts: { receipt?: boolean; paidBy?: "guarantor" } = {}) => {
    const payer = person(payerId);
    const recipient = person(order[round - 1]);
    const sessionId = demoSessionId(payer.bankCode, atMs, `${round}:${payerId}`);
    let receipt;
    if (opts.receipt) {
      const fields = {
        amount: CONTRIBUTION,
        status: "Successful",
        dateTime: new Date(atMs + 3600_000).toISOString().slice(0, 16),
        senderName: accountNameOf(payer),
        senderBank: payer.bankName,
        beneficiaryName: accountNameOf(recipient),
        beneficiaryBank: recipient.bankName,
        beneficiaryAccount: `${recipient.accountNumber.slice(0, 3)}****${recipient.accountNumber.slice(-3)}`,
        sessionId,
      };
      receipt = {
        ...checkReceipt(fields, {
          amount: CONTRIBUTION,
          recipient: { bankCode: recipient.bankCode, bankName: recipient.bankName, accountNumber: recipient.accountNumber, accountName: accountNameOf(recipient) },
          opensAt: roundOpensAt(startDate, "weekly", round),
          nowIso: new Date(atMs + 60_000).toISOString(),
          usedSessionIds: log.usedSessionIds,
        }),
        imageSha256: sha256Hex(`demo-receipt:${round}:${payerId}`),
      };
    }
    if (!opts.paidBy) log.usedSessionIds.add(sessionId);
    const actor = opts.paidBy === "guarantor" ? guarantorActor(payerId) : payerId;
    log.push(
      "payment.claimed",
      { round, payerId, amount: CONTRIBUTION, paidBy: opts.paidBy ?? "self", sessionId: opts.paidBy ? undefined : sessionId, receipt, source: "app" },
      actor,
      atMs,
    );
  };
  const confirm = (round: number, payerId: string, atMs: number, via: "recipient" | "alert" = "recipient") => {
    const payer = person(payerId);
    log.push(
      "payment.confirmed",
      { round, payerId, via, alert: via === "alert" ? { amount: CONTRIBUTION, senderName: accountNameOf(payer) } : undefined },
      order[round - 1],
      atMs,
    );
  };

  // rounds 1–4: settled; the first collector is late in round 4 and their guarantor covers it
  for (let round = 1; round <= 4; round++) {
    const opens = new Date(roundOpensAt(startDate, "weekly", round)).getTime();
    const due = new Date(roundDueAt(startDate, "weekly", round)).getTime();
    const payers = order.filter((id) => id !== order[round - 1]);
    payers.forEach((payerId, i) => {
      if (round === 4 && payerId === order[0]) return;
      const at = opens + DAY / 2 + i * 0.55 * DAY + jitter(240);
      pay(round, payerId, at, { receipt: (i + round) % 3 === 0 });
      confirm(round, payerId, at + 8 * 60_000 + jitter(90), (i + round) % 4 === 1 ? "alert" : "recipient");
    });
    if (round === 4) {
      // events in time order: the call happens after grace, the guarantor pays, the collector confirms
      const late = order[0];
      log.push("guarantor.called", { round: 4, memberId: late }, order[3], due + 26 * 3600_000);
      pay(4, late, due + 30 * 3600_000, { paidBy: "guarantor" });
      confirm(4, late, due + 31 * 3600_000);
    }
  }

  // round 5, now: the judge's member still has to pay
  const r5 = 5;
  const opens5 = new Date(roundOpensAt(startDate, "weekly", r5)).getTime();
  const recipient5 = order[r5 - 1];
  const payers5 = order.filter((id) => id !== recipient5);
  // the judge pays as a member who has not collected yet and is not the organiser
  const judge = payers5.find((id) => order.indexOf(id) > r5 - 1 && id !== organiser.id) ?? payers5.at(-1)!;
  const others = payers5.filter((id) => id !== judge);
  const span = Math.max(nowMs - opens5 - 2 * 3600_000, 6 * 3600_000);
  const at = (k: number) => opens5 + Math.floor((span * (k + 1)) / (others.length + 1)) + jitter(30);
  others.forEach((payerId, k) => {
    const when = at(k);
    if (k < 5) {
      pay(r5, payerId, when, { receipt: k === 1 });
      confirm(r5, payerId, Math.min(when + 7 * 60_000 + jitter(60), nowMs - 60_000), k === 3 ? "alert" : "recipient");
    } else if (k === 5 || k === 6) {
      pay(r5, payerId, when, { receipt: k === 6 });
    } else {
      pay(r5, payerId, when);
      log.push("payment.disputed", { round: r5, payerId, reason: "Nothing has come into my account yet." }, recipient5, Math.min(when + 50 * 60_000, nowMs - 30_000));
    }
  });

  log.flush();
  return { events: log.events, cast: { round: r5, recipientId: recipient5, payerId: judge, organiserId: organiser.id } };
}

/** (Re)create a demo group under `id`, with its personas' links; any earlier rewrite is gone with it. */
export async function seedDemo(id: string = DEMO_ID, nowMs = Date.now()) {
  const { events, cast } = await buildDemoLog(nowMs);
  const sql = db();
  await sql.begin(async (tx) => {
    // one re-seed at a time per group: a second request waits, then replaces the first cleanly
    await tx`select pg_advisory_xact_lock(hashtext(${"seed:" + id}))`;
    await tx`delete from circles where id = ${id}`;
    await tx`insert into circles (id, name, demo, head_seq, head_hash, invite_hash)
             values (${id}, ${"Oja-Oba Traders Ajo"}, true, ${events.length}, ${events.at(-1)!.hash}, ${sha256Hex("demo-invite-disabled")})`;
    const rows = events.map((e) => ({ circle_id: id, seq: e.seq, type: e.type, body: canonical(e), hash: e.hash }));
    await tx`insert into events ${tx(rows, "circle_id", "seq", "type", "body", "hash")}`;
    const tokens = PEOPLE.flatMap((p) => [
      { token_hash: sha256Hex(demoToken(id, p.id)), circle_id: id, subject: p.id, role: p.id === cast.organiserId ? "organiser" : "member" },
      ...(p.guarantor ? [{ token_hash: sha256Hex(demoToken(id, guarantorActor(p.id))), circle_id: id, subject: guarantorActor(p.id), role: "guarantor" }] : []),
    ]);
    await tx`insert into tokens ${tx(tokens, "token_hash", "circle_id", "subject", "role")} on conflict (token_hash) do nothing`;
    await tx`insert into circles_meta (id, cast_json, seeded_at) values (${id}, ${JSON.stringify(cast)}, now())`;
  });
  return cast;
}

export async function demoCast(id: string = DEMO_ID): Promise<(DemoCast & { seededAt: Date }) | null> {
  const rows = await db()<{ cast_json: string; seeded_at: Date }[]>`select cast_json, seeded_at from circles_meta where id = ${id}`;
  if (!rows[0]) return null;
  return { ...(JSON.parse(rows[0].cast_json) as DemoCast), seededAt: rows[0].seeded_at };
}

/** Keep the shared showcase group fresh: rebuild it when it is missing or more than a day old. */
export async function ensureDemo(): Promise<DemoCast> {
  const cast = await demoCast(DEMO_ID);
  if (cast && Date.now() - cast.seededAt.getTime() < DAY) return cast;
  try {
    return await seedDemo(DEMO_ID);
  } catch (e) {
    // drand or the database hiccupped: yesterday's showcase is better than an error page
    if (cast) return cast;
    throw e;
  }
}

/** A private copy of the demo group for one visitor, so nobody's clicks change anyone else's demo. */
export async function forkDemo(): Promise<{ id: string; cast: DemoCast }> {
  // tidy up copies nobody has touched for two days
  await db()`delete from circles where demo and id like 'demo-%' and created_at < now() - interval '2 days'`;
  const id = `demo-${forkSuffix()}`;
  const cast = await seedDemo(id);
  return { id, cast };
}

export async function isDemoCircle(id: string): Promise<boolean> {
  return (await db()`select 1 from circles where id = ${id} and demo`).length > 0;
}

/** A visitor's own demo copy: anything they do there changes nobody else's. The shared showcase is read-only. */
export async function isPrivateDemo(id: string): Promise<boolean> {
  return id !== DEMO_ID && (await isDemoCircle(id));
}
