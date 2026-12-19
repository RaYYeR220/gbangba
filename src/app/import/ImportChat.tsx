"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Btn, Pill, cx } from "@/components/board/parts";
import { post } from "@/lib/useCircle";
import { naira } from "@/core/format";
import type { ImportIssue, ImportProposal, ImportReport } from "@/core/whatsapp";

interface Result {
  messages: number;
  authors: string[];
  proposal: ImportProposal & { circleName?: string };
  report: ImportReport;
  quotes: Record<string, string>;
}

const ISSUE_TONE: Record<ImportIssue["kind"], "bad" | "warn" | "muted"> = {
  missing: "bad",
  duplicate: "warn",
  amount: "warn",
  unconfirmed: "warn",
  "self-payment": "warn",
  "unknown-member": "muted",
  "bad-round": "muted",
};
const ISSUE_WORD: Record<ImportIssue["kind"], string> = {
  missing: "No record",
  duplicate: "Recorded twice",
  amount: "Wrong amount",
  unconfirmed: "Never confirmed",
  "self-payment": "Paid themself",
  "unknown-member": "Unknown name",
  "bad-round": "No such round",
};

export function ImportChat() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  async function read(t = text) {
    setBusy(true);
    setError(null);
    setRes(null);
    try {
      setRes(await post<Result>("/api/import", { text: t }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the chat.");
    } finally {
      setBusy(false);
    }
  }

  async function sample() {
    const t = await (await fetch("/samples/ajo-chat-sample.txt")).text();
    setText(t);
    await read(t);
  }

  const r = res?.report;
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <Link href="/" className="text-[14px] font-semibold">
        Gbangba
      </Link>
      <h1 className="mt-6 max-w-2xl font-display text-[36px] leading-tight tracking-[-0.02em]">Your ajo already lives in a WhatsApp group. Let Akọ̀wé read it.</h1>
      <p className="mt-2 max-w-2xl text-[16px] text-muted">
        Export the chat (in WhatsApp: group → More → Export chat → Without media) and drop the .txt here. Akọ̀wé reads every &ldquo;I don pay&rdquo;, &ldquo;mo ti san&rdquo; and &ldquo;na tura&rdquo;, then shows who paid whom in every round, and the gaps a notebook hides. The chat is read for this page only; it is not stored.
      </p>

      {!res && (
        <section className="mt-6 rounded-[var(--radius-lg)] border border-line bg-card p-5">
          <input
            ref={file}
            type="file"
            accept=".txt,text/plain"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setText(await f.text());
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Btn kind="secondary" onClick={() => file.current?.click()}>
              Choose the exported .txt
            </Btn>
            <Btn kind="secondary" onClick={sample} busy={busy && !text}>
              Try a sample chat (fictional)
            </Btn>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder="…or paste the chat here"
            className="mt-3 w-full rounded-[var(--radius-md)] border border-line-strong bg-bg/50 p-3 font-mono text-[13px] outline-none focus:border-accent"
          />
          <Btn className="mt-3 w-full sm:w-auto" busy={busy} disabled={text.length < 40} onClick={() => read()}>
            Read the chat
          </Btn>
          {busy && <p className="mt-3 text-[14px] text-muted">Akọ̀wé is reading every message. Long chats take up to a minute.</p>}
          {error && <p className="mt-3 text-[14px] text-bad">{error}</p>}
        </section>
      )}

      {res && r && (
        <div className="mt-6 space-y-5">
          <section className="grid gap-3 sm:grid-cols-4">
            <Stat label="Messages read" value={String(res.messages)} />
            <Stat label="Payments found" value={String(r.counts.claims)} />
            <Stat label="Confirmed by the collector" value={String(r.counts.confirmed)} />
            <Stat label="Problems a notebook hides" value={String(res.report.issues.filter((i) => i.kind !== "unconfirmed").length)} tone="bad" />
          </section>

          <section className="rounded-[var(--radius-lg)] border border-line bg-card p-5">
            <div className="mb-3 text-[15px]">
              {res.proposal.circleName ? <span className="font-semibold">{res.proposal.circleName}: </span> : null}
              {naira(res.proposal.contribution)} {res.proposal.frequency}, {r.members.length} members, {r.rounds} rounds.
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-y-1 text-[14px]">
                <thead>
                  <tr className="text-left text-[12px] uppercase tracking-[0.06em] text-muted">
                    <th className="py-1 pr-3 font-medium">Round · collector</th>
                    {r.members.map((m) => (
                      <th key={m} className="px-2 py-1 text-center font-medium">
                        {m.split(" ")[0]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.matrix.map((row, i) => (
                    <tr key={i}>
                      <td className="whitespace-nowrap py-1 pr-3">
                        <span className="font-mono text-muted">{i + 1}</span> {r.members[i]}
                      </td>
                      {r.members.map((m) => {
                        const cell = row[m];
                        const tone =
                          cell.status === "recipient" ? "bg-ink/[0.04] text-muted" : cell.status === "confirmed" ? "bg-ok-soft text-ok" : cell.status === "claimed" ? "bg-warn-soft text-warn" : "bg-bad-soft text-bad";
                        const word = cell.status === "recipient" ? "collects" : cell.status === "confirmed" ? "✓✓" : cell.status === "claimed" ? "✓" : "—";
                        return (
                          <td key={m} className="px-1 text-center">
                            <span className={cx("inline-flex min-w-14 justify-center rounded-full px-2 py-1 text-[13px]", tone)} title={cell.messages.map((x) => res.quotes[x]).join("\n")}>
                              {word}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[12px] text-muted">✓✓ the collector wrote that it arrived · ✓ only the payer says so · — no message says it was paid</p>
          </section>

          <section className="rounded-[var(--radius-lg)] border border-line bg-card p-5">
            <h2 className="mb-3 text-[17px] font-semibold">What the chat doesn&apos;t add up to</h2>
            <ul className="space-y-2.5">
              {r.issues.map((i, k) => (
                <li key={k} className="flex flex-wrap items-start gap-2 text-[15px]">
                  <Pill tone={ISSUE_TONE[i.kind]}>{ISSUE_WORD[i.kind]}</Pill>
                  <span className="min-w-0 flex-1">
                    {i.detail}
                    {i.message !== undefined && res.quotes[i.message] && <span className="mt-0.5 block text-[13px] text-muted">&ldquo;{res.quotes[i.message]}&rdquo;</span>}
                  </span>
                </li>
              ))}
              {r.issues.length === 0 && <li className="text-muted">Every round adds up.</li>}
            </ul>
          </section>

          <section className="flex flex-wrap items-center gap-3">
            <Link
              href={`/new?${new URLSearchParams({ name: res.proposal.circleName ?? "", contribution: String(res.proposal.contribution), frequency: res.proposal.frequency, size: String(r.members.length) })}`}
              className="inline-flex min-h-12 items-center rounded-full bg-accent px-5 font-medium text-accent-ink"
            >
              Run the next cycle on Gbangba
            </Link>
            <button onClick={() => setRes(null)} className="text-[14px] text-muted underline-offset-2 hover:underline">
              Read another chat
            </button>
          </section>
        </div>
      )}
    </main>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "bad" }) {
  return (
    <div className="rounded-[var(--radius-md)] border border-line bg-card p-4">
      <div className={cx("font-display text-[32px] leading-none tabular", tone === "bad" && "text-bad")}>{value}</div>
      <div className="mt-1 text-[13px] text-muted">{label}</div>
    </div>
  );
}
