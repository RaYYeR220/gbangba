"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { compareModels, type ModelResult } from "@/core/compare";
import { naira, nairaCompact } from "@/core/format";
import { cx } from "@/components/board/parts";

export function Compare() {
  const [members, setMembers] = useState(12);
  const [contribution, setContribution] = useState(50_000);
  const [guaranteed, setGuaranteed] = useState(6);
  const g = Math.min(guaranteed, members);
  const models = useMemo(() => compareModels({ members, contribution, guaranteedSlots: g }), [members, contribution, g]);
  const max = Math.max(...models.flatMap((m) => m.lossIfVanishAtTurn), 1);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <Link href="/" className="text-[14px] font-semibold">
        Gbangba
      </Link>
      <h1 className="mt-6 max-w-3xl font-display text-[38px] leading-[1.05] tracking-[-0.02em] sm:text-[46px]">Where the money sits, three ways, on the same ajo.</h1>
      <p className="mt-3 max-w-2xl text-[16px] text-muted">
        On 29 November 2026 the secretary of a ₦1M-a-week traders&apos; group at Arena Market, Lagos reportedly left for the Netherlands with ₦63 million.{" "}
        <a className="underline underline-offset-2" href="https://vanedonline.com/2026/11/29/arena-market-trader-allegedly-flees-to-netherlands-with-%e2%82%a663-million-contribution-money/" target="_blank" rel="noreferrer">
          (report)
        </a>{" "}
        Most ajo failures trace back to one person holding everyone&apos;s money, or to an early collector who stops paying. Here is the arithmetic for each way of running a circle. Move the sliders.
      </p>

      <section className="mt-6 grid gap-4 rounded-[var(--radius-lg)] border border-line bg-card p-5 sm:grid-cols-3">
        <Slider label="Members" value={members} min={3} max={30} step={1} onChange={setMembers} show={String(members)} />
        <Slider label="Each pays per round" value={contribution} min={5_000} max={1_000_000} step={5_000} onChange={setContribution} show={naira(contribution)} />
        <Slider label="Early turns backed by a guarantor (Gbangba)" value={g} min={0} max={members} step={1} onChange={setGuaranteed} show={String(g)} />
      </section>

      <section className="mt-5 grid gap-4 lg:grid-cols-3">
        {models.map((m) => (
          <Model key={m.id} m={m} max={max} contribution={contribution} highlight={m.id === "gbangba"} />
        ))}
      </section>

      <p className="mt-6 max-w-3xl text-[13px] text-muted">
        Model, not measurement: one member vanishes right after collecting at turn k and pays nothing more, so the group loses their remaining (N − k) contributions. &ldquo;Expected&rdquo; averages over a vanisher at a random turn. In Gbangba the first turns go only to members whose guarantor accepted, so a vanisher there is covered; later turns owe less by construction. The arithmetic lives in <span className="font-mono">src/core/compare.ts</span> and its tests pin these numbers.
      </p>
    </main>
  );
}

function Slider({ label, value, min, max, step, onChange, show }: { label: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void; show: string }) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-[14px]">
        <span className="font-medium">{label}</span>
        <span className="font-mono tabular">{show}</span>
      </span>
      <input type="range" className="mt-2 w-full accent-[var(--accent)]" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Model({ m, max, highlight }: { m: ModelResult; max: number; contribution: number; highlight: boolean }) {
  return (
    <article className={cx("rounded-[var(--radius-lg)] border bg-card p-5", highlight ? "border-accent/50" : "border-line")}>
      <h2 className={cx("text-[17px] font-semibold", highlight && "text-accent")}>{m.name}</h2>
      <dl className="mt-4 space-y-3">
        <Row k="Most money with one person, at any moment" v={naira(m.peakCustody)} strong={m.peakCustody > 0} />
        <Row k="Passes through a middle person per cycle" v={nairaCompact(m.throughMiddlePerCycle)} />
        <Row k="Worst loss if a collector vanishes" v={naira(m.worstLoss)} />
        <Row k="Expected loss, one vanisher at a random turn" v={naira(m.expectedLoss)} />
        <Row k="Proof in a dispute" v={m.proof} />
        <Row k="A missed payment is noticed" v={m.noticed} />
      </dl>
      <div className="mt-5">
        <div className="mb-1.5 text-[12px] text-muted">Loss if the collector at turn k vanishes</div>
        <div className="flex h-16 items-end gap-[3px]">
          {m.lossIfVanishAtTurn.map((l, i) => (
            <span
              key={i}
              title={`turn ${i + 1}: ${naira(l)}`}
              className={cx("flex-1 rounded-t-[2px]", l === 0 ? "bg-ok/60" : highlight ? "bg-accent/50" : "bg-ink/25")}
              style={{ height: `${Math.max(3, (l / max) * 100)}%` }}
            />
          ))}
        </div>
      </div>
    </article>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-3 border-b border-line pb-2.5 last:border-0">
      <dt className="text-[14px] text-muted">{k}</dt>
      <dd className={cx("text-right text-[15px] font-medium tabular", strong && "text-bad")}>{v}</dd>
    </div>
  );
}
