import "server-only";
import { z } from "zod";
import { customAlphabet } from "nanoid";
import { append, createCircleRow, getCircle, loadState, newMemberId, newToken, slugify } from "./repo";
import { actorForToken, currentActor, issueToken, rememberToken, revokeTokens, type Actor } from "./auth";
import { beaconForRound, latestBeacon } from "./drand";
import { db } from "./db";
import { forbidden, HttpError, notFound, unauthorized } from "./http";
import { canonical, sha256Hex } from "@/core/ledger";
import { beaconRandomness, DRAND_CHAIN, drandRoundAt, drawOrder, drawSeed, verifyBeacon } from "@/core/draw";
import { describe as view, guarantorActor, LedgerRuleError, recipientOf, type CircleState } from "@/core/state";
import { roundOpensAt } from "@/core/schedule";
import { checkReceipt } from "@/core/receipt";
import { institutionByCode } from "@/core/banks";
import type { ReceiptFields, ReceiptSummary } from "@/core/types";

const lang = z.enum(["en", "pcm", "yo", "ha", "ig"]);
export const accountSchema = z.object({
  bankCode: z.string().regex(/^\d{6}$/),
  accountNumber: z.string().regex(/^\d{10}$/, "an account number has 10 digits"),
  accountName: z.string().trim().min(3).max(80),
});
const memberSchema = z.object({
  name: z.string().trim().min(2).max(60),
  lang,
  account: accountSchema,
  /** sha256 of the member's secret draw word, hashed on their phone */
  wordHash: z.string().regex(/^[0-9a-f]{64}$/),
  phoneLast4: z.string().regex(/^\d{4}$/).optional(),
});

export const createSchema = z.object({
  config: z.object({
    name: z.string().trim().min(3).max(60),
    contribution: z.number().int().min(100).max(10_000_000),
    frequency: z.enum(["daily", "weekly", "monthly"]),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    size: z.number().int().min(2).max(60),
    graceHours: z.number().int().min(0).max(168),
    guaranteedSlots: z.number().int().min(0).max(60),
  }),
  organiser: memberSchema,
});

function bankName(code: string) {
  const i = institutionByCode(code);
  if (!i) throw new HttpError(400, "Pick a bank from the list.");
  return i.name;
}

async function requireActor(circleId: string): Promise<Actor> {
  const a = await currentActor(circleId);
  if (!a) throw unauthorized();
  return a;
}

async function requireMember(circleId: string): Promise<Actor> {
  const a = await requireActor(circleId);
  if (a.role === "guarantor") throw forbidden("Guarantors can only accept or view.");
  return a;
}

export async function createCircle(input: z.infer<typeof createSchema>) {
  const { config, organiser } = createSchema.parse(input);
  if (config.guaranteedSlots > config.size) throw new HttpError(400, "More guaranteed turns than members.");
  const id = slugify(config.name);
  const invite = newToken();
  await createCircleRow(id, config.name, false, invite);
  const memberId = newMemberId();
  await append(id, () => ({ type: "circle.created", data: { config, organiser: { memberId, name: organiser.name } }, actor: memberId }));
  await append(id, () => ({
    type: "member.joined",
    data: {
      memberId,
      name: organiser.name,
      lang: organiser.lang,
      account: { ...organiser.account, bankName: bankName(organiser.account.bankCode) },
      wordHash: organiser.wordHash,
      phoneLast4: organiser.phoneLast4,
    },
    actor: memberId,
  }));
  const token = newToken();
  await issueToken(id, memberId, "organiser", token);
  await rememberToken(id, token);
  return { id, memberId, token, invite };
}

export async function joinCircle(circleId: string, invite: string, input: z.infer<typeof memberSchema>) {
  const m = memberSchema.parse(input);
  const c = await getCircle(circleId);
  if (!c) throw notFound("This circle does not exist.");
  if (!c.invite_hash || sha256Hex(invite) !== c.invite_hash) throw forbidden("This invite link is not valid.");
  const memberId = newMemberId();
  await append(circleId, (s) => {
    if (s.members.some((x) => x.account.accountNumber === m.account.accountNumber && x.account.bankCode === m.account.bankCode)) {
      throw new LedgerRuleError("Someone in this circle already uses that account.");
    }
    return {
      type: "member.joined",
      data: { memberId, name: m.name, lang: m.lang, account: { ...m.account, bankName: bankName(m.account.bankCode) }, wordHash: m.wordHash, phoneLast4: m.phoneLast4 },
      actor: memberId,
    };
  });
  const token = newToken();
  await issueToken(circleId, memberId, "member", token);
  await rememberToken(circleId, token);
  return { memberId, token };
}

