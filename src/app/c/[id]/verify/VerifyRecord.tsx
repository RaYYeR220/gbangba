"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { verifyChain, fingerprint, canonical } from "@/core/ledger";
import { beaconRandomness, drandRoundTime, drawOrder, drawSeed, verifyBeacon } from "@/core/draw";
import { buildState, describe } from "@/core/state";
import { naira } from "@/core/format";
import type { LedgerEvent } from "@/core/types";

interface Step {
  label: string;
  proves: string;
  pass: boolean | null;
  detail: string;
}

export function VerifyRecord({ circleId }: { circleId: string }) {
  const [events, setEvents] = useState<LedgerEvent[] | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/circles/${circleId}/events`, { cache: "no-store" });
      const d = await res.json();
      if (!res.ok) return setError(d.error ?? "Could not load the record.");
      const ev = d.events as LedgerEvent[];
      setEvents(ev);
      const out: Step[] = [];
      const push = (s: Step) => {
        out.push(s);
        setSteps([...out]);
      };
      await new Promise((r) => setTimeout(r, 150));

      const chain = verifyChain(ev);
      push({
        label: "Every entry's hash, recomputed on this device",
        proves: "No entry was edited without re-sealing everything after it.",
        pass: chain.ok,
        detail: chain.ok ? `${chain.length} entries; head ${fingerprint(chain.head)}` : `broken at entry #${chain.brokenAt} (${chain.reason})`,
      });

      let copy: LedgerEvent[] | null = null;
      try {
        copy = JSON.parse(localStorage.getItem(`gb:copy:${circleId}`) ?? "null");
      } catch {
        /* none */
      }
      if (copy?.length) {
        const changed = copy.filter((c) => ev[c.seq - 1]?.hash !== c.hash);
        push({
          label: "Matches the copy this phone kept",
          proves: "Nobody rewrote history and re-sealed it after you last looked.",
          pass: changed.length === 0,
          detail: changed.length === 0 ? `all ${copy.length} entries you saw are unchanged` : `${changed.length} entries differ, first #${changed[0].seq}`,
        });
      } else {
        push({ label: "Matches the copy this phone kept", proves: "Open the board first; this phone then keeps a copy to compare with.", pass: null, detail: "no copy on this phone yet" });
      }

      let state;
      try {
        state = buildState(ev);
        push({ label: "Every entry obeys the circle's rules", proves: "Only payers mark payments, only the collector confirms, receipts aren't reused, the order wasn't hand-picked.", pass: true, detail: "replayed from the first entry" });
      } catch (e) {
        push({ label: "Every entry obeys the circle's rules", proves: "", pass: false, detail: e instanceof Error ? e.message : "a rule is broken" });
      }

      if (state?.draw && state.locked) {
        const b = state.draw.beacon;
        push({
          label: "The drand beacon's signature (League of Entropy)",
          proves: "The random number came from the public beacon for that round; nobody made it up.",
          pass: verifyBeacon(b),
          detail: `quicknet round ${b.round}, BLS signature checked against the network's public key`,
        });
        push({
          label: "The beacon round was fixed before it existed",
          proves: "When the list was locked, that round was still seconds in the future.",
          pass: b.round === state.locked.beacon.round && drandRoundTime(b.round) * 1000 > Date.parse(state.locked.at),
          detail: `list locked ${Math.round((drandRoundTime(b.round) * 1000 - Date.parse(state.locked.at)) / 1000)} s before round ${b.round} was published`,
        });
        const seed = drawSeed(state.members.map((m) => ({ memberId: m.id, wordHash: m.wordHash })), beaconRandomness(b.signature));
        const order = drawOrder({ memberIds: state.locked.memberIds, guaranteed: new Set(state.locked.guaranteed), guaranteedSlots: state.config.guaranteedSlots, seed });
        push({
          label: "The payout order follows from the words and the beacon",
          proves: "Anyone can recompute the order; the organiser could not choose it.",
          pass: seed === state.draw.seed && order.join() === state.draw.order.join(),
          detail: `seed ${seed.slice(0, 12)}…`,
        });
        const v = describe(state, new Date().toISOString());
        setSummary(`${naira(v.totals.paidDirect)} paid member to member · ${naira(0)} ever held in the middle`);
      }
    })().catch((e) => setError(e instanceof Error ? e.message : "Could not verify."));
  }, [circleId]);

  const download = () => {
    if (!events) return;
    const blob = new Blob([canonical(events)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${circleId}-record.json`;
    a.click();
  };

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <Link href={`/c/${circleId}`} className="text-[14px] text-muted hover:text-ink">
        ← Back to the circle
      </Link>
      <h1 className="mt-6 font-display text-[34px] leading-tight tracking-[-0.02em]">Check the record yourself</h1>
      <p className="mt-2 text-[16px] text-muted">These checks run here, in your browser, on the raw record. They don&apos;t trust our server; they check it.</p>
      {error && <p className="mt-6 text-bad">{error}</p>}
      <ol className="mt-6 space-y-3">
        {steps.map((s, i) => (
          <li key={i} className="rise rounded-[var(--radius-md)] border border-line bg-card p-4">
            <div className="flex items-start gap-3">
              <span className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold ${s.pass === null ? "bg-ink/10 text-muted" : s.pass ? "bg-ok text-white" : "bg-bad text-white"}`}>
                {s.pass === null ? "–" : s.pass ? "✓" : "✕"}
              </span>
              <div>
                <div className="font-medium">{s.label}</div>
                {s.proves && <div className="text-[14px] text-muted">{s.proves}</div>}
                <div className="mt-1 font-mono text-[12px] text-muted">{s.detail}</div>
              </div>
            </div>
          </li>
        ))}
      </ol>
      {summary && <p className="mt-5 text-[15px]">{summary}</p>}
      {events && (
        <section className="mt-8 rounded-[var(--radius-md)] border border-line p-4 text-[14px]">
          <div className="mb-2 font-medium">Check it outside the browser too</div>
          <p className="text-muted">Download the record, or run the open-source verifier against this circle:</p>
          <pre className="mt-2 overflow-x-auto rounded-[var(--radius-sm)] bg-ink p-3 font-mono text-[12px] text-bg">pnpm verify {typeof location !== "undefined" ? `${location.origin}/c/${circleId}` : ""}</pre>
          <button onClick={download} className="mt-3 rounded-full border border-line-strong px-4 py-2 font-medium hover:bg-ink/[0.04]">
            Download the record (JSON)
          </button>
        </section>
      )}
    </main>
  );
}
