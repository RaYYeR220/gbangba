import { describe, expect, it } from "vitest";
import { canonical, compareWithMemory, fingerprint, GENESIS, nextEvent, sha256Hex, verifyChain } from "./ledger";
import { circleWith } from "./testkit";

describe("canonical JSON", () => {
  it("sorts keys and drops undefined, so every device hashes the same bytes", () => {
    expect(canonical({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: undefined } })).toBe('{"a":{"d":[1,{"y":2,"z":1}]},"b":1}');
  });
  it("refuses non-finite numbers", () => {
    expect(() => canonical({ x: NaN })).toThrow();
  });
});

describe("sha256Hex", () => {
  it("matches the known vector for 'abc'", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("hash chain", () => {
  it("links the first event to the genesis and verifies a whole circle", async () => {
    const { b } = await circleWith(["Risi", "Bola", "Musa", "Ngozi"]);
    expect(b.events[0].prevHash).toBe(GENESIS);
    const check = await verifyChain(b.events);
    expect(check).toEqual({ ok: true, length: b.events.length, head: b.events.at(-1)!.hash });
  });

  it("catches an edited amount even when the editor does not touch the hash", async () => {
    const { b } = await circleWith(["Risi", "Bola", "Musa"]);
    const tampered = structuredClone(b.events);
    (tampered[1].data as { name: string }).name = "Someone Else";
    expect(await verifyChain(tampered)).toEqual({ ok: false, brokenAt: 2, reason: "hash" });
  });

  it("catches a rewrite that recomputes every hash: the phone remembers the old head", async () => {
    const { b } = await circleWith(["Risi", "Bola", "Musa"]);
    const remembered = { seq: b.events.length, hash: b.events.at(-1)!.hash };
    // a careful forger rewrites event 2 and re-seals everything after it
    const forged = [b.events[0]];
    for (const e of b.events.slice(1)) {
      const data = e.seq === 2 ? { ...(e.data as object), name: "Forged" } : e.data;
      forged.push(await nextEvent(forged.at(-1)!, e.type, data as never, e.actor, e.at));
    }
    expect((await verifyChain(forged)).ok).toBe(true); // internally consistent...
    expect(compareWithMemory(forged, remembered)).toBe("rewritten"); // ...but not what this phone saw
  });

  it("tells apart a normal update, an unchanged log and a truncated one", async () => {
    const { b } = await circleWith(["Risi", "Bola"]);
    const mid = { seq: 3, hash: b.events[2].hash };
    expect(compareWithMemory(b.events, null)).toBe("fresh");
    expect(compareWithMemory(b.events, mid)).toBe("extended");
    expect(compareWithMemory(b.events.slice(0, 3), mid)).toBe("same");
    expect(compareWithMemory(b.events.slice(0, 2), mid)).toBe("truncated");
  });

  it("detects a deleted event and a reordered log", async () => {
    const { b } = await circleWith(["Risi", "Bola", "Musa"]);
    const deleted = [...b.events.slice(0, 2), ...b.events.slice(3)];
    expect((await verifyChain(deleted)).ok).toBe(false);
    const swapped = [...b.events];
    [swapped[2], swapped[3]] = [swapped[3], swapped[2]];
    expect((await verifyChain(swapped)).ok).toBe(false);
  });

  it("prints a short fingerprint", () => {
    expect(fingerprint("a7f319c2ffff")).toBe("a7f3·19c2");
  });
});
