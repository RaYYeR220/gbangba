export type Lang = "en" | "pcm" | "yo" | "ha" | "ig";
export type Frequency = "daily" | "weekly" | "monthly";

export const LANGS: { code: Lang; name: string; native: string }[] = [
  { code: "en", name: "English", native: "English" },
  { code: "pcm", name: "Pidgin", native: "Naijá" },
  { code: "yo", name: "Yoruba", native: "Yorùbá" },
  { code: "ha", name: "Hausa", native: "Hausa" },
  { code: "ig", name: "Igbo", native: "Igbo" },
];

export interface BankAccount {
  /** six-digit NIP institution code */
  bankCode: string;
  bankName: string;
  /** ten-digit NUBAN */
  accountNumber: string;
  accountName: string;
}

export interface CircleConfig {
  name: string;
  /** naira per member per round */
  contribution: number;
  frequency: Frequency;
  /** first due date, YYYY-MM-DD (Lagos time) */
  startDate: string;
  size: number;
  /** hours after the due time before a payment counts as late */
  graceHours: number;
  /** how many of the earliest turns need an accepted guarantor */
  guaranteedSlots: number;
}

export interface Beacon {
  chain: string;
  round: number;
}

export interface BeaconValue extends Beacon {
  randomness: string;
  signature: string;
}

/** What a receipt check left behind. The image itself is never stored. */
export interface ReceiptSummary {
  imageSha256?: string;
  fields: ReceiptFields;
  verdict: "consistent" | "suspicious" | "incomplete";
  checks: Check[];
}

export interface ReceiptFields {
  amount?: number;
  status?: string;
  /** ISO local date-time as printed on the receipt, e.g. 2026-12-19T09:14 */
  dateTime?: string;
  senderName?: string;
  senderBank?: string;
  beneficiaryName?: string;
  beneficiaryBank?: string;
  /** digits as printed, masked digits kept as "*" */
  beneficiaryAccount?: string;
  sessionId?: string;
  reference?: string;
  narration?: string;
}

export interface Check {
  id: string;
  label: string;
  result: "pass" | "fail" | "unknown";
  detail: string;
}

export interface EventMap {
  "circle.created": {
    config: CircleConfig;
    organiser: { memberId: string; name: string };
    demo?: boolean;
  };
  "member.joined": {
    memberId: string;
    name: string;
    lang: Lang;
    account: BankAccount;
    /** sha256 of the member's secret draw word; the word itself never leaves their phone */
    wordHash: string;
    phoneLast4?: string;
  };
  "guarantor.named": {
    memberId: string;
    guarantorName: string;
    relation: string;
    phoneLast4?: string;
  };
  "guarantor.accepted": { memberId: string; guarantorName: string };
  "circle.locked": { memberIds: string[]; beacon: Beacon };
  "draw.completed": { beacon: BeaconValue; seed: string; order: string[] };
  "payment.claimed": {
    round: number;
    payerId: string;
    amount: number;
    paidBy?: "self" | "guarantor";
    sessionId?: string;
    receipt?: ReceiptSummary;
    note?: string;
    source?: "app" | "import";
  };
  "payment.confirmed": {
    round: number;
    payerId: string;
    via: "recipient" | "alert" | "import";
    alert?: { amount?: number; senderName?: string; at?: string };
  };
  "payment.disputed": { round: number; payerId: string; reason: string };
  "guarantor.called": { round: number; memberId: string };
  "history.imported": {
    source: "whatsapp";
    messages: number;
    payments: number;
    issues: number;
  };
}

export type EventType = keyof EventMap;

export interface LedgerEvent<T extends EventType = EventType> {
  seq: number;
  type: T;
  data: EventMap[T];
  /** member id, "system" or "akowe" */
  actor: string;
  at: string;
  prevHash: string;
  hash: string;
}

export type AnyEvent = { [K in EventType]: LedgerEvent<K> }[EventType];
