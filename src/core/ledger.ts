import type { AnyEvent, EventMap, EventType, LedgerEvent } from "./types";

export const GENESIS = "0".repeat(64);

/** Deterministic JSON: sorted keys, undefined dropped. Same bytes on every device. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value)) {
      throw new Error("non-finite number in ledger data");
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonical(obj[k])).join(",") + "}";
}

const encoder = new TextEncoder();

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === "string" ? encoder.encode(input) : input;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

type Unsealed<T extends EventType> = Omit<LedgerEvent<T>, "hash">;

export function hashInput<T extends EventType>(e: Unsealed<T>): string {
  return canonical({
    seq: e.seq,
    type: e.type,
    data: e.data,
    actor: e.actor,
    at: e.at,
    prevHash: e.prevHash,
  });
}

export async function sealEvent<T extends EventType>(e: Unsealed<T>): Promise<LedgerEvent<T>> {
  return { ...e, hash: await sha256Hex(hashInput(e)) };
}

/** Build the next event on top of `head` (or the genesis when the log is empty). */
export async function nextEvent<T extends EventType>(
  head: { seq: number; hash: string } | null,
  type: T,
  data: EventMap[T],
  actor: string,
  at: string,
): Promise<LedgerEvent<T>> {
  return sealEvent({
    seq: head ? head.seq + 1 : 1,
    type,
    data,
    actor,
    at,
    prevHash: head ? head.hash : GENESIS,
  });
}

export type ChainCheck =
  | { ok: true; length: number; head: string }
  | { ok: false; brokenAt: number; reason: "sequence" | "link" | "hash" };

/** Recompute every hash and every link. Any edit anywhere breaks it. */
export async function verifyChain(events: readonly LedgerEvent[]): Promise<ChainCheck> {
  let prev = GENESIS;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.seq !== i + 1) return { ok: false, brokenAt: e.seq, reason: "sequence" };
    if (e.prevHash !== prev) return { ok: false, brokenAt: e.seq, reason: "link" };
    const h = await sha256Hex(hashInput(e));
    if (h !== e.hash) return { ok: false, brokenAt: e.seq, reason: "hash" };
    prev = e.hash;
  }
  return { ok: true, length: events.length, head: prev };
}

/** Short, readable fingerprint of a head hash: "a7f3·19c2". */
export function fingerprint(hash: string): string {
  return `${hash.slice(0, 4)}·${hash.slice(4, 8)}`;
}

/**
 * What a phone remembers: the (seq, hash) it last saw. If the server later
 * shows a different hash at that seq, history was rewritten after the fact.
 */
export function compareWithMemory(
  events: readonly LedgerEvent[],
  remembered: { seq: number; hash: string } | null,
): "fresh" | "same" | "extended" | "rewritten" | "truncated" {
  if (!remembered) return "fresh";
  const at = events[remembered.seq - 1];
  if (!at) return "truncated";
  if (at.hash !== remembered.hash) return "rewritten";
  return events.length === remembered.seq ? "same" : "extended";
}

export function asAny(events: readonly LedgerEvent[]): AnyEvent[] {
  return events as AnyEvent[];
}
