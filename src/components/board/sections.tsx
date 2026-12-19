"use client";

import { useState } from "react";
import Link from "next/link";
import { Avatar, Btn, Pill, Ticks, cx, statusLabel } from "./parts";
import { Card, Eyebrow } from "./ActionCard";
import { post, type Actor, type Rewrite } from "@/lib/useCircle";
import { describeEvent } from "@/core/narrate";
import { lagosClock, lagosDay, lagosTime, naira } from "@/core/format";
import { fingerprint } from "@/core/ledger";
import type { CircleView } from "@/core/state";
import type { LedgerEvent } from "@/core/types";

export function RoundList({ view, me }: { view: CircleView; me: Actor | null }) {
  const s = view.state;
  const [round, setRound] = useState<number>(view.currentRound ?? 1);
  if (!s.draw) return null;
  const r = view.rounds[round - 1];
  const name = (id: string) => s.members.find((m) => m.id === id)?.name ?? id;
  const recipient = name(r.recipientId);
  const rows = [...r.payments].sort((a, b) => order(a.status) - order(b.status));
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <Eyebrow>Round {r.round} of {view.rounds.length}</Eyebrow>
          <div className="text-[17px] font-semibold">
            Everyone pays {recipient} · {naira(s.config.contribution)}
          </div>
          <div className="text-[13px] text-muted">
            Due {lagosTime(r.dueAt)} · {r.confirmed} of {r.expected} arrived · {naira(r.receivedAmount)} of {naira(r.potAmount)}
          </div>
        </div>
        <div className="flex max-w-full gap-1 overflow-x-auto pb-1" role="tablist" aria-label="Rounds">
          {view.rounds.map((x) => (
            <button
              key={x.round}
              role="tab"
              aria-selected={x.round === round}
              onClick={() => setRound(x.round)}
              className={cx(
                "h-8 min-w-8 rounded-full px-2 text-[13px] tabular",
                x.round === round ? "bg-ink text-bg" : x.complete ? "bg-ok-soft text-ok" : x.round === view.currentRound ? "border border-accent text-accent" : "text-muted hover:bg-ink/[0.05]",
              )}
            >
              {x.round}
            </button>
          ))}
        </div>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((p) => (
          <li key={p.payerId} className={cx("flex items-center gap-3 py-2.5", me?.subject === p.payerId && "-mx-2 rounded-[var(--radius-sm)] bg-accent-soft px-2")}>
            <Avatar name={name(p.payerId)} size={34} tone={p.status === "confirmed" ? "ok" : p.status === "disputed" ? "bad" : p.status === "claimed" ? "warn" : "neutral"} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-medium">
                {name(p.payerId)}
                {me?.subject === p.payerId && <span className="ml-1.5 text-[12px] font-normal text-muted">(you)</span>}
              </div>
              <div className="truncate text-[13px] text-muted">
                {statusLabel(p, recipient.split(" ")[0])}
                {p.claimedAt && ` · paid ${lagosClock(p.claimedAt)}`}
                {p.confirmedAt && ` · arrived ${lagosClock(p.confirmedAt)}`}
                {p.via === "alert" && " · from bank alert"}
                {p.source === "import" && " · from old chat"}
              </div>
            </div>
            {p.receipt && <Pill tone={p.receipt.verdict === "consistent" ? "ok" : p.receipt.verdict === "suspicious" ? "bad" : "warn"}>receipt</Pill>}
            <Ticks status={p.status} />
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-muted">✓ the payer says they paid · ✓✓ the collector confirms it arrived</p>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(boardText(view, r.round))}`}
          target="_blank"
          rel="noreferrer"
          className="rounded-full border border-line-strong px-3.5 py-1.5 text-[13px] font-medium hover:bg-ink/[0.04]"
        >
          Share to the group
        </a>
      </div>
    </Card>
  );
}

/** The round as one WhatsApp message, the way ajo groups already post their list, plus the record's fingerprint. */
export function boardText(view: CircleView, round: number): string {
  const s = view.state;
  const r = view.rounds[round - 1];
  const first = (id: string) => s.members.find((m) => m.id === id)?.name.split(" ")[0] ?? id;
  const rec = s.members.find((m) => m.id === r.recipientId)!;
  const by = (st: string[]) => r.payments.filter((p) => st.includes(p.status)).map((p) => first(p.payerId));
  const arrived = by(["confirmed"]);
  const waiting = by(["claimed"]);
  const disputed = by(["disputed"]);
  const due = by(["due"]);
  const lines = [
    `*${s.config.name}* · round ${r.round} of ${view.rounds.length}`,
    `Pay ${rec.name} (${rec.account.bankName} ••${rec.account.accountNumber.slice(-4)}) ${naira(s.config.contribution)} by ${lagosDay(r.dueAt)}`,
    arrived.length ? `✓✓ arrived (${arrived.length}): ${arrived.join(", ")}` : "",
    waiting.length ? `✓ paid, waiting for ${first(rec.id)}: ${waiting.join(", ")}` : "",
    disputed.length ? `! not arrived: ${disputed.join(", ")}` : "",
    due.length ? `— not paid yet: ${due.join(", ")}` : "",
    `Held in the middle: ${naira(0)}`,
    `Record ${fingerprint(s.head!.hash)}: check it matches your phone`,
  ];
  return lines.filter(Boolean).join("\n");
}

const order = (st: string) => ({ disputed: 0, claimed: 1, due: 2, confirmed: 3 })[st] ?? 9;

export function OrderStrip({ view }: { view: CircleView }) {
  const s = view.state;
  if (!s.draw) return null;
  return (
    <Card>
      <Eyebrow>Payout order</Eyebrow>
      <ol className="space-y-1.5">
        {view.rounds.map((r) => {
          const m = s.members.find((x) => x.id === r.recipientId)!;
          const pos = view.positions[m.id];
          const current = r.round === view.currentRound;
          return (
            <li key={r.round} className={cx("flex items-center gap-3 rounded-[var(--radius-sm)] px-2 py-1.5", current && "bg-accent-soft")}>
              <span className={cx("w-6 text-right font-mono text-[13px]", current ? "text-accent" : "text-muted")}>{r.round}</span>
              <span className="min-w-0 flex-1 truncate text-[15px]">{m.name}</span>
              {m.guarantor?.accepted && (
                <span title={`Backed by ${m.guarantor.name} (${m.guarantor.relation})`} className="text-[12px] text-muted">
                  ◆ backed
                </span>
              )}
              <span className="w-24 text-right text-[12px] text-muted">
                {r.complete ? "collected" : current ? "collecting" : lagosDay(r.dueAt)}
              </span>
              {pos?.collected && pos.atRisk > 0 && <span className="sr-only">still owes {naira(pos.atRisk)}</span>}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-[12px] leading-relaxed text-muted">
        Drawn from the members&apos; words and drand round <span className="font-mono">{s.draw.beacon.round}</span>, a public coin nobody could know when the list was locked. ◆ = early turn backed by a guarantor.{" "}
        {naira(view.totals.atRisk)} at risk if a collector stops paying; {naira(view.totals.atRiskCovered)} of it is covered by guarantors.
      </p>
    </Card>
  );
}

export function RecordFeed({ view, events, circleId }: { view: CircleView; events: LedgerEvent[]; circleId: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? [...events].reverse() : events.slice(-7).reverse();
  return (
    <Card>
      <div className="mb-2 flex items-center justify-between">
        <Eyebrow>The record</Eyebrow>
        <Link href={`/c/${circleId}/verify`} className="text-[13px] font-medium text-accent underline-offset-2 hover:underline">
          Verify it yourself
        </Link>
      </div>
      <ol className="space-y-2">
        {shown.map((e) => (
          <li key={e.seq} className="grid grid-cols-[2.6rem_1fr] gap-2 text-[14px]">
            <span className="font-mono text-[12px] leading-5 text-muted">#{e.seq}</span>
            <span>
              {describeEvent(e, view.state)}{" "}
              <span className="whitespace-nowrap text-[12px] text-muted">
                {lagosTime(e.at)} · <span className="font-mono">{e.hash.slice(0, 6)}</span>
              </span>
            </span>
          </li>
        ))}
      </ol>
      {events.length > 7 && (
        <button onClick={() => setAll(!all)} className="mt-3 text-[13px] text-muted underline-offset-2 hover:underline">
          {all ? "Show fewer" : `Show all ${events.length} entries`}
        </button>
      )}
    </Card>
  );
}

export function RewriteBanner({
  rewrites,
  view,
  demo,
  onRestore,
  onAccept,
}: {
  rewrites: Rewrite[];
  view: CircleView | null;
  demo: boolean;
  onRestore: () => void;
  onAccept: () => void;
}) {
  if (!rewrites.length) return null;
  const first = rewrites[0];
  return (
    <section role="alert" className="rise rounded-[var(--radius-lg)] border border-bad/50 bg-bad-soft p-4 sm:p-5">
      <div className="mb-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-bad">History changed after this phone saw it</div>
      <p className="text-[15px]">
        {rewrites.length === 1 ? "One entry" : `${rewrites.length} entries`} no longer match the copy kept on this phone, starting at entry #{first.seq}. Someone with access to the server rewrote the record and re-sealed it; the chain looks consistent, but not with what you saw.
      </p>
      {view && first.after && (
        <div className="mt-3 grid gap-1.5 text-[14px]">
          <div>
            <span className="font-medium text-muted">You saw: </span>
            {describeEvent(first.before, view.state)}
          </div>
          <div>
            <span className="font-medium text-bad">Now it says: </span>
            {describeEvent(first.after, view.state)}
          </div>
          <div className="font-mono text-[12px] text-muted">
            {fingerprint(first.before.hash)} → {fingerprint(first.after.hash)}
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {demo && (
          <Btn kind="secondary" onClick={onRestore}>
            Undo the rewrite (demo)
          </Btn>
        )}
        <Btn kind="ghost" onClick={onAccept}>
          Keep the new version on this phone
        </Btn>
      </div>
    </section>
  );
}

export function GatheringPanel({ circleId, view, me, onChange }: { circleId: string; view: CircleView; me: Actor | null; onChange: () => void }) {
  const s = view.state;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gName, setGName] = useState("");
  const [gRel, setGRel] = useState("");
  const [gLink, setGLink] = useState<string | null>(null);
  const meMember = s.members.find((m) => m.id === me?.subject);
  const isOrganiser = me?.role === "organiser";

  async function lock() {
    setBusy(true);
    setError(null);
    try {
      await post(`/api/circles/${circleId}/lock`);
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not lock.");
    } finally {
      setBusy(false);
    }
  }
  async function nameG() {
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ guarantorToken: string }>(`/api/circles/${circleId}/guarantor`, { guarantorName: gName, relation: gRel });
      setGLink(`${location.origin}/c/${circleId}/g/${r.guarantorToken}`);
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card tone="accent">
      <Eyebrow>
        {s.phase === "locked" ? "Drawing the order" : `Gathering members · ${s.members.length} of ${s.config.size}`}
      </Eyebrow>
      {s.phase === "locked" ? (
        <p className="text-[15px]">
          The list is locked. The payout order comes from drand round <span className="font-mono">{s.locked?.beacon.round}</span>, a public random number published every 3 seconds by the League of Entropy. It did not exist when the list was locked, so nobody could steer it. Drawing…
        </p>
      ) : (
        <>
          <ul className="mb-4 flex flex-wrap gap-2">
            {s.members.map((m) => (
              <li key={m.id} className="inline-flex items-center gap-2 rounded-full border border-line px-2 py-1 text-[14px]">
                <Avatar name={m.name} size={24} /> {m.name}
                {m.guarantor && <span className="text-[12px] text-muted">{m.guarantor.accepted ? "◆ backed" : "◇ guarantor pending"}</span>}
              </li>
            ))}
          </ul>
          {meMember && !meMember.guarantor && (
            <div className="mb-4 rounded-[var(--radius-md)] border border-line p-3">
              <div className="mb-2 text-[14px]">
                The first {s.config.guaranteedSlots} turn{s.config.guaranteedSlots === 1 ? "" : "s"} go to members with a guarantor. Want a chance at an early turn? Name someone who will cover you if you stop paying.
              </div>
              <div className="grid gap-2 sm:grid-cols-[1fr_10rem_auto]">
                <input value={gName} onChange={(e) => setGName(e.target.value)} placeholder="Guarantor's name" className="min-h-11 rounded-[var(--radius-sm)] border border-line-strong bg-bg/50 px-3" />
                <input value={gRel} onChange={(e) => setGRel(e.target.value)} placeholder="Relation" className="min-h-11 rounded-[var(--radius-sm)] border border-line-strong bg-bg/50 px-3" />
                <Btn kind="secondary" busy={busy} disabled={gName.trim().length < 2 || gRel.trim().length < 2} onClick={nameG}>
                  Name
                </Btn>
              </div>
            </div>
          )}
          {gLink && (
            <div className="mb-4 text-[14px]">
              Send this link to your guarantor so they can accept:{" "}
              <a className="break-all font-mono text-accent" href={`https://wa.me/?text=${encodeURIComponent(`Please stand as my guarantor in our ajo: ${gLink}`)}`} target="_blank" rel="noreferrer">
                share on WhatsApp
              </a>
            </div>
          )}
          {isOrganiser ? (
            <Btn busy={busy} disabled={s.members.length < 2} onClick={lock}>
              Lock the list and draw the order
            </Btn>
          ) : (
            <p className="text-[14px] text-muted">The organiser locks the list when everyone has joined; then the order is drawn in public.</p>
          )}
        </>
      )}
      {error && <p className="mt-3 text-[14px] text-bad">{error}</p>}
    </Card>
  );
}
