"use client";

import { INSTITUTIONS } from "@/core/banks";
import { LANGS, type Lang } from "@/core/types";

export interface MemberInput {
  name: string;
  lang: Lang;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  word: string;
}

export const emptyMember: MemberInput = { name: "", lang: "en", bankCode: "", accountNumber: "", accountName: "", word: "" };

export const memberValid = (m: MemberInput) =>
  m.name.trim().length >= 2 && !!m.bankCode && /^\d{10}$/.test(m.accountNumber) && m.accountName.trim().length >= 3 && m.word.trim().length >= 3;

const sortedBanks = [...INSTITUTIONS].sort((a, b) => a.name.localeCompare(b.name));

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[14px] font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[13px] text-muted">{hint}</span>}
    </label>
  );
}

export const inputCls = "min-h-12 w-full rounded-[var(--radius-sm)] border border-line-strong bg-card px-3 text-[16px] outline-none focus:border-accent";

export function MemberFields({ value, onChange }: { value: MemberInput; onChange: (m: MemberInput) => void }) {
  const set = (k: keyof MemberInput, v: string) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-4">
      <Field label="Your name">
        <input className={inputCls} value={value.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" />
      </Field>
      <Field label="Language Akọ̀wé speaks with you">
        <select className={inputCls} value={value.lang} onChange={(e) => set("lang", e.target.value)}>
          {LANGS.map((l) => (
            <option key={l.code} value={l.code}>
              {l.native}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Bank you collect into">
          <select className={inputCls} value={value.bankCode} onChange={(e) => set("bankCode", e.target.value)}>
            <option value="">Choose…</option>
            {sortedBanks.map((b) => (
              <option key={b.code} value={b.code}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Account number" hint="10 digits. On your turn, everyone pays into this account directly.">
          <input
            className={`${inputCls} font-mono tracking-wider`}
            inputMode="numeric"
            maxLength={10}
            value={value.accountNumber}
            onChange={(e) => set("accountNumber", e.target.value.replace(/\D/g, ""))}
          />
        </Field>
      </div>
      <Field label="Account name" hint="Exactly as your bank shows it. Receipts are checked against it.">
        <input className={inputCls} value={value.accountName} onChange={(e) => set("accountName", e.target.value.toUpperCase())} />
      </Field>
      <Field label="A secret word for the draw" hint="It mixes into the random order. Only its fingerprint leaves this phone; keep the word to check the draw later.">
        <input className={inputCls} value={value.word} onChange={(e) => set("word", e.target.value)} autoComplete="off" />
      </Field>
    </div>
  );
}
