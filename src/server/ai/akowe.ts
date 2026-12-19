import "server-only";
import { chat, type ChatMessage, type ToolSpec } from "../venice";
import { describe as view, recipientOf, type CircleState, type CircleView } from "@/core/state";
import { fingerprint } from "@/core/ledger";
import { lagosDate, periodLabel } from "@/core/schedule";
import { LANGS, type Lang, type LedgerEvent } from "@/core/types";
import { naira, lagosTime, statusWord } from "@/core/format";
import { describeEvent } from "@/core/narrate";

export interface Proposal {
  kind: "mark_paid" | "confirm_arrived" | "remind" | "call_guarantor";
  round: number;
  memberId: string;
  memberName: string;
  label: string;
  /** reminder text, in the member's language */
  message?: string;
}

export interface AkoweReply {
  reply: string;
  proposals: Proposal[];
  tools: string[];
}

interface Ctx {
  state: CircleState;
  events: LedgerEvent[];
  v: CircleView;
  speakerId: string | null;
  now: string;
}

const tools: ToolSpec[] = [
  {
    type: "function",
    function: {
      name: "round_status",
      description: "Who collects in a round, where to pay them, and the state of every payment (paid ✓, arrived ✓✓, disputed, due, late).",
      parameters: { type: "object", properties: { round: { type: "integer", description: "defaults to the current round" } } },
    },
  },
  {
    type: "function",
    function: {
      name: "member_status",
      description: "One member's turn, what they have paid and received, what they still owe and to whom, and their guarantor.",
      parameters: { type: "object", properties: { name: { type: "string", description: "defaults to the person speaking" } } },
    },
  },
  {
    type: "function",
    function: {
      name: "circle_facts",
      description: "The circle's rules: contribution, schedule, payout order, guarantees, the record's fingerprint and the money at risk.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "recent_activity",
      description: "The latest entries in the circle's record, in plain words.",
      parameters: { type: "object", properties: { limit: { type: "integer" } } },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_action",
      description:
        "Offer the person a button to change the record. You never change it yourself. " +
        "mark_paid: the speaker says they sent their contribution. confirm_arrived: the speaker (this round's collector) says a member's money came in. " +
        "remind: draft a WhatsApp reminder to a member, written in THAT member's language. call_guarantor: ask a late member's guarantor to cover.",
      parameters: {
        type: "object",
        required: ["kind"],
        properties: {
          kind: { type: "string", enum: ["mark_paid", "confirm_arrived", "remind", "call_guarantor"] },
          round: { type: "integer" },
          member: { type: "string", description: "the member the action is about (payer, person to remind, late member)" },
          message: { type: "string", description: "for remind: the reminder text, short, polite, in the member's language" },
        },
      },
    },
  },
];

function findMember(ctx: Ctx, name?: string) {
  const ms = ctx.state.members;
  if (!name) return ms.find((m) => m.id === ctx.speakerId) ?? null;
  const q = name.toLowerCase().trim();
  return (
    ms.find((m) => m.name.toLowerCase() === q) ??
    ms.find((m) => m.name.toLowerCase().split(/\s+/).includes(q)) ??
    ms.find((m) => m.name.toLowerCase().includes(q)) ??
    null
  );
}

const nameOf = (ctx: Ctx, id: string) => ctx.state.members.find((m) => m.id === id)?.name ?? id;
const langName = (l: Lang) => LANGS.find((x) => x.code === l)?.name ?? "English";

