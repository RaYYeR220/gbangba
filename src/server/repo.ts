import "server-only";
import { customAlphabet } from "nanoid";
import { db } from "./db";
import { canonical, nextEvent, sealEvent, sha256Hex, GENESIS } from "@/core/ledger";
import { applyEvent, buildState, LedgerRuleError, type CircleState } from "@/core/state";
import type { AnyEvent, EventMap, EventType, LedgerEvent } from "@/core/types";

const suffix = customAlphabet("23456789abcdefghjkmnpqrstuvwxyz", 8);
export const newMemberId = () => "m_" + customAlphabet("23456789abcdefghjkmnpqrstuvwxyz", 10)();
export const newToken = () => customAlphabet("23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz", 28)();

export function slugify(name: string) {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 28);
  return `${base || "circle"}-${suffix()}`;
}

export interface CircleRow {
  id: string;
  name: string;
  demo: boolean;
  head_seq: number;
  head_hash: string;
  invite_hash: string | null;
  created_at: Date;
}

export async function getCircle(id: string): Promise<CircleRow | null> {
  const rows = await db()<CircleRow[]>`select * from circles where id = ${id}`;
  return rows[0] ?? null;
}

export async function loadEvents(id: string, after = 0): Promise<LedgerEvent[]> {
  const rows = await db()<{ body: string }[]>`
    select body from events where circle_id = ${id} and seq > ${after} order by seq`;
  return rows.map((r) => JSON.parse(r.body) as LedgerEvent);
}

export async function loadState(id: string): Promise<{ events: LedgerEvent[]; state: CircleState }> {
  const events = await loadEvents(id);
  return { events, state: buildState(events) };
}

export interface Draft<T extends EventType = EventType> {
  type: T;
  data: EventMap[T];
  actor: string;
}

/**
 * Append one event. The circle row is locked, the whole log is replayed, the
 * draft is checked against every rule, and only then sealed and written.
 * `build` sees the current state, so callers decide with fresh data.
 */
export async function append<T extends EventType>(
  circleId: string,
  build: (state: CircleState, events: LedgerEvent[]) => Draft<T> | Promise<Draft<T>>,
): Promise<{ event: LedgerEvent<T>; state: CircleState; events: LedgerEvent[] }> {
  return db().begin(async (tx) => {
    const [c] = await tx<CircleRow[]>`select * from circles where id = ${circleId} for update`;
    if (!c) throw new LedgerRuleError("this circle does not exist");
    const rows = await tx<{ body: string }[]>`select body from events where circle_id = ${circleId} order by seq`;
    const events = rows.map((r) => JSON.parse(r.body) as LedgerEvent);
    const state = buildState(events);
    const draft = await build(state, events);
    const head = events.length ? { seq: events.at(-1)!.seq, hash: events.at(-1)!.hash } : null;
    const event = await nextEvent(head, draft.type, draft.data, draft.actor, new Date().toISOString());
    applyEvent(state, event as AnyEvent);
    await tx`insert into events (circle_id, seq, type, body, hash)
             values (${circleId}, ${event.seq}, ${event.type}, ${canonical(event)}, ${event.hash})`;
    await tx`update circles set head_seq = ${event.seq}, head_hash = ${event.hash} where id = ${circleId}`;
    return { event, state, events: [...events, event] };
  }) as Promise<{ event: LedgerEvent<T>; state: CircleState; events: LedgerEvent[] }>;
}

export async function createCircleRow(id: string, name: string, demo: boolean, inviteToken: string) {
  await db()`insert into circles (id, name, demo, head_seq, head_hash, invite_hash)
             values (${id}, ${name}, ${demo}, 0, ${GENESIS}, ${await sha256Hex(inviteToken)})`;
}

