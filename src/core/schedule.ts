import type { Frequency } from "./types";

/** Lagos is UTC+1 all year (WAT, no daylight saving). */
export const WAT_OFFSET_MS = 60 * 60 * 1000;

function addPeriods(y: number, m: number, d: number, frequency: Frequency, n: number): [number, number, number] {
  if (frequency === "daily") {
    const t = new Date(Date.UTC(y, m - 1, d + n));
    return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
  }
  if (frequency === "weekly") {
    const t = new Date(Date.UTC(y, m - 1, d + 7 * n));
    return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
  }
  // monthly: clamp to the last day of short months (31 Jan -> 28/29 Feb)
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const ty = target.getUTCFullYear();
  const tm = target.getUTCMonth() + 1;
  const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  return [ty, tm, Math.min(d, last)];
}

/** Due moment of a round: 23:59 Lagos time on its due day, as an ISO UTC string. */
export function roundDueAt(startDate: string, frequency: Frequency, round: number): string {
  const [y, m, d] = startDate.split("-").map(Number);
  const [ry, rm, rd] = addPeriods(y, m, d, frequency, round - 1);
  const utc = Date.UTC(ry, rm - 1, rd, 23, 59, 0) - WAT_OFFSET_MS;
  return new Date(utc).toISOString();
}

/** When a round starts collecting: the moment after the previous round's due time. */
export function roundOpensAt(startDate: string, frequency: Frequency, round: number): string {
  if (round <= 1) {
    const [y, m, d] = startDate.split("-").map(Number);
    const [py, pm, pd] = addPeriods(y, m, d, frequency, -1);
    return new Date(Date.UTC(py, pm - 1, pd, 23, 59, 0) - WAT_OFFSET_MS).toISOString();
  }
  return roundDueAt(startDate, frequency, round - 1);
}

export function lagosDate(iso: string): string {
  const t = new Date(new Date(iso).getTime() + WAT_OFFSET_MS);
  return t.toISOString().slice(0, 10);
}

export function periodLabel(f: Frequency): string {
  return f === "daily" ? "day" : f === "weekly" ? "week" : "month";
}
