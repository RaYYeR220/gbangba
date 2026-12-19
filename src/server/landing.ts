import "server-only";
import { ensureDemo } from "./demo/seed";
import { loadState } from "./repo";
import { DEMO_ID } from "./demo/people";
import { describe } from "@/core/state";
import { fingerprint } from "@/core/ledger";
import { lagosClock, lagosDay, lagosTime } from "@/core/format";
import type { HeroData, HeroPayment } from "@/components/landing/HeroField";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayClock = (iso: string) => `${DAYS[new Date(new Date(iso).getTime() + 3600_000).getUTCDay()]} ${lagosClock(iso)}`;

/** The live demo group's current round, shaped for the landing hero. */
export async function landingData(): Promise<HeroData & { paidDirect: number; arrived: number; paidCount: number; entries: number }> {
  await ensureDemo();
  const { state } = await loadState(DEMO_ID);
  const v = describe(state, new Date().toISOString());
  const r = v.rounds[(v.currentRound ?? 1) - 1];
  const members = Object.fromEntries(
    state.members.map((m) => [m.id, { short: m.name.split(" ")[0], name: m.name, bank: m.account.bankName, tail: m.account.accountNumber.slice(-4) }]),
  );
  const payments: HeroPayment[] = [...r.payments]
    .sort((a, b) => (a.claimedAt ?? "9").localeCompare(b.claimedAt ?? "9"))
    .map((p) => ({
      payerId: p.payerId,
      st: p.status === "confirmed" ? "arrived" : p.status === "claimed" ? "paid" : p.status === "disputed" ? "disputed" : "due",
      paid: p.claimedAt ? dayClock(p.claimedAt) : undefined,
      arr: p.confirmedAt ? dayClock(p.confirmedAt) : undefined,
      via: p.via === "alert" ? "bank SMS alert" : p.receipt ? `receipt checked: ${p.receipt.verdict}` : p.paidBy === "guarantor" ? "paid by guarantor" : undefined,
    }));
  return {
    members,
    order: state.draw!.order,
    recipientId: r.recipientId,
    round: r.round,
    rounds: v.rounds.length,
    contribution: state.config.contribution,
    pot: r.potAmount,
    due: lagosDay(r.dueAt) + " " + lagosTime(r.dueAt).split(", ")[1],
    payments,
    fingerprint: fingerprint(state.head!.hash),
    drandRound: state.draw!.beacon.round,
    paidDirect: v.totals.paidDirect,
    arrived: r.confirmed,
    paidCount: r.payments.filter((p) => p.status !== "due").length,
    entries: state.head!.seq,
  };
}
