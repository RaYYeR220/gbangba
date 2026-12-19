import { institutionByName } from "./banks";

export interface ParsedAlert {
  direction: "credit" | "debit" | "unknown";
  amount?: number;
  senderName?: string;
  bank?: string;
  /** Lagos local YYYY-MM-DDTHH:MM when readable */
  at?: string;
  accountTail?: string;
}

const MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

function amountFrom(text: string): number | undefined {
  // prefer an amount sitting next to a credit marker, else the first currency amount
  const near =
    text.match(/(?:amt|amount|credit|cr amt|received)\s*[:\-]?\s*(?:NGN|N|₦)?\s?([\d,]+(?:\.\d{1,2})?)/i) ??
    text.match(/(?:NGN|₦)\s?([\d,]+(?:\.\d{1,2})?)/i);
  if (!near) return undefined;
  const n = Number(near[1].replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function dateFrom(text: string): string | undefined {
  let m = text.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4].padStart(2, "0")}:${m[5]}`;
  m = text.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})[ :,]+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)?/i);
  if (m) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    let hour = Number(m[4]);
    if (m[6]?.toUpperCase() === "PM" && hour < 12) hour += 12;
    if (m[6]?.toUpperCase() === "AM" && hour === 12) hour = 0;
    return `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}T${String(hour).padStart(2, "0")}:${m[5]}`;
  }
  m = text.match(/(\d{1,2})[- ]([A-Za-z]{3})[a-z]*[- ,]+(\d{4})[ ,]+(\d{1,2}):(\d{2})/);
  if (m && MONTHS[m[2].toLowerCase()]) {
    return `${m[3]}-${MONTHS[m[2].toLowerCase()]}-${m[1].padStart(2, "0")}T${m[4].padStart(2, "0")}:${m[5]}`;
  }
  return undefined;
}

function senderFrom(text: string): string | undefined {
  const patterns = [
    /(?:received|credit(?:ed)?)[^\n]*?\bfrom\s+([A-Z][A-Za-z.'\- ]{2,48}?)(?=\s*(?:\n|,|\.|\/|ref|via|on\b|at\b|desc|$))/i,
    /\b(?:TRF|TRANSFER|NIP)\s*(?:FROM|FRM|\/)\s*:?\s*([A-Z][A-Z.'\- ]{2,48}?)(?=\s*(?:\n|\/|-|ref|to\b|$))/i,
    /\bfrom\s+([A-Z][A-Z.'\- ]{2,48}?)(?=\s*(?:\n|,|\.|\/|ref|$))/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[1].trim().replace(/\s+/g, " ");
  }
  return undefined;
}

/**
 * Read a bank credit alert (SMS, email or app notification). Deterministic and
 * offline: it is the cross-check for the model's reading, and the fallback when
 * the model is unavailable.
 */
export function parseAlert(text: string): ParsedAlert {
  const t = text.replace(/\u00a0/g, " ");
  const credit = /\bCR\b|credit|received|inflow|deposit/i.test(t);
  const debit = /\bDR\b|debit|withdraw|sent to|transfer to/i.test(t);
  const tail = t.match(/(?:acct|acc|account|a\/c)[^\d*xX]{0,6}([\d*xX]{3,}?)(\d{3,4})\b/i);
  return {
    direction: credit && !debit ? "credit" : debit && !credit ? "debit" : credit ? "credit" : "unknown",
    amount: amountFrom(t),
    senderName: senderFrom(t),
    bank: institutionByName(t)?.name,
    at: dateFrom(t),
    accountTail: tail?.[2],
  };
}
