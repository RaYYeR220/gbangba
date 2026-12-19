"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { post, useCircle } from "@/lib/useCircle";
import { ActionCard, Card, Eyebrow, type DemoExtras } from "./ActionCard";
import { GatheringPanel, OrderStrip, RecordFeed, RewriteBanner, RoundList } from "./sections";
import { FingerprintChip, MiddleMeter, cx } from "./parts";
import { PaySheet } from "./PaySheet";
import { AkoweSheet } from "@/components/akowe/AkoweSheet";
import { naira } from "@/core/format";
import { DEMO_ID } from "@/server/demo/people";
import { ThemeToggle } from "@/components/ThemeToggle";
import { periodLabel } from "@/core/schedule";

interface Cast {
  round: number;
  recipientId: string;
  payerId: string;
  organiserId: string;
  samples: DemoExtras["samples"];
  people: { id: string; name: string; lang: string }[];
}

export function Board({ circleId }: { circleId: string }) {
  const c = useCircle(circleId);
  const [cast, setCast] = useState<Cast | null>(null);
  const [akowe, setAkowe] = useState(false);
  const [payRound, setPayRound] = useState<number | null>(null);
  const [demoBusy, setDemoBusy] = useState<string | null>(null);
  // read once on the client; the first server render shows the loading state, so nothing mismatches
  const [invite] = useState<string | null>(() => (typeof window === "undefined" ? null : localStorage.getItem(`gb:invite:${circleId}`)));
  const [linkNote] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const k = new URLSearchParams(location.search).get("link");
    return k === "own-guarantor"
      ? "That is your guarantor's link. It has to be opened on their phone, not yours; send it to them on WhatsApp."
      : k === "invalid"
        ? "That personal link is not valid for this circle."
        : null;
  });
  const [personal, setPersonal] = useState<string | null>(() =>
    typeof window === "undefined" || localStorage.getItem(`gb:link-saved:${circleId}`) ? null : localStorage.getItem(`gb:link:${circleId}`),
  );

  useEffect(() => {
    if (c.demo) fetch(`/api/demo/cast?c=${circleId}`).then(async (r) => r.ok && setCast(await r.json()));
  }, [c.demo, circleId]);


  // while the order is being drawn, ask the server to complete it once the beacon exists
  const phase = c.view?.state.phase;
  useEffect(() => {
    if (phase !== "locked") return;
    const t = setInterval(async () => {
      await post(`/api/circles/${circleId}/draw`).catch(() => null);
      void c.refresh();
    }, 3500);
    return () => clearInterval(t);
  }, [phase, circleId, c]);

  const sampleAlert = useMemo(() => {
    const v = c.view;
    if (!v || !c.me || !v.currentRound) return undefined;
    const r = v.rounds[v.currentRound - 1];
    if (r.recipientId !== c.me.subject) return undefined;
    const waiting = r.payments.find((p) => p.status === "claimed") ?? r.payments.find((p) => p.status !== "confirmed");
    if (!waiting) return undefined;
    const payer = v.state.members.find((m) => m.id === waiting.payerId)!;
    const me = v.state.members.find((m) => m.id === c.me!.subject)!;
    const d = new Date(c.now + 3600_000 - 6 * 60_000).toISOString().slice(0, 16).replace("T", " ");
    return `Acct: ${me.account.accountNumber.slice(0, 2)}******${me.account.accountNumber.slice(-2)}\nAmt: NGN${v.state.config.contribution.toLocaleString("en-NG")}.00 CR\nDesc: TRF FROM ${payer.account.accountName}/${payer.account.bankName.toUpperCase()}\nAvail Bal: NGN212,400.00\nDate: ${d}`;
  }, [c.view, c.me, c.now]);

  const switchTo = useCallback(
    async (memberId: string, asGuarantor = false) => {
      setDemoBusy(memberId);
      await post("/api/demo/persona", { circleId, memberId, asGuarantor }).catch(() => null);
      await c.refresh();
      setDemoBusy(null);
    },
    [c, circleId],
  );

  async function demoAction(kind: "tamper" | "restore" | "reset") {
    setDemoBusy(kind);
    await post(`/api/demo/${kind}`, { circleId }).catch(() => null);
    if (kind === "reset") {
      localStorage.removeItem(`gb:copy:${circleId}`);
      location.reload();
      return;
    }
    await c.refresh();
    setDemoBusy(null);
  }

  if (c.loading) {
    return <div className="mx-auto w-full max-w-6xl px-4 py-16 text-muted">Loading the circle and checking its record…</div>;
  }
  if (c.error && !c.view) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-16">
        <p className="text-[17px]">{c.error}</p>
        <Link href="/" className="mt-4 inline-block text-accent underline">
          Go home
        </Link>
      </div>
    );
  }
  const v = c.view;
  if (!v) {
    return <div className="mx-auto w-full max-w-xl px-4 py-16 text-bad">{c.ruleError ?? "This record could not be read."}</div>;
  }
  const s = v.state;
  const head = c.events.at(-1)!;
  const chipState = c.chain && !c.chain.ok ? "broken" : c.rewrites.length ? "rewritten" : "match";
  const privateDemo = s.demo && circleId !== DEMO_ID;
  const meName = s.members.find((m) => m.id === c.me?.subject)?.name;
  const guarantorFor = c.me?.role === "guarantor" ? s.members.find((m) => m.id === c.me!.subject.slice(2)) : undefined;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 sm:px-6">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/" className="text-[14px] font-semibold tracking-tight">
            Gbangba
          </Link>
          <h1 className="mt-2 font-display text-[30px] leading-[1.05] tracking-[-0.02em] sm:text-[38px]">{s.config.name}</h1>
          <div className="mt-1 text-[14px] text-muted">
            {s.members.length} members · {naira(s.config.contribution)} a {periodLabel(s.config.frequency)} · each collects {naira(v.totals.pot)}
            {s.demo && <span className="ml-2 rounded-full bg-warn-soft px-2 py-0.5 text-[12px] font-medium text-warn">Demo group</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FingerprintChip hash={head.hash} state={chipState} />
          <ThemeToggle />
        </div>
      </header>

      {circleId === DEMO_ID && (
        <section className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-accent/40 bg-accent-soft p-4">
          <p className="text-[15px]">This is the shared demo group, read-only so it stays the same for everyone. Open your own copy to pay, collect, ask Akọ̀wé and try to cheat.</p>
          <a href="/demo" className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 font-medium text-accent-ink">
            Open my own copy
          </a>
        </section>
      )}

      {s.demo && cast && circleId !== DEMO_ID && (
        <section className="mb-4 rounded-[var(--radius-lg)] border border-dashed border-line-strong p-3 sm:p-4">
          <div className="mb-2 text-[13px] text-muted">
            {meName ? (
              <>
                You are <span className="font-medium text-ink">{meName}</span>
                {c.me?.role === "organiser" ? " (organiser)" : ""}. Switch to see the other side:
              </>
            ) : guarantorFor ? (
              <>
                You are <span className="font-medium text-ink">{guarantorFor.guarantor?.name}</span>, guarantor for {guarantorFor.name}.
              </>
            ) : (
              "Demo group: pick who to be. No sign-in, nothing real is sent."
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <DemoChip active={c.me?.subject === cast.payerId} busy={demoBusy === cast.payerId} onClick={() => switchTo(cast.payerId)}>
              Pay as {name(s, cast.payerId)}
            </DemoChip>
            <DemoChip active={c.me?.subject === cast.recipientId} busy={demoBusy === cast.recipientId} onClick={() => switchTo(cast.recipientId)}>
              Collect as {name(s, cast.recipientId)}
            </DemoChip>
            {cast.organiserId !== cast.recipientId && cast.organiserId !== cast.payerId && (
              <DemoChip active={c.me?.subject === cast.organiserId} busy={demoBusy === cast.organiserId} onClick={() => switchTo(cast.organiserId)}>
                Organiser {name(s, cast.organiserId)}
              </DemoChip>
            )}
            <span className="mx-1 hidden w-px bg-line sm:block" />
            {c.rewrites.length === 0 ? (
              <DemoChip tone="bad" busy={demoBusy === "tamper"} onClick={() => demoAction("tamper")}>
                Try to rewrite history
              </DemoChip>
            ) : (
              <DemoChip busy={demoBusy === "restore"} onClick={() => demoAction("restore")}>
                Undo the rewrite
              </DemoChip>
            )}
            <DemoChip busy={demoBusy === "reset"} onClick={() => demoAction("reset")}>
              Reset demo
            </DemoChip>
          </div>
        </section>
      )}

      <div className="mb-4 space-y-4">
        {linkNote && <p className="rounded-[var(--radius-md)] border border-warn/40 bg-warn-soft px-4 py-3 text-[15px] text-warn">{linkNote}</p>}
        {personal && (
          <Card tone="accent">
            <Eyebrow>Keep your personal link</Eyebrow>
            <p className="mb-3 text-[15px]">This link is you in this circle: it opens your view on any phone. Send it to yourself on WhatsApp and don&apos;t share it.</p>
            <div className="flex flex-wrap gap-2">
              <a
                className="inline-flex min-h-12 items-center rounded-full bg-accent px-5 font-medium text-accent-ink"
                href={`https://wa.me/?text=${encodeURIComponent(`My Gbangba link for "${s.config.name}" (keep private): ${personal}`)}`}
                target="_blank"
                rel="noreferrer"
              >
                Send it to myself
              </a>
              <button
                className="min-h-12 rounded-full px-4 text-[14px] text-muted hover:bg-ink/[0.05]"
                onClick={() => {
                  localStorage.setItem(`gb:link-saved:${circleId}`, "1");
                  setPersonal(null);
                }}
              >
                I&apos;ve saved it
              </button>
            </div>
          </Card>
        )}
        {c.chain && !c.chain.ok && (
          <section role="alert" className="rise rounded-[var(--radius-lg)] border border-bad/50 bg-bad-soft p-4 sm:p-5">
            <div className="mb-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-bad">The record is broken</div>
            <p className="text-[15px]">
              Entry #{c.chain.brokenAt} doesn&apos;t match its own seal ({c.chain.reason}). Someone changed the record without re-sealing it. Don&apos;t rely on this board until the group has checked it; this phone keeps the last good copy it saw.
            </p>
          </section>
        )}
        <RewriteBanner rewrites={c.rewrites} view={v} demo={privateDemo} onRestore={() => demoAction("restore")} onAccept={c.acceptRecord} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          {s.phase === "gathering" || s.phase === "locked" ? (
            <>
              {invite && c.me?.role === "organiser" && s.phase === "gathering" && (
                <Card>
                  <Eyebrow>Invite link</Eyebrow>
                  <p className="mb-2 text-[14px] text-muted">Share it in your group&apos;s WhatsApp. Each person joins with the account they will collect into.</p>
                  <a
                    className="font-medium text-accent underline-offset-2 hover:underline"
                    href={`https://wa.me/?text=${encodeURIComponent(`Join our ajo "${s.config.name}" on Gbangba: ${location.origin}/c/${circleId}/join?i=${invite}`)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Share on WhatsApp
                  </a>
                  <div className="mt-2 break-all font-mono text-[12px] text-muted">{`${typeof location !== "undefined" ? location.origin : ""}/c/${circleId}/join?i=${invite}`}</div>
                </Card>
              )}
              <GatheringPanel circleId={circleId} view={v} me={c.me} onChange={c.refresh} />
            </>
          ) : (
            <>
              <ActionCard circleId={circleId} view={v} me={c.me} demo={cast ? { samples: cast.samples, sampleAlert } : undefined} onChange={c.refresh} />
              <RoundList key={v.currentRound ?? 0} view={v} me={c.me} />
            </>
          )}
        </div>
        <aside className="space-y-4">
          <Card>
            <MiddleMeter paidDirect={v.totals.paidDirect} />
          </Card>
          <OrderStrip view={v} />
          <RecordFeed view={v} events={c.events} circleId={circleId} />
        </aside>
      </div>

      {(c.me || s.demo) && (
        <button
          onClick={() => setAkowe(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-ink px-5 py-3.5 text-[15px] font-medium text-bg shadow-[0_6px_24px_rgba(0,0,0,0.18)] hover:opacity-90"
        >
          <span className="h-2 w-2 rounded-full bg-accent" aria-hidden /> Ask Akọ̀wé
        </button>
      )}
      <AkoweSheet open={akowe} onClose={() => setAkowe(false)} circleId={circleId} onRecordChange={c.refresh} onPay={(r) => setPayRound(r)} />
      {payRound !== null && v.rounds[payRound - 1] && (
        <PaySheet
          open
          onClose={() => setPayRound(null)}
          circleId={circleId}
          round={payRound}
          amount={s.config.contribution}
          recipientName={name(s, v.rounds[payRound - 1].recipientId)}
          samples={cast?.samples}
          onDone={c.refresh}
        />
      )}
    </div>
  );
}

const name = (s: { members: { id: string; name: string }[] }, id: string) => s.members.find((m) => m.id === id)?.name.split(" ")[0] ?? id;

function DemoChip({ children, onClick, active, busy, tone }: { children: React.ReactNode; onClick: () => void; active?: boolean; busy?: boolean; tone?: "bad" }) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className={cx(
        "inline-flex min-h-10 items-center rounded-full px-3.5 text-[14px] transition disabled:opacity-60",
        active ? "bg-ink text-bg" : tone === "bad" ? "border border-bad/40 text-bad hover:bg-bad-soft" : "border border-line-strong hover:bg-ink/[0.04]",
      )}
    >
      {busy ? "…" : children}
    </button>
  );
}
