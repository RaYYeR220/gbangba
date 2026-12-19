"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Btn } from "@/components/board/parts";
import { Field, MemberFields, emptyMember, inputCls, memberValid, type MemberInput } from "@/components/forms/MemberFields";
import { post } from "@/lib/useCircle";
import { sha256Hex } from "@/core/ledger";
import { naira } from "@/core/format";

function nextSaturday() {
  const d = new Date(Date.now() + 3600_000);
  d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7 || 7));
  return d.toISOString().slice(0, 10);
}

export function NewCircle({ preset }: { preset: { name?: string; contribution?: string; frequency?: string; size?: string } }) {
  const router = useRouter();
  const [name, setName] = useState(preset.name ?? "");
  const [contribution, setContribution] = useState(preset.contribution ?? "20000");
  const [frequency, setFrequency] = useState(preset.frequency ?? "weekly");
  const [size, setSize] = useState(preset.size ?? "10");
  const [startDate, setStartDate] = useState(nextSaturday());
  const [grace, setGrace] = useState("24");
  const [guaranteed, setGuaranteed] = useState("3");
  const [me, setMe] = useState<MemberInput>(emptyMember);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const n = Number(size) || 0;
  const c = Number(contribution) || 0;
  const valid = name.trim().length >= 3 && c >= 100 && n >= 2 && n <= 60 && Number(guaranteed) <= n && memberValid(me);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ id: string; invite: string; personalToken: string }>("/api/circles", {
        config: { name: name.trim(), contribution: c, frequency, startDate, size: n, graceHours: Number(grace), guaranteedSlots: Number(guaranteed) },
        organiser: {
          name: me.name.trim(),
          lang: me.lang,
          account: { bankCode: me.bankCode, accountNumber: me.accountNumber, accountName: me.accountName.trim() },
          wordHash: sha256Hex(`gbangba-draw:${me.word.trim().toLowerCase()}`),
        },
      });
      localStorage.setItem(`gb:invite:${r.id}`, r.invite);
      localStorage.setItem(`gb:link:${r.id}`, `${location.origin}/c/${r.id}/k/${r.personalToken}`);
      router.push(`/c/${r.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the circle.");
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <Link href="/" className="text-[14px] font-semibold">
        Gbangba
      </Link>
      <h1 className="mt-6 font-display text-[36px] leading-tight tracking-[-0.02em]">Start an ajo where nobody holds the pot</h1>
      <p className="mt-2 text-[16px] text-muted">
        You organise; you never collect for anyone. Each round, members pay that round&apos;s collector straight into their own account, and both sides tick it.
      </p>

      <section className="mt-8 grid gap-4 rounded-[var(--radius-lg)] border border-line bg-card p-5">
        <h2 className="text-[17px] font-semibold">The circle</h2>
        <Field label="Name">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Oja-Oba Traders Ajo" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Each member pays (₦)">
            <input className={`${inputCls} tabular`} inputMode="numeric" value={contribution} onChange={(e) => setContribution(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field label="How often">
            <select className={inputCls} value={frequency} onChange={(e) => setFrequency(e.target.value)}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </Field>
          <Field label="Members">
            <input className={`${inputCls} tabular`} inputMode="numeric" value={size} onChange={(e) => setSize(e.target.value.replace(/\D/g, ""))} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="First due date">
            <input type="date" className={inputCls} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="Grace (hours)">
            <input className={`${inputCls} tabular`} inputMode="numeric" value={grace} onChange={(e) => setGrace(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field label="Turns needing a guarantor">
            <input className={`${inputCls} tabular`} inputMode="numeric" value={guaranteed} onChange={(e) => setGuaranteed(e.target.value.replace(/\D/g, ""))} />
          </Field>
        </div>
        {c > 0 && n >= 2 && (
          <p className="text-[14px] text-muted">
            Each collector receives {naira(c * (n - 1))} from the others on their turn. The first {Math.min(Number(guaranteed) || 0, n)} turns go to members whose guarantor has accepted, so an early collector who stops paying is covered.
          </p>
        )}
      </section>

      <section className="mt-5 rounded-[var(--radius-lg)] border border-line bg-card p-5">
        <h2 className="mb-4 text-[17px] font-semibold">You, the organiser</h2>
        <MemberFields value={me} onChange={setMe} />
      </section>

      {error && <p className="mt-4 text-[15px] text-bad">{error}</p>}
      <Btn className="mt-6 w-full" busy={busy} disabled={!valid} onClick={create}>
        Create the circle
      </Btn>
      <p className="mt-3 text-center text-[13px] text-muted">Next you get an invite link to share in your WhatsApp group.</p>
    </main>
  );
}
