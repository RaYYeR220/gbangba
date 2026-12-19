"use client";

import { useRef, useState } from "react";
import { Btn, Pill, Sheet, cx } from "./parts";
import { post } from "@/lib/useCircle";
import { naira } from "@/core/format";
import type { ReceiptSummary } from "@/core/types";

export interface SampleKind {
  kind: string;
  label: string;
  expect: string;
}

const verdictTone = { consistent: "ok", suspicious: "bad", incomplete: "warn" } as const;
const verdictWord = {
  consistent: "Receipt checks pass",
  suspicious: "This receipt doesn't add up",
  incomplete: "Couldn't read enough of this receipt",
} as const;

export function ReceiptChecks({ summary }: { summary: ReceiptSummary }) {
  return (
    <div className="rounded-[var(--radius-md)] border border-line bg-bg/60 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <Pill tone={verdictTone[summary.verdict]}>{verdictWord[summary.verdict]}</Pill>
        {summary.fields.sessionId && <span className="truncate font-mono text-[12px] text-muted">{summary.fields.sessionId}</span>}
      </div>
      <ul className="space-y-1.5">
        {summary.checks.map((c) => (
          <li key={c.id} className="flex gap-2 text-[14px] leading-snug">
            <span
              aria-label={c.result}
              className={cx("mt-0.5 w-4 shrink-0 text-center font-semibold", c.result === "pass" ? "text-ok" : c.result === "fail" ? "text-bad" : "text-muted")}
            >
              {c.result === "pass" ? "✓" : c.result === "fail" ? "✕" : "?"}
            </span>
            <span>
              <span className="font-medium">{c.label}.</span> <span className="text-muted">{c.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PaySheet({
  open,
  onClose,
  circleId,
  round,
  amount,
  recipientName,
  samples,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  circleId: string;
  round: number;
  amount: number;
  recipientName: string;
  samples?: SampleKind[];
  onDone: () => void;
}) {
  const [reading, setReading] = useState<string | null>(null);
  const [check, setCheck] = useState<{ checkId: string; summary: ReceiptSummary } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const reset = () => {
    setCheck(null);
    setError(null);
    setReading(null);
  };

  async function read(form: FormData, label: string) {
    reset();
    setReading(label);
    try {
      form.set("round", String(round));
      setCheck(await post(`/api/circles/${circleId}/receipt`, form));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the receipt.");
    } finally {
      setReading(null);
    }
  }

  async function markPaid(withReceipt: boolean) {
    setBusy(true);
    setError(null);
    try {
      await post(`/api/circles/${circleId}/pay`, { round, receiptCheckId: withReceipt ? check?.checkId : undefined });
      onDone();
      onClose();
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not record the payment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={`You paid ${recipientName.split(" ")[0]} ${naira(amount)}?`}>
      <p className="mb-4 text-[15px] text-muted">
        Marking it adds your tick (✓). {recipientName.split(" ")[0]} adds the second tick (✓✓) when the money shows in their account. A receipt is optional; if you add one, Akọ̀wé reads it and checks it against this round before it goes on the record.
      </p>

      <div className="space-y-2">
        <input
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const fd = new FormData();
            fd.set("image", f);
            void read(fd, "Reading your receipt…");
            e.target.value = "";
          }}
        />
        <Btn kind="secondary" className="w-full" onClick={() => file.current?.click()} disabled={!!reading}>
          Add a receipt screenshot
        </Btn>
        {samples && (
          <div className="rounded-[var(--radius-md)] border border-dashed border-line-strong p-3">
            <div className="mb-2 text-[13px] text-muted">Demo group: try a sample receipt (unbranded, watermarked)</div>
            <div className="flex flex-wrap gap-2">
              {samples.map((s) => (
                <button
                  key={s.kind}
                  disabled={!!reading}
                  onClick={() => {
                    const fd = new FormData();
                    fd.set("sample", s.kind);
                    void read(fd, `Reading "${s.label.toLowerCase()}"…`);
                  }}
                  className="rounded-full border border-line-strong px-3 py-1.5 text-left text-[13px] hover:bg-ink/[0.04] disabled:opacity-50"
                  title={`Expected: ${s.expect}`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {reading && (
        <div className="mt-4 flex items-center gap-2 text-[14px] text-muted" role="status">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
          {reading}
        </div>
      )}
      {check && (
        <div className="mt-4">
          <ReceiptChecks summary={check.summary} />
        </div>
      )}
      {error && <p className="mt-3 text-[14px] text-bad">{error}</p>}

      <div className="mt-5 grid gap-2">
        {check && check.summary.verdict !== "suspicious" && (
          <Btn busy={busy} onClick={() => markPaid(true)}>
            Mark as paid, with this receipt
          </Btn>
        )}
        {check?.summary.verdict === "suspicious" && (
          <p className="text-[14px] text-bad">This receipt can&apos;t be attached. You can still mark your payment; {recipientName.split(" ")[0]} decides when it arrives.</p>
        )}
        <Btn kind={check && check.summary.verdict !== "suspicious" ? "secondary" : "primary"} busy={busy} onClick={() => markPaid(false)}>
          Mark as paid{check ? " without a receipt" : ""}
        </Btn>
      </div>
    </Sheet>
  );
}