/** Bulk-write a prepared, already-valid log (demo seeding). */
export async function writeLog(circleId: string, events: LedgerEvent[]) {
  const state = buildState(events); // throws if anything is off
  void state;
  await db().begin(async (tx) => {
    await tx`delete from events where circle_id = ${circleId}`;
    for (const e of events) {
      await tx`insert into events (circle_id, seq, type, body, hash)
               values (${circleId}, ${e.seq}, ${e.type}, ${canonical(e)}, ${e.hash})`;
    }
    const last = events.at(-1)!;
    await tx`update circles set head_seq = ${last.seq}, head_hash = ${last.hash} where id = ${circleId}`;
  });
}

/** Demo only: rewrite one past event and re-seal everything after it, like an operator with database access would. */
export async function rewriteHistory(circleId: string, seq: number, mutate: (e: LedgerEvent) => LedgerEvent) {
  await db().begin(async (tx) => {
    const [c] = await tx<CircleRow[]>`select * from circles where id = ${circleId} for update`;
    if (!c?.demo) throw new LedgerRuleError("history can only be rewritten in the demo circle");
    const already = await tx`select 1 from demo_originals where circle_id = ${circleId} limit 1`;
    if (already.length) throw new LedgerRuleError("history was already rewritten here; undo it first");
    // keep the honest version once, so the demo can be undone
    await tx`insert into demo_originals (circle_id, seq, body, hash)
             select circle_id, seq, body, hash from events where circle_id = ${circleId}
             on conflict do nothing`;
    const rows = await tx<{ body: string }[]>`select body from events where circle_id = ${circleId} order by seq`;
    const events = rows.map((r) => JSON.parse(r.body) as LedgerEvent);
    const out: LedgerEvent[] = events.slice(0, seq - 1);
    for (const e of events.slice(seq - 1)) {
      const base = e.seq === seq ? mutate(e) : e;
      const prev = out.at(-1);
      out.push(sealEvent({ seq: base.seq, type: base.type, data: base.data, actor: base.actor, at: base.at, prevHash: prev ? prev.hash : GENESIS }));
    }
    const changed = out.slice(seq - 1).map((e) => [String(e.seq), canonical(e), e.hash]);
    await tx`update events set body = v.body, hash = v.hash
             from (values ${tx(changed)}) as v (seq, body, hash)
             where events.circle_id = ${circleId} and events.seq = v.seq::int`;
    await tx`update circles set head_hash = ${out.at(-1)!.hash} where id = ${circleId}`;
  });
}

/**
 * Demo only: put the honest entries back. Anything recorded after the rewrite
 * (it was chained onto the forged history) is re-sealed onto the honest chain,
 * so the record is whole again and every phone's copy matches.
 */
export async function restoreHistory(circleId: string) {
  await db().begin(async (tx) => {
    const [c] = await tx<CircleRow[]>`select * from circles where id = ${circleId} for update`;
    if (!c?.demo) throw new LedgerRuleError("history can only be restored in the demo circle");
    const originals = await tx<{ seq: number; body: string }[]>`
      select seq, body from demo_originals where circle_id = ${circleId} order by seq`;
    if (originals.length === 0) return;
    const later = await tx<{ body: string }[]>`
      select body from events where circle_id = ${circleId} and seq > ${originals.at(-1)!.seq} order by seq`;
    const out: LedgerEvent[] = originals.map((o) => JSON.parse(o.body) as LedgerEvent);
    for (const r of later) {
      const e = JSON.parse(r.body) as LedgerEvent;
      out.push(sealEvent({ seq: e.seq, type: e.type, data: e.data, actor: e.actor, at: e.at, prevHash: out.at(-1)!.hash }));
    }
    const rows = out.map((e) => [String(e.seq), canonical(e), e.hash]);
    await tx`update events set body = v.body, hash = v.hash
             from (values ${tx(rows)}) as v (seq, body, hash)
             where events.circle_id = ${circleId} and events.seq = v.seq::int`;
    await tx`update circles set head_hash = ${out.at(-1)!.hash}, head_seq = ${out.at(-1)!.seq} where id = ${circleId}`;
    await tx`delete from demo_originals where circle_id = ${circleId}`;
  });
}

export async function isTampered(circleId: string): Promise<boolean> {
  const r = await db()`select 1 from demo_originals where circle_id = ${circleId} limit 1`;
  return r.length > 0;
}