function runTool(ctx: Ctx, name: string, args: Record<string, unknown>, proposals: Proposal[]): unknown {
  const { state: s, v } = ctx;
  const isMember = !!ctx.speakerId && s.members.some((m) => m.id === ctx.speakerId);
  switch (name) {
    case "round_status": {
      if (!s.draw) return { note: "The payout order has not been drawn yet.", phase: s.phase, members: s.members.map((m) => m.name) };
      const r = v.rounds[(Number(args.round) || v.currentRound || 1) - 1];
      if (!r) return { error: "no such round" };
      const rec = s.members.find((m) => m.id === r.recipientId)!;
      return {
        round: r.round,
        of: v.rounds.length,
        collector: rec.name,
        payTo: `${rec.account.bankName} ${isMember ? rec.account.accountNumber : "••" + rec.account.accountNumber.slice(-4)} (${rec.account.accountName})`,
        amountEach: naira(s.config.contribution),
        due: lagosTime(r.dueAt),
        arrived: `${r.confirmed} of ${r.expected}`,
        receivedSoFar: naira(r.receivedAmount),
        payments: r.payments.map((p) => ({
          member: nameOf(ctx, p.payerId),
          status: statusWord(p),
          paidAt: p.claimedAt ? lagosTime(p.claimedAt) : undefined,
          arrivedAt: p.confirmedAt ? lagosTime(p.confirmedAt) : undefined,
          receiptCheck: p.receipt?.verdict,
          paidBy: p.paidBy === "guarantor" ? "guarantor" : undefined,
          dispute: p.disputeReason,
        })),
      };
    }
    case "member_status": {
      const m = findMember(ctx, args.name as string | undefined);
      if (!m) return { error: "I could not find that member", members: s.members.map((x) => x.name) };
      const pos = v.positions[m.id];
      const owing = v.rounds.flatMap((r) =>
        r.payments
          .filter((p) => p.payerId === m.id && p.status !== "confirmed")
          .map((p) => ({ round: r.round, to: nameOf(ctx, r.recipientId), status: statusWord(p), due: lagosTime(r.dueAt) })),
      );
      const turnRound = pos?.turn ? v.rounds[pos.turn - 1] : undefined;
      return {
        name: m.name,
        language: langName(m.lang),
        turn: pos?.turn,
        collects: turnRound ? `round ${turnRound.round}, due ${lagosTime(turnRound.dueAt)}` : "after the draw",
        paidSoFar: naira(pos?.paid ?? 0),
        receivedSoFar: naira(pos?.received ?? 0),
        stillOwesAfterCollecting: pos?.collected ? naira(pos.owesAfterTurn) : undefined,
        guarantor: m.guarantor ? `${m.guarantor.name} (${m.guarantor.relation}), ${m.guarantor.accepted ? "accepted" : "not yet accepted"}` : "none",
        unpaid: owing.slice(0, 6),
      };
    }
    case "circle_facts": {
      const c = s.config;
      return {
        circle: c.name,
        contribution: `${naira(c.contribution)} per ${periodLabel(c.frequency)}`,
        members: s.members.length,
        eachCollects: naira(v.totals.pot),
        startDate: c.startDate,
        graceHours: c.graceHours,
        guaranteedEarlyTurns: c.guaranteedSlots,
        order: s.draw ? s.draw.order.map((id, i) => `${i + 1}. ${nameOf(ctx, id)}`) : "not drawn yet",
        drawnFrom: s.draw ? `drand round ${s.draw.beacon.round}` : undefined,
        currentRound: v.currentRound,
        heldByOrganiser: naira(0),
        atRiskIfACollectorStops: naira(v.totals.atRisk),
        ofWhichCoveredByGuarantors: naira(v.totals.atRiskCovered),
        recordFingerprint: s.head ? fingerprint(s.head.hash) : undefined,
        entries: s.head?.seq ?? 0,
      };
    }
    case "recent_activity": {
      const n = Math.min(Math.max(Number(args.limit) || 6, 1), 15);
      return ctx.events.slice(-n).map((e) => `#${e.seq} ${lagosTime(e.at)}: ${describeEvent(e, s)}`);
    }
    case "propose_action": {
      const kind = args.kind as Proposal["kind"];
      const round = Number(args.round) || v.currentRound || 1;
      if (!s.draw) return { ok: false, why: "The order has not been drawn yet." };
      const speaker = s.members.find((m) => m.id === ctx.speakerId);
      const target = findMember(ctx, args.member as string | undefined) ?? speaker;
      if (!target) return { ok: false, why: "Which member?" };
      const recipient = recipientOf(s, round);
      const pay = s.payments[round - 1]?.[target.id];
      if (kind === "mark_paid") {
        if (!speaker || target.id !== speaker.id) return { ok: false, why: "Only the payer can mark their own payment." };
        if (!pay || pay.status === "confirmed") return { ok: false, why: "Nothing to pay in that round." };
        proposals.push({ kind, round, memberId: target.id, memberName: target.name, label: `I've paid ${nameOf(ctx, recipient)} ${naira(s.config.contribution)} (round ${round})` });
      } else if (kind === "confirm_arrived") {
        if (!speaker || speaker.id !== recipient) return { ok: false, why: `Only ${nameOf(ctx, recipient)}, who collects in round ${round}, can confirm money arrived.` };
        if (!pay || pay.status === "confirmed") return { ok: false, why: "That payment is already settled or not due." };
        proposals.push({ kind, round, memberId: target.id, memberName: target.name, label: `${target.name}'s ${naira(pay.amount)} arrived` });
      } else if (kind === "remind") {
        const message = String(args.message ?? "").slice(0, 600);
        if (!message) return { ok: false, why: "Write the reminder text in the member's language." };
        proposals.push({ kind, round, memberId: target.id, memberName: target.name, label: `Send reminder to ${target.name} on WhatsApp`, message });
      } else if (kind === "call_guarantor") {
        if (!target.guarantor?.accepted) return { ok: false, why: `${target.name} has no accepted guarantor.` };
        proposals.push({ kind, round, memberId: target.id, memberName: target.name, label: `Ask ${target.guarantor.name} to cover ${target.name}'s round ${round}` });
      }
      return { ok: true, shown: "a button the person can tap" };
    }
    default:
      return { error: `unknown tool ${name}` };
  }
}

