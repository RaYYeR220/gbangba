import type { CircleState } from "./state";
import type { AnyEvent, LedgerEvent } from "./types";
import { naira } from "./format";

/** One plain-English line per record entry: the same words on the board, in the export and for Akọ̀wé. */
export function describeEvent(ev: LedgerEvent, s: CircleState): string {
  const e = ev as AnyEvent;
  const name = (id: string) => s.members.find((m) => m.id === id)?.name ?? id;
  const recipient = (round: number) => (s.draw ? name(s.draw.order[round - 1]) : `round ${round}`);
  switch (e.type) {
    case "circle.created":
      return `${e.data.organiser.name} started "${e.data.config.name}": ${naira(e.data.config.contribution)} a ${e.data.config.frequency === "daily" ? "day" : e.data.config.frequency === "weekly" ? "week" : "month"}, ${e.data.config.size} members.`;
    case "member.joined":
      return `${e.data.name} joined; collects into ${e.data.account.bankName} ••${e.data.account.accountNumber.slice(-4)}.`;
    case "guarantor.named":
      return `${name(e.data.memberId)} named ${e.data.guarantorName} (${e.data.relation}) as guarantor.`;
    case "guarantor.accepted":
      return `${e.data.guarantorName} accepted to stand for ${name(e.data.memberId)}.`;
    case "circle.locked":
      return `The member list was locked; the order will come from drand round ${e.data.beacon.round}.`;
    case "draw.completed":
      return `Order drawn from drand round ${e.data.beacon.round}: ${e.data.order.map((id, i) => `${i + 1}. ${name(id)}`).join(", ")}.`;
    case "payment.claimed":
      return `${e.data.paidBy === "guarantor" ? `${name(e.data.payerId)}'s guarantor` : name(e.data.payerId)} paid ${recipient(e.data.round)} ${naira(e.data.amount)} (round ${e.data.round}) ✓${e.data.receipt ? `, receipt ${e.data.receipt.verdict}` : ""}${e.data.source === "import" ? ", from the old chat" : ""}.`;
    case "payment.confirmed":
      return `${recipient(e.data.round)} confirmed ${name(e.data.payerId)}'s money arrived ✓✓${e.data.via === "alert" ? " (from a bank alert)" : ""}.`;
    case "payment.disputed":
      return `${recipient(e.data.round)} says ${name(e.data.payerId)}'s payment has not arrived: "${e.data.reason}".`;
    case "guarantor.called":
      return `${name(e.data.memberId)} is late for round ${e.data.round}; their guarantor was called.`;
    case "history.imported":
      return `Imported ${e.data.payments} payments from ${e.data.messages} old WhatsApp messages (${e.data.issues} issues found).`;
  }
}
