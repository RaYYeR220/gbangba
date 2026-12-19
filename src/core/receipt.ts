import { institutionByName, parseSessionId } from "./banks";
import type { BankAccount, Check, ReceiptFields, ReceiptSummary } from "./types";

export interface ReceiptExpectation {
  amount: number;
  recipient: BankAccount;
  /** the round's collection window, ISO */
  opensAt: string;
  nowIso: string;
  usedSessionIds: ReadonlySet<string>;
}

const words = (s: string) =>
  s
    .toUpperCase()
    .replace(/[^A-Z ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1);

/** Share of the recipient's account-name words that appear on the receipt (order-free). */
export function nameOverlap(onReceipt: string, accountName: string): number {
  const a = new Set(words(onReceipt));
  const b = words(accountName);
  if (b.length === 0) return 0;
  return b.filter((w) => a.has(w)).length / b.length;
}

/** "******6789", "0123***789" or a full number vs the real account: visible digits must agree. */
export function accountDigitsMatch(onReceipt: string, accountNumber: string): boolean | null {
  const shown = onReceipt.replace(/[^0-9*xX•]/g, "").replace(/[xX•]/g, "*");
  const visible = shown.replace(/\*/g, "");
  if (visible.length < 3) return null;
  if (shown.length === 10) {
    for (let i = 0; i < 10; i++) if (shown[i] !== "*" && shown[i] !== accountNumber[i]) return false;
    return true;
  }
  // masked with a different length: compare the trailing visible digits
  const tail = shown.split("*").pop() ?? "";
  if (tail.length >= 3) return accountNumber.endsWith(tail);
  return null;
}

/** Lagos local "YYYY-MM-DDTHH:MM[:SS]" to epoch ms. */
function lagosLocalToMs(local: string): number | null {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  return Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s ?? 0)) - 3600_000;
}

const pass = (id: string, label: string, detail: string): Check => ({ id, label, result: "pass", detail });
const fail = (id: string, label: string, detail: string): Check => ({ id, label, result: "fail", detail });
const unknown = (id: string, label: string, detail: string): Check => ({ id, label, result: "unknown", detail });

const naira = (n: number) => "₦" + n.toLocaleString("en-NG", { maximumFractionDigits: 2 });

/**
 * Consistency checks on what a transfer receipt says. A receipt can still be
 * forged well; that is why the recipient's own confirmation is what settles a
 * payment. These checks catch the common fakes: wrong account, wrong amount,
 * an old receipt reused, or a doctored date that no longer fits its session ID.
 */
export function checkReceipt(f: ReceiptFields, x: ReceiptExpectation): Omit<ReceiptSummary, "imageSha256"> {
  const checks: Check[] = [];

  if (f.amount === undefined) checks.push(unknown("amount", "Amount", "No amount found on the receipt."));
  else if (Math.abs(f.amount - x.amount) < 0.01) checks.push(pass("amount", "Amount", `${naira(f.amount)}, as expected.`));
  else checks.push(fail("amount", "Amount", `Receipt says ${naira(f.amount)}; this round expects ${naira(x.amount)}.`));

  if (f.status === undefined) checks.push(unknown("status", "Status", "No transfer status on the receipt."));
  else if (/success|successful|completed|approved|paid/i.test(f.status)) checks.push(pass("status", "Status", f.status));
  else checks.push(fail("status", "Status", `Status reads "${f.status}".`));

  if (!f.beneficiaryAccount) checks.push(unknown("account", "Paid into", "No beneficiary account number on the receipt."));
  else {
    const ok = accountDigitsMatch(f.beneficiaryAccount, x.recipient.accountNumber);
    if (ok === true) checks.push(pass("account", "Paid into", `${f.beneficiaryAccount} matches the recipient's account.`));
    else if (ok === false) checks.push(fail("account", "Paid into", `${f.beneficiaryAccount} is not the recipient's account (…${x.recipient.accountNumber.slice(-4)}).`));
    else checks.push(unknown("account", "Paid into", "Too few account digits are visible to compare."));
  }

  if (!f.beneficiaryName) checks.push(unknown("name", "Account name", "No beneficiary name on the receipt."));
  else {
    const overlap = nameOverlap(f.beneficiaryName, x.recipient.accountName);
    if (overlap >= 0.5) checks.push(pass("name", "Account name", `${f.beneficiaryName} matches ${x.recipient.accountName}.`));
    else checks.push(fail("name", "Account name", `${f.beneficiaryName} is not ${x.recipient.accountName}.`));
  }

  if (f.beneficiaryBank) {
    const inst = institutionByName(f.beneficiaryBank);
    if (!inst) checks.push(unknown("bank", "Bank", `Could not identify "${f.beneficiaryBank}".`));
    else if (inst.code === x.recipient.bankCode) checks.push(pass("bank", "Bank", `${inst.name}, the recipient's bank.`));
    else checks.push(fail("bank", "Bank", `Sent to ${inst.name}; the recipient banks with ${x.recipient.bankName}.`));
  }

  const receiptMs = f.dateTime ? lagosLocalToMs(f.dateTime) : null;
  if (receiptMs === null) checks.push(unknown("date", "Date", "No readable date on the receipt."));
  else if (receiptMs > new Date(x.nowIso).getTime() + 5 * 60_000) checks.push(fail("date", "Date", "The receipt is dated in the future."));
  else if (receiptMs < new Date(x.opensAt).getTime()) checks.push(fail("date", "Date", "The receipt is older than this round."));
  else checks.push(pass("date", "Date", "Inside this round's window."));

  const sid = f.sessionId?.replace(/\s+/g, "");
  if (!sid) checks.push(unknown("session", "Session ID", "No NIP session ID on the receipt."));
  else {
    const parts = parseSessionId(sid);
    if (!parts) checks.push(fail("session", "Session ID", "Not a valid 30-digit NIP session ID."));
    else {
      checks.push(pass("session", "Session ID", `Valid format, issued by ${parts.institution?.name ?? `institution ${parts.institutionCode}`}.`));
      if (x.usedSessionIds.has(sid)) checks.push(fail("reuse", "Not reused", "This session ID was already used for another payment in this circle."));
      else checks.push(pass("reuse", "Not reused", "First time this transfer is shown in this circle."));

      const encoded = lagosLocalToMs(parts.localTime);
      if (receiptMs !== null && encoded !== null) {
        const drift = Math.abs(encoded - receiptMs) / 60_000;
        if (drift <= 15) checks.push(pass("session-time", "Time inside the ID", `The ID's time and the printed time agree (${Math.round(drift)} min apart).`));
        else checks.push(fail("session-time", "Time inside the ID", `The ID says ${parts.localTime.replace("T", " ")}, the receipt says ${f.dateTime!.replace("T", " ")}.`));
      }
      if (f.senderBank && parts.institution) {
        const sender = institutionByName(f.senderBank);
        if (sender && sender.code !== parts.institution.code) {
          checks.push(fail("session-bank", "Sending bank", `The receipt says ${sender.name}, the session ID was issued by ${parts.institution.name}.`));
        } else if (sender) {
          checks.push(pass("session-bank", "Sending bank", `${sender.name} issued this session ID.`));
        }
      }
    }
  }

  const failed = checks.some((c) => c.result === "fail");
  const core = ["amount", "account"].every((id) => checks.find((c) => c.id === id)?.result === "pass");
  const verdict = failed ? "suspicious" : core ? "consistent" : "incomplete";
  return { fields: f, checks, verdict };
}