/** Open a personal link: stores the token in this browser and says who you are. */
export async function openLink(circleId: string, token: string) {
  const a = await actorForToken(circleId, token);
  if (!a) throw forbidden("This personal link is not valid.");
  await rememberToken(circleId, token);
  return a;
}

export const guarantorSchema = z.object({
  guarantorName: z.string().trim().min(2).max(60),
  relation: z.string().trim().min(2).max(40),
  phoneLast4: z.string().regex(/^\d{4}$/).optional(),
});

/** A member names their own guarantor; any earlier guarantor link for them stops working. */
export async function nameGuarantor(circleId: string, input: z.infer<typeof guarantorSchema>) {
  const g = guarantorSchema.parse(input);
  const a = await requireMember(circleId);
  const memberId = a.subject;
  await append(circleId, () => ({ type: "guarantor.named", data: { memberId, ...g }, actor: memberId }));
  await revokeTokens(circleId, guarantorActor(memberId));
  const token = newToken();
  await issueToken(circleId, guarantorActor(memberId), "guarantor", token);
  return { memberId, guarantorToken: token };
}

export async function acceptGuarantee(circleId: string) {
  const a = await requireActor(circleId);
  if (a.role !== "guarantor") throw forbidden("Only the guarantor can accept, from their own link.");
  const memberId = a.subject.slice(2);
  await append(circleId, (s) => {
    const m = s.members.find((x) => x.id === memberId);
    if (!m?.guarantor) throw new LedgerRuleError("No guarantor was named.");
    return { type: "guarantor.accepted", data: { memberId, guarantorName: m.guarantor.name }, actor: a.subject };
  });
  return { ok: true };
}

/** Lock the list and fix a drand round ~9 seconds ahead: its value does not exist yet. */
export async function lockCircle(circleId: string) {
  const a = await requireActor(circleId);
  if (a.role !== "organiser") throw forbidden("Only the organiser locks the circle.");
  const latest = await latestBeacon();
  // a lagging relay could report an old round; never lock onto one that is already public
  const nowRound = drandRoundAt(Math.floor(Date.now() / 1000));
  const { event } = await append(circleId, (s) => ({
    type: "circle.locked",
    data: { memberIds: s.members.map((m) => m.id), beacon: { chain: DRAND_CHAIN, round: Math.max(latest.round, nowRound) + 3 } },
    actor: a.subject,
  }));
  return { beaconRound: (event.data as { beacon: { round: number } }).beacon.round };
}

/** Anyone may trigger the draw once the beacon round exists; the result is fully determined. */
export async function completeDraw(circleId: string) {
  const { state } = await loadState(circleId);
  if (state.phase !== "locked" || !state.locked) {
    if (state.draw) return { order: state.draw.order, already: true };
    throw new LedgerRuleError("Lock the circle first.");
  }
  const beacon = await beaconForRound(state.locked.beacon.round);
  if (!beacon) return { waiting: true, round: state.locked.beacon.round };
  if (!verifyBeacon(beacon)) throw new HttpError(502, "The drand beacon did not verify.");
  const { event } = await append(circleId, (s) => {
    if (!s.locked) throw new LedgerRuleError("Lock the circle first.");
    const seed = drawSeed(s.members.map((m) => ({ memberId: m.id, wordHash: m.wordHash })), beaconRandomness(beacon.signature));
    const order = drawOrder({ memberIds: s.locked.memberIds, guaranteed: new Set(s.locked.guaranteed), guaranteedSlots: s.config.guaranteedSlots, seed });
    return {
      type: "draw.completed",
      data: { beacon: { chain: DRAND_CHAIN, round: beacon.round, randomness: beacon.randomness, signature: beacon.signature }, seed, order },
      actor: "system",
    };
  });
  return { order: (event.data as { order: string[] }).order };
}

const rid = customAlphabet("23456789abcdefghjkmnpqrstuvwxyz", 14);

