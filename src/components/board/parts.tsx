"use client";

import { useEffect, useRef, useState } from "react";
import { fingerprint } from "@/core/ledger";
import { initials, naira } from "@/core/format";
import type { PaymentView } from "@/core/state";

export function cx(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(" ");
}

export function Avatar({ name, size = 36, tone = "neutral" }: { name: string; size?: number; tone?: "neutral" | "accent" | "warn" | "bad" | "ok" }) {
  const tones = {
    neutral: "bg-ink/[0.06] text-ink",
    accent: "bg-accent text-accent-ink",
    ok: "bg-ok-soft text-ok",
    warn: "bg-warn-soft text-warn",
    bad: "bg-bad-soft text-bad",
  };
  return (
    <span
      aria-hidden
      className={cx("inline-flex shrink-0 items-center justify-center rounded-full font-medium", tones[tone])}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials(name)}
    </span>
  );
}

/** ✓ = the payer says they paid. ✓✓ = the collector says it arrived. */
export function Ticks({ status, size = 16 }: { status: PaymentView["status"]; size?: number }) {
  const one = status === "claimed" || status === "confirmed" || status === "disputed";
  const two = status === "confirmed";
  const colour = status === "confirmed" ? "text-ok" : status === "disputed" ? "text-bad" : status === "claimed" ? "text-warn" : "text-muted/40";
  return (
    <svg width={size * 1.55} height={size} viewBox="0 0 31 20" aria-hidden className={colour}>
      <path d="M2 11 L7.5 16 L17 4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" opacity={one ? 1 : 0.35} />
      <path d="M13 15 L14.5 16 L24 4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" opacity={two ? 1 : one ? 0.18 : 0.12} />
    </svg>
  );
}

export function statusLabel(p: PaymentView, recipientFirst: string) {
  if (p.status === "confirmed") return p.paidBy === "guarantor" ? "arrived · paid by guarantor" : "arrived";
  if (p.status === "claimed") return p.late ? `paid · ${recipientFirst} hasn't confirmed (late)` : `paid · waiting for ${recipientFirst}`;
  if (p.status === "disputed") return `${recipientFirst}: not arrived`;
  return p.late ? "not paid · late" : "not paid yet";
}

export function Pill({ tone, children }: { tone: "ok" | "warn" | "bad" | "muted" | "accent"; children: React.ReactNode }) {
  const t = {
    ok: "bg-ok-soft text-ok",
    warn: "bg-warn-soft text-warn",
    bad: "bg-bad-soft text-bad",
    muted: "bg-ink/[0.05] text-muted",
    accent: "bg-accent-soft text-accent",
  }[tone];
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] font-medium", t)}>{children}</span>;
}

/** Only the characters that changed roll, so a new entry is visible at a glance. */
export function RollingText({ text, className }: { text: string; className?: string }) {
  const prev = useRef(text);
  const [old, setOld] = useState(text);
  useEffect(() => {
    if (prev.current !== text) {
      setOld(prev.current);
      prev.current = text;
      const t = setTimeout(() => setOld(text), 700);
      return () => clearTimeout(t);
    }
  }, [text]);
  return (
    <span className={cx("inline-flex", className)} aria-label={text}>
      {text.split("").map((ch, i) => {
        const changed = old[i] !== ch;
        return (
          <span key={i + ch} aria-hidden className={changed ? "rise text-accent" : undefined}>
            {ch}
          </span>
        );
      })}
    </span>
  );
}

export function FingerprintChip({ hash, state }: { hash: string; state: "match" | "new" | "rewritten" | "broken" | "unknown" }) {
  const tone =
    state === "rewritten" || state === "broken"
      ? "border-bad/40 bg-bad-soft text-bad"
      : state === "match"
        ? "border-line bg-card text-ink"
        : "border-line bg-card text-ink";
  const note =
    state === "broken" ? "broken: an entry doesn't match its seal" : state === "rewritten" ? "changed since this phone last looked" : state === "match" ? "matches this phone ✓" : "saved on this phone";
  return (
    <span className={cx("inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[13px]", tone)}>
      <span className="text-muted">record</span>
      <RollingText text={fingerprint(hash)} className="font-mono text-[13px]" />
      <span className={state === "rewritten" || state === "broken" ? "font-medium" : "text-muted"}>· {note}</span>
    </span>
  );
}

export function MiddleMeter({ paidDirect }: { paidDirect: number }) {
  return (
    <div>
      <div className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">Held in the middle</div>
      <div className="mt-1 font-display text-[40px] leading-none tracking-[-0.02em] tabular">{naira(0)}</div>
      <div className="mt-2 text-[14px] leading-snug text-muted">
        {naira(paidDirect)} paid member to member so far. Nobody, Gbangba included, ever receives the money.
      </div>
    </div>
  );
}

export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {
          /* clipboard blocked */
        }
      }}
      className={cx("rounded-full border border-line-strong px-3.5 py-2 text-[14px] font-medium hover:bg-ink/[0.04]", className)}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

export function Btn({
  children,
  onClick,
  kind = "primary",
  disabled,
  busy,
  className,
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  kind?: "primary" | "secondary" | "danger" | "ghost";
  disabled?: boolean;
  busy?: boolean;
  className?: string;
  type?: "button" | "submit";
}) {
  const k = {
    primary: "bg-accent text-accent-ink hover:opacity-90",
    secondary: "border border-line-strong bg-card text-ink hover:bg-ink/[0.03]",
    danger: "border border-bad/40 text-bad hover:bg-bad-soft",
    ghost: "text-ink hover:bg-ink/[0.05]",
  }[kind];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      className={cx("inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-medium transition disabled:opacity-50", k, className)}
    >
      {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal aria-label={title}>
      <button aria-label="Close" className="absolute inset-0 bg-ink/30" onClick={onClose} />
      <div className="sheet-in relative max-h-[92svh] w-full max-w-lg overflow-y-auto rounded-t-[var(--radius-lg)] bg-card p-5 shadow-[0_-1px_0_var(--line)] sm:rounded-[var(--radius-lg)]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[18px] font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-full px-3 py-1.5 text-[14px] text-muted hover:bg-ink/[0.05]">
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
