"use client";

import { useState } from "react";
import { Avatar, Btn, CopyButton, Pill, Ticks, statusLabel } from "./parts";
import { PaySheet, type SampleKind } from "./PaySheet";
import { AlertSheet } from "./AlertSheet";
import { post, type Actor } from "@/lib/useCircle";
import { lagosClock, lagosDay, lagosTime, naira } from "@/core/format";
import type { CircleView } from "@/core/state";

export interface DemoExtras {
  samples: SampleKind[];
  sampleAlert?: string;
}

function first(name: string) {
  return name.split(" ")[0];
}

export function ActionCard({
  circleId,
  view,
  me,
  demo,
  onChange,
}: {
  circleId: string;
  view: CircleView;
  me: Actor | null;
  demo?: DemoExtras;
  onChange: () => void;
}) {
  const s = view.state;
  const [paySheet, setPaySheet] = useState<number | null>(null);
  const [alertOpen, setAlertOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const name = (id: string) => s.members.find((m) => m.id === id)?.name ?? id;

  async function act(key: string, url: string, body: unknown) {
    setBusy(key);
    setError(null);
    try {
      await post(url, body);
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  if (!me) {
    return (
      <Card>
        <p className="text-[15px] text-muted">You are looking at this circle&apos;s public board. Open your personal link to pay or confirm.</p>
      </Card>
    );
  }

  if (!s.draw || view.currentRound === null) return null;
  const cur = view.rounds[view.currentRound - 1];
  const recipient = s.members.find((m) => m.id === cur.recipientId)!;

  // guarantor view
  if (me.role === "guarantor") {
    const memberId = me.subject.slice(2);
    const m = s.members.find((x) => x.id === memberId)!;
    const late = view.rounds.flatMap((r) => r.payments.filter((p) => p.payerId === memberId && p.late && p.status !== "confirmed").map((p) => ({ r, p })));
    return (
      <Card>
        <Eyebrow>You stand for {m.name}</Eyebrow>
        {!m.guarantor?.accepted ? (
          <>
            <p className="mb-4 text-[15px]">
              {first(m.name)} named you as their guarantor in &ldquo;{s.config.name}&rdquo;. If {first(m.name)} collects early and then stops paying, the group can ask you to cover {naira(s.config.contribution)} a round.
            </p>
            <Btn busy={busy === "accept"} onClick={() => act("accept", `/api/circles/${circleId}/guarantor/accept`, {})}>
              I accept to stand for {first(m.name)}
            </Btn>
          </>
        ) : late.length === 0 ? (
          <p className="text-[15px]">{first(m.name)} is up to date. Nothing to do.</p>
        ) : (
          <div className="space-y-3">
            {late.map(({ r, p }) => (
              <div key={r.round} className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-[15px]">
                  Round {r.round}: {first(m.name)} owes {name(r.recipientId)} {naira(p.amount)}
                </div>
                <Btn busy={busy === `g${r.round}`} onClick={() => act(`g${r.round}`, `/api/circles/${circleId}/guarantor/pay`, { round: r.round })}>
                  I paid it for {first(m.name)}
                </Btn>
              </div>
            ))}
          </div>
        )}
        {error && <p className="mt-3 text-[14px] text-bad">{error}</p>}
      </Card>
    );
  }

  const myOverdue = view.overdue.filter((o) => o.payment.payerId === me.subject);
  const iCollect = cur.recipientId === me.subject;
  const overdueToMe = view.overdue.filter((o) => o.recipientId === me.subject);

  return (
    <div className="space-y-3">
      {myOverdue.map((o) => (
        <Card key={o.round} tone="bad">
          <Eyebrow>Late: round {o.round}</Eyebrow>
          <p className="mb-3 text-[15px]">
            You still owe {name(o.recipientId)} {naira(o.payment.amount)} from round {o.round}.
          </p>
          <Btn onClick={() => setPaySheet(o.round)}>I&apos;ve paid it</Btn>
        </Card>
      ))}

      {overdueToMe.map((o) => {
        const payer = s.members.find((m) => m.id === o.payment.payerId)!;
        const called = s.guarantorCalls.some((c) => c.round === o.round && c.memberId === payer.id);
        return (
          <Card key={`o${o.round}${payer.id}`} tone="warn">
            <Eyebrow>Round {o.round}: still missing</Eyebrow>
            <p className="mb-3 text-[15px]">
              {payer.name} has not paid you {naira(o.payment.amount)}.
              {payer.guarantor?.accepted ? ` ${payer.guarantor.name} (${payer.guarantor.relation}) stands for them.` : " They have no guarantor."}
            </p>
            {payer.guarantor?.accepted &&
              (called ? (
                <Pill tone="warn">Guarantor called</Pill>
              ) : (
                <Btn busy={busy === `c${o.round}`} onClick={() => act(`c${o.round}`, `/api/circles/${circleId}/call-guarantor`, { round: o.round, memberId: payer.id })}>
                  Call {payer.guarantor.name}
                </Btn>
              ))}
          </Card>
        );
      })}

      {iCollect ? (
        <Card tone="accent">
          <Eyebrow>
            Round {cur.round} · your turn to collect · due {lagosDay(cur.dueAt)}
          </Eyebrow>
          <div className="mb-1 flex items-baseline gap-2">
            <span className="font-display text-[34px] leading-none tabular">{naira(cur.receivedAmount)}</span>
            <span className="text-[15px] text-muted">of {naira(cur.potAmount)} arrived</span>
          </div>
          <Progress value={cur.confirmed} max={cur.expected} />
          <p className="mb-3 mt-2 text-[14px] text-muted">
            {cur.confirmed} of {cur.expected} confirmed. Money goes straight into your {recipient.account.bankName} account; tick each one when you see it.
          </p>
          <div className="divide-y divide-line">
            {cur.payments
              .filter((p) => p.status === "claimed" || p.status === "disputed")
              .map((p) => (
                <div key={p.payerId} className="flex flex-wrap items-center gap-3 py-3">
                  <Avatar name={name(p.payerId)} tone={p.status === "disputed" ? "bad" : "warn"} />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{name(p.payerId)}</div>
                    <div className="text-[13px] text-muted">
                      {p.status === "disputed" ? `You said it hasn't arrived` : `Says paid ${p.claimedAt ? lagosClock(p.claimedAt) : ""}`}
                      {p.receipt ? ` · receipt ${p.receipt.verdict}` : ""}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Btn busy={busy === `y${p.payerId}`} onClick={() => act(`y${p.payerId}`, `/api/circles/${circleId}/confirm`, { round: cur.round, payerId: p.payerId })}>
                      It arrived
                    </Btn>
                    {p.status === "claimed" && (
                      <Btn
                        kind="danger"
                        busy={busy === `n${p.payerId}`}
                        onClick={() => act(`n${p.payerId}`, `/api/circles/${circleId}/dispute`, { round: cur.round, payerId: p.payerId, reason: "Nothing has come into my account yet." })}
                      >
                        Not yet
                      </Btn>
                    )}
                  </div>
                </div>
              ))}
            {cur.payments.every((p) => p.status === "due" || p.status === "confirmed") && (
              <p className="py-3 text-[14px] text-muted">Nobody is waiting for your tick right now.</p>
            )}
          </div>
          <Btn kind="secondary" className="mt-3 w-full" onClick={() => setAlertOpen(true)}>
            Paste a bank alert
          </Btn>
        </Card>
      ) : (
        (() => {
          const p = cur.payments.find((x) => x.payerId === me.subject);
          if (!p) return null;
          if (p.status === "confirmed") {
            const next = view.rounds[cur.round];
            return (
              <Card tone="ok">
                <Eyebrow>Round {cur.round} · done</Eyebrow>
                <div className="flex items-center gap-2 text-[16px]">
                  <Ticks status="confirmed" /> {first(recipient.name)} confirmed your {naira(p.amount)} arrived{p.confirmedAt ? ` at ${lagosClock(p.confirmedAt)}` : ""}.
                </div>
                {next && (
                  <p className="mt-2 text-[14px] text-muted">
                    Next: round {next.round}, pay {name(next.recipientId)} by {lagosDay(next.dueAt)}.
                  </p>
                )}
              </Card>
            );
          }
          return (
            <Card tone={p.status === "disputed" ? "bad" : p.status === "claimed" ? "warn" : "accent"}>
              <Eyebrow>
                Round {cur.round} · due {lagosTime(cur.dueAt)}
              </Eyebrow>
              <div className="mb-3 text-[15px] text-muted">Pay this round&apos;s collector directly:</div>
              <div className="mb-3 flex items-center gap-3">
                <Avatar name={recipient.name} size={44} tone="accent" />
                <div className="min-w-0">
                  <div className="text-[18px] font-semibold">{recipient.name}</div>
                  <div className="text-[14px] text-muted">
                    {recipient.account.bankName} · <span className="font-mono">{recipient.account.accountNumber}</span>
                  </div>
                  <div className="text-[13px] text-muted">{recipient.account.accountName}</div>
                </div>
                <div className="ml-auto font-display text-[28px] tabular">{naira(s.config.contribution)}</div>
              </div>
              {s.demo && <p className="mb-3 rounded-[var(--radius-sm)] bg-warn-soft px-3 py-2 text-[13px] text-warn">Demo group: these account numbers are not real. Don&apos;t send money.</p>}
              {p.status === "due" && (
                <div className="flex flex-wrap gap-2">
                  <CopyButton text={recipient.account.accountNumber} label="Copy account number" />
                  <Btn onClick={() => setPaySheet(cur.round)}>I&apos;ve paid</Btn>
                </div>
              )}
              {p.status === "claimed" && (
                <div className="flex items-center gap-2 text-[15px]">
                  <Ticks status="claimed" /> {statusLabel(p, first(recipient.name))}
                  {p.receipt && <Pill tone={p.receipt.verdict === "consistent" ? "ok" : "warn"}>receipt {p.receipt.verdict}</Pill>}
                </div>
              )}
              {p.status === "disputed" && (
                <div className="space-y-3">
                  <p className="text-[15px] text-bad">
                    {first(recipient.name)} says it hasn&apos;t arrived: &ldquo;{p.disputeReason}&rdquo;
                  </p>
                  <Btn onClick={() => setPaySheet(cur.round)}>Send proof again</Btn>
                </div>
              )}
            </Card>
          );
        })()
      )}
      {error && <p className="text-[14px] text-bad">{error}</p>}

      {paySheet !== null && (
        <PaySheet
          open
          onClose={() => setPaySheet(null)}
          circleId={circleId}
          round={paySheet}
          amount={s.config.contribution}
          recipientName={name(view.rounds[paySheet - 1].recipientId)}
          samples={demo?.samples}
          onDone={onChange}
        />
      )}
      <AlertSheet open={alertOpen} onClose={() => setAlertOpen(false)} circleId={circleId} round={cur.round} sample={demo?.sampleAlert} onDone={onChange} />
    </div>
  );
}

export function Card({ children, tone }: { children: React.ReactNode; tone?: "accent" | "ok" | "warn" | "bad" }) {
  const t = tone === "accent" ? "border-accent/35" : tone === "ok" ? "border-ok/30" : tone === "warn" ? "border-warn/35" : tone === "bad" ? "border-bad/35" : "border-line";
  return <section className={`rise rounded-[var(--radius-lg)] border bg-card p-4 sm:p-5 ${t}`}>{children}</section>;
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return <div className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-muted">{children}</div>;
}

export function Progress({ value, max }: { value: number; max: number }) {
  return (
    <div className="mt-3 flex gap-1" aria-label={`${value} of ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={`h-1.5 flex-1 rounded-full ${i < value ? "bg-ok" : "bg-ink/10"}`} />
      ))}
    </div>
  );
}