/** Check a receipt against the round it pays for. The result is stored server-side; the payment references it. */
export async function storeReceiptCheck(
  circleId: string,
  payerId: string,
  round: number,
  fields: ReceiptFields,
  imageSha256: string | undefined,
  state: CircleState,
): Promise<{ id: string; summary: ReceiptSummary }> {
  const recipientId = recipientOf(state, round);
  const recipient = state.members.find((m) => m.id === recipientId)!;
  const checked = checkReceipt(fields, {
    amount: state.config.contribution,
    recipient: recipient.account,
    opensAt: roundOpensAt(state.config.startDate, state.config.frequency, round),
    nowIso: new Date().toISOString(),
    // a receipt already shown for this same payment (before a dispute) is not a reuse
    usedSessionIds: new Set([...state.usedSessionIds].filter(([, owner]) => owner !== `${round}:${payerId}`).map(([sid]) => sid)),
  });
  const summary: ReceiptSummary = { ...checked, imageSha256 };
  const id = rid();
  await db()`insert into receipt_checks (id, circle_id, payer_id, round, summary)
             values (${id}, ${circleId}, ${payerId}, ${round}, ${canonical(summary)})`;
  return { id, summary };
}

export const paySchema = z.object({
  round: z.number().int().min(1),
  receiptCheckId: z.string().max(40).optional(),
  note: z.string().max(200).optional(),
});

export async function markPaid(circleId: string, input: z.infer<typeof paySchema>) {
  const p = paySchema.parse(input);
  const a = await requireMember(circleId);
  let receipt: ReceiptSummary | undefined;
  if (p.receiptCheckId) {
    const rows = await db()<{ summary: string; payer_id: string; round: number }[]>`
      select summary, payer_id, round from receipt_checks where id = ${p.receiptCheckId} and circle_id = ${circleId}`;
    const row = rows[0];
    if (!row || row.payer_id !== a.subject || row.round !== p.round) throw forbidden("That receipt check belongs to another payment.");
    receipt = JSON.parse(row.summary) as ReceiptSummary;
  }
  await append(circleId, (s) => ({
    type: "payment.claimed",
    data: {
      round: p.round,
      payerId: a.subject,
      amount: s.config.contribution,
      paidBy: "self",
      sessionId: receipt?.fields.sessionId && /^\d{30}$/.test(receipt.fields.sessionId) ? receipt.fields.sessionId : undefined,
      receipt,
      note: p.note,
      source: "app",
    },
    actor: a.subject,
  }));
  return { ok: true };
}

export const confirmSchema = z.object({
  round: z.number().int().min(1),
  payerId: z.string().max(40),
  via: z.enum(["recipient", "alert"]).default("recipient"),
  alert: z.object({ amount: z.number().optional(), senderName: z.string().max(80).optional(), at: z.string().max(20).optional() }).optional(),
});

export async function confirmArrived(circleId: string, input: z.infer<typeof confirmSchema>) {
  const c = confirmSchema.parse(input);
  const a = await requireMember(circleId);
  await append(circleId, () => ({
    type: "payment.confirmed",
    data: { round: c.round, payerId: c.payerId, via: c.via, alert: c.alert },
    actor: a.subject,
  }));
  return { ok: true };
}

export const disputeSchema = z.object({ round: z.number().int().min(1), payerId: z.string().max(40), reason: z.string().trim().min(3).max(200) });

export async function disputePayment(circleId: string, input: z.infer<typeof disputeSchema>) {
  const d = disputeSchema.parse(input);
  const a = await requireMember(circleId);
  await append(circleId, () => ({ type: "payment.disputed", data: d, actor: a.subject }));
  return { ok: true };
}

export const callSchema = z.object({ round: z.number().int().min(1), memberId: z.string().max(40) });

export async function callGuarantor(circleId: string, input: z.infer<typeof callSchema>) {
  const c = callSchema.parse(input);
  const a = await requireMember(circleId);
  await append(circleId, (s) => {
    const v = view(s, new Date().toISOString());
    const p = v.rounds[c.round - 1]?.payments.find((x) => x.payerId === c.memberId);
    if (!p?.late) throw new LedgerRuleError("You can call a guarantor once a payment is late.");
    return { type: "guarantor.called", data: c, actor: a.subject };
  });
  return { ok: true };
}

/** The guarantor (from their link) pays a late member's contribution on their behalf. */
export async function guarantorPays(circleId: string, round: number) {
  const a = await requireActor(circleId);
  if (a.role !== "guarantor") throw forbidden("Only the guarantor can pay on a member's behalf.");
  const memberId = a.subject.slice(2);
  await append(circleId, (s) => ({
    type: "payment.claimed",
    data: { round, payerId: memberId, amount: s.config.contribution, paidBy: "guarantor", source: "app" },
    actor: a.subject,
  }));
  return { ok: true };
}