export async function askAkowe(
  ctx: { state: CircleState; events: LedgerEvent[]; speakerId: string | null; now: string },
  history: { role: "user" | "assistant"; text: string }[],
  userText: string,
): Promise<AkoweReply> {
  const v = view(ctx.state, ctx.now);
  const full: Ctx = { ...ctx, v };
  const speaker = ctx.state.members.find((m) => m.id === ctx.speakerId);
  const isRecipientNow = !!(speaker && ctx.state.draw && v.currentRound && recipientOf(ctx.state, v.currentRound) === speaker.id);
  const system =
    `You are Akọ̀wé, the secretary of the ajo circle "${ctx.state.config.name}". ` +
    `Today in Lagos: ${lagosDate(ctx.now)}. Current round: ${v.currentRound ?? "none yet"}. ` +
    (speaker
      ? `You are talking to ${speaker.name} (prefers ${langName(speaker.lang)})${speaker.id === ctx.state.organiserId ? ", the organiser" : ""}${isRecipientNow ? ", who collects this round" : ""}. `
      : "You are talking to a visitor who is not a member. ") +
    "Reply in the language of the person's latest message: Nigerian Pidgin to Pidgin, Yoruba to Yoruba with full tone marks, Hausa to Hausa, Igbo to Igbo, otherwise English. " +
    "Keep replies under 60 words; they may be read aloud. Plain text only: no markdown, no asterisks, no headings. Write money as ₦20,000. " +
    "Never state a number, name, status or date you did not get from a tool. Two ticks (✓✓) means the collector confirmed it arrived; one tick means only the payer says so. " +
    "In this circle nobody holds the pot: members pay each round's collector straight into the collector's own account, and you never touch money. " +
    "You cannot change the record. When the person wants to mark a payment, confirm one, remind someone or call a guarantor, use propose_action so the app shows them a button; say they should tap it. " +
    "If asked something unrelated to the circle, answer in one line and offer help with the circle.";

  const messages: ChatMessage[] = [
    { role: "system", content: system },
    ...history.slice(-8).map((h) => ({ role: h.role, content: h.text }) as ChatMessage),
    { role: "user", content: userText.slice(0, 1500) },
  ];
  const proposals: Proposal[] = [];
  const used: string[] = [];
  for (let step = 0; step < 5; step++) {
    const { message } = await chat(messages, { tools, maxTokens: 900, temperature: 0.4 });
    const calls = message.tool_calls ?? [];
    if (calls.length === 0) {
      const reply = typeof message.content === "string" ? message.content.trim() : "";
      return { reply: reply || "…", proposals, tools: used };
    }
    messages.push({ role: "assistant", content: message.content ?? "", tool_calls: calls, reasoning_details: message.reasoning_details });
    for (const call of calls) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        /* empty args */
      }
      used.push(call.function.name);
      let result: unknown;
      try {
        result = runTool(full, call.function.name, args, proposals);
      } catch (err) {
        result = { ok: false, why: err instanceof Error ? err.message : "that did not work" };
      }
      messages.push({ role: "tool", tool_call_id: call.id, name: call.function.name, content: JSON.stringify(result) });
    }
  }
  return { reply: "I need a moment. Please ask again.", proposals, tools: used };
}
