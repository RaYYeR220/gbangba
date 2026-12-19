"use client";

import { useState } from "react";
import { Btn, Pill, Sheet } from "./parts";
import { post } from "@/lib/useCircle";
import { naira } from "@/core/format";

interface Reading {
  direction: "credit" | "debit" | "unknown";
  amount?: number;
  senderName?: string;
  bank?: string;
  at?: string;
  disagreements: string[];
}

interface Match {
  payerId: string;
  name: string;
  status: string;
  nameScore: number;
  amountOk: boolean;
}

export function AlertSheet({
  open,
  onClose,
  circleId,
  round,
  sample,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  circleId: string;
  round: number;
  sample?: string;
  onDone: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ reading: Reading; matches: Match[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function read() {
    setBusy(true);
    setError(null);
    setRes(null);
    try {
      setRes(await post(`/api/circles/${circleId}/alert`, { text, round }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the alert.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm(m: Match) {
    setBusy(true);
    try {
      await post(`/api/circles/${circleId}/confirm`, {
        round,
        payerId: m.payerId,
        via: "alert",
        alert: { amount: res?.reading.amount, senderName: res?.reading.senderName, at: res?.reading.at },
      });
      onDone();
      onClose();
      setText("");
      setRes(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not confirm.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Read a bank alert">
      <p className="mb-3 text-[15px] text-muted">
        Paste the credit SMS, email or app notification you got. Akọ̀wé reads it, and a second offline reader checks the amount; then you decide whose payment it is.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        placeholder={"Acct: 00******10\nAmt: NGN20,000.00 CR\nDesc: TRF FROM …"}
        className="w-full rounded-[var(--radius-md)] border border-line-strong bg-bg/50 p-3 font-mono text-[14px] outline-none focus:border-accent"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        {sample && (
          <button onClick={() => setText(sample)} className="rounded-full border border-dashed border-line-strong px-3 py-1.5 text-[13px] hover:bg-ink/[0.04]">
            Use a sample alert (demo)
          </button>
        )}
      </div>
      <Btn className="mt-3 w-full" busy={busy && !res} disabled={text.trim().length < 10} onClick={read}>
        Read it
      </Btn>
      {error && <p className="mt-3 text-[14px] text-bad">{error}</p>}
      {res && (
        <div className="mt-4 space-y-3">
          <div className="rounded-[var(--radius-md)] border border-line p-3 text-[14px]">
            <div className="mb-1 flex flex-wrap gap-2">
              <Pill tone={res.reading.direction === "credit" ? "ok" : "bad"}>{res.reading.direction === "credit" ? "Money in" : res.reading.direction === "debit" ? "Money out: not a payment to you" : "Unclear"}</Pill>
              {res.reading.disagreements.length > 0 && <Pill tone="warn">Readers disagree</Pill>}
            </div>
            <div>
              {res.reading.amount !== undefined ? naira(res.reading.amount) : "No amount"} from <span className="font-medium">{res.reading.senderName ?? "unknown sender"}</span>
              {res.reading.bank ? ` · ${res.reading.bank}` : ""}
              {res.reading.at ? ` · ${res.reading.at.replace("T", " ")}` : ""}
            </div>
            {res.reading.disagreements.map((d) => (
              <div key={d} className="mt-1 text-warn">
                {d}
              </div>
            ))}
          </div>
          {res.reading.direction === "credit" && res.matches.length === 0 && <p className="text-[14px] text-muted">No member who still owes this round matches that name.</p>}
          {res.reading.direction === "credit" &&
            res.matches.map((m) => (
              <Btn key={m.payerId} className="w-full" busy={busy} disabled={!m.amountOk} onClick={() => confirm(m)}>
                {m.amountOk ? `${m.name}'s money arrived ✓✓` : `${m.name}: amount does not match`}
              </Btn>
            ))}
        </div>
      )}
    </Sheet>
  );
}
