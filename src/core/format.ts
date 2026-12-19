import type { Payment } from "./state";
import { WAT_OFFSET_MS } from "./schedule";

const NGN = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });
const NGN_COMPACT = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", notation: "compact", maximumFractionDigits: 1 });

/** ₦20,000 */
export const naira = (n: number) => NGN.format(n);
/** ₦63M */
export const nairaCompact = (n: number) => NGN_COMPACT.format(n);

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Sat 20 Dec, 23:59" in Lagos time, whatever the device's time zone. */
export function lagosTime(iso: string): string {
  const t = new Date(new Date(iso).getTime() + WAT_OFFSET_MS);
  const hh = String(t.getUTCHours()).padStart(2, "0");
  const mm = String(t.getUTCMinutes()).padStart(2, "0");
  return `${DAYS[t.getUTCDay()]} ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}, ${hh}:${mm}`;
}

export function lagosDay(iso: string): string {
  const t = new Date(new Date(iso).getTime() + WAT_OFFSET_MS);
  return `${DAYS[t.getUTCDay()]} ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
}

export function lagosClock(iso: string): string {
  const t = new Date(new Date(iso).getTime() + WAT_OFFSET_MS);
  return `${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
}

export function statusWord(p: Pick<Payment, "status"> & { late?: boolean }): string {
  if (p.status === "confirmed") return "arrived ✓✓";
  if (p.status === "claimed") return p.late ? "paid ✓, not yet confirmed (late)" : "paid ✓, waiting for the collector to confirm";
  if (p.status === "disputed") return "disputed: the collector says it has not arrived";
  return p.late ? "not paid (late)" : "not paid yet";
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

export const maskAccount = (n: string) => `••${n.slice(-4)}`;
