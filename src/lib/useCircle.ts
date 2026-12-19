"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hashInput, sha256Hex, verifyChain, type ChainCheck } from "@/core/ledger";
import { DEMO_ID } from "@/server/demo/people";
import { buildState, describe, type CircleView } from "@/core/state";
import type { LedgerEvent } from "@/core/types";

export interface Actor {
  subject: string;
  role: "member" | "organiser" | "guarantor";
}

export interface Rewrite {
  seq: number;
  before: LedgerEvent;
  after?: LedgerEvent;
}

export interface CircleData {
  events: LedgerEvent[];
  view: CircleView | null;
  chain: ChainCheck | null;
  /** entries this phone saw earlier that now read differently */
  rewrites: Rewrite[];
  /** the state as this phone last saw it (kept while a rewrite is unresolved) */
  ruleError: string | null;
  demo: boolean;
  me: Actor | null;
  /** the clock the view was computed at (ms) */
  now: number;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  /** accept the server's record as the new copy on this phone */
  acceptRecord: () => void;
}

const copyKey = (id: string) => `gb:copy:${id}`;

function loadCopy(id: string): LedgerEvent[] | null {
  try {
    const raw = localStorage.getItem(copyKey(id));
    return raw ? (JSON.parse(raw) as LedgerEvent[]) : null;
  } catch {
    return null;
  }
}

function saveCopy(id: string, events: LedgerEvent[]) {
  try {
    localStorage.setItem(copyKey(id), JSON.stringify(events));
  } catch {
    /* storage full or blocked: the phone just won't remember */
  }
}

/**
 * Entries this phone saw that now read differently. The server's entry is re-hashed here rather than
 * trusting its stored hash field, so an edit that kept the old hash is caught too.
 */
function findRewrites(copy: LedgerEvent[] | null, server: LedgerEvent[]): Rewrite[] {
  if (!copy) return [];
  const out: Rewrite[] = [];
  for (const before of copy) {
    const after = server[before.seq - 1];
    if (!after || after.hash !== before.hash || sha256Hex(hashInput(after)) !== before.hash) out.push({ seq: before.seq, before, after });
  }
  return out;
}

/**
 * Loads a circle's record, re-verifies every hash on this device, compares it
 * with the copy this phone kept, and keeps polling for new entries.
 */
export function useCircle(id: string, pollMs = 5000): CircleData {
  const [events, setEvents] = useState<LedgerEvent[]>([]);
  const [rewrites, setRewrites] = useState<Rewrite[]>([]);
  const [demo, setDemo] = useState(false);
  const [me, setMe] = useState<Actor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const eventsRef = useRef<LedgerEvent[]>([]);

  const apply = useCallback(
    (server: LedgerEvent[]) => {
      eventsRef.current = server;
      setEvents(server);
      // the shared showcase is rebuilt daily for everyone, so it isn't compared with an old copy
      if (id === DEMO_ID) return;
      const found = findRewrites(loadCopy(id), server);
      setRewrites(found);
      // only extend the phone's copy when nothing it saw has changed and the chain holds
      if (found.length === 0 && verifyChain(server).ok) saveCopy(id, server);
    },
    [id],
  );

  const full = useCallback(async () => {
    const res = await fetch(`/api/circles/${id}/events`, { cache: "no-store" });
    if (!res.ok) throw new Error(res.status === 404 ? "This circle does not exist." : "Could not load the circle.");
    const data = (await res.json()) as { events: LedgerEvent[]; demo: boolean };
    setDemo(data.demo);
    apply(data.events);
  }, [apply, id]);

  const refresh = useCallback(async () => {
    try {
      const cur = eventsRef.current;
      const last = cur.at(-1);
      if (!last) return await full();
      const res = await fetch(`/api/circles/${id}/events?after=${last.seq}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { events: LedgerEvent[]; head: { seq: number; hash: string } };
      const merged = [...cur, ...data.events];
      // new entries must continue exactly the record we hold, and the server's head must be their end;
      // anything else means history moved under us, so reload everything and compare with the phone's copy
      const continues = data.events.length === 0 || data.events[0].prevHash === last.hash;
      if (!continues || data.head.seq !== merged.length || data.head.hash !== merged.at(-1)?.hash) return await full();
      if (data.events.length) apply(merged);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Offline");
    }
  }, [apply, full, id]);

  const loadMe = useCallback(async () => {
    const res = await fetch(`/api/circles/${id}/me`, { cache: "no-store" });
    if (res.ok) setMe(((await res.json()) as { actor: Actor | null }).actor);
  }, [id]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await Promise.all([full(), loadMe()]);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Could not load the circle.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [full, loadMe]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") {
        void refresh();
        setNow(Date.now());
      }
    };
    const t = setInterval(tick, pollMs);
    const onVis = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [pollMs, refresh]);

  const { view, chain, ruleError } = useMemo(() => {
    if (!events.length) return { view: null, chain: null, ruleError: null };
    const chain = verifyChain(events);
    try {
      return { view: describe(buildState(events), new Date(now).toISOString()), chain, ruleError: null };
    } catch (e) {
      return { view: null, chain, ruleError: e instanceof Error ? e.message : "The record breaks a rule." };
    }
  }, [events, now]);

  const acceptRecord = useCallback(() => {
    saveCopy(id, eventsRef.current);
    setRewrites([]);
  }, [id]);

  const refreshAll = useCallback(async () => {
    await Promise.all([refresh(), loadMe()]);
  }, [refresh, loadMe]);

  return { events, view, chain, rewrites, ruleError, demo, me, now, loading, error, refresh: refreshAll, acceptRecord };
}

export async function post<T = { ok: boolean }>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: body instanceof FormData ? undefined : { "Content-Type": "application/json" },
    body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Nothing was changed.");
  return data;
}
