"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Btn } from "@/components/board/parts";
import { MemberFields, emptyMember, memberValid, type MemberInput } from "@/components/forms/MemberFields";
import { post } from "@/lib/useCircle";
import { sha256Hex } from "@/core/ledger";
import { naira } from "@/core/format";
import { periodLabel } from "@/core/schedule";

interface Terms {
  name: string;
  contribution: number;
  frequency: "daily" | "weekly" | "monthly";
  size: number;
  joined: number;
  guaranteedSlots: number;
  organiser?: string;
  phase: string;
}

export function JoinCircle({ circleId, invite }: { circleId: string; invite: string }) {
  const router = useRouter();
  const [terms, setTerms] = useState<Terms | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<MemberInput>(emptyMember);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/circles/${circleId}/invite?i=${encodeURIComponent(invite)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? "This invite link is not valid.");
        setTerms(d);
      })
      .catch((e) => setError(e.message));
  }, [circleId, invite]);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ personalToken: string }>(`/api/circles/${circleId}/join`, {
        invite,
        name: me.name.trim(),
        lang: me.lang,
        account: { bankCode: me.bankCode, accountNumber: me.accountNumber, accountName: me.accountName.trim() },
        wordHash: sha256Hex(`gbangba-draw:${me.word.trim().toLowerCase()}`),
      });
      localStorage.setItem(`gb:link:${circleId}`, `${location.origin}/c/${circleId}/k/${r.personalToken}`);
      router.push(`/c/${circleId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join.");
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <Link href="/" className="text-[14px] font-semibold">
        Gbangba
      </Link>
      {!terms && !error && <p className="mt-10 text-muted">Opening the invite…</p>}
      {error && !terms && <p className="mt-10 text-[17px] text-bad">{error}</p>}
      {terms && (
        <>
          <h1 className="mt-6 font-display text-[34px] leading-tight tracking-[-0.02em]">Join &ldquo;{terms.name}&rdquo;</h1>
          <p className="mt-2 text-[16px] text-muted">
            {terms.organiser} invited you. {naira(terms.contribution)} a {periodLabel(terms.frequency)}, {terms.size} members ({terms.joined} joined). On your turn you collect {naira(terms.contribution * (terms.size - 1))}, paid straight into your own account by each member.
          </p>
          {terms.phase !== "gathering" ? (
            <p className="mt-6 text-[16px] text-bad">This circle is already locked; nobody can join now.</p>
          ) : (
            <>
              <section className="mt-6 rounded-[var(--radius-lg)] border border-line bg-card p-5">
                <MemberFields value={me} onChange={setMe} />
              </section>
              {error && <p className="mt-4 text-[15px] text-bad">{error}</p>}
              <Btn className="mt-6 w-full" busy={busy} disabled={!memberValid(me)} onClick={join}>
                Join the circle
              </Btn>
            </>
          )}
        </>
      )}
    </main>
  );
}
