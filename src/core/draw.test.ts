import { describe, expect, it } from "vitest";
import { drandRoundAt, drandRoundTime, drawOrder, drawSeed, randomnessMatchesSignature, SeedStream, verifyBeacon } from "./draw";

const ids = Array.from({ length: 12 }, (_, i) => `m${String(i + 1).padStart(2, "0")}`);

describe("draw seed", () => {
  it("does not depend on the order members are listed in", async () => {
    const a = ids.map((id) => ({ memberId: id, wordHash: `h-${id}` }));
    const b = [...a].reverse();
    expect(await drawSeed(a, "ff")).toBe(await drawSeed(b, "ff"));
  });
  it("changes completely when the beacon changes", async () => {
    const a = ids.map((id) => ({ memberId: id, wordHash: `h-${id}` }));
    expect(await drawSeed(a, "00")).not.toBe(await drawSeed(a, "01"));
  });
});

describe("seed stream", () => {
  it("is deterministic and stays in range", async () => {
    const s1 = new SeedStream("seed");
    const s2 = new SeedStream("seed");
    for (let i = 0; i < 200; i++) {
      const x = await s1.below(7);
      expect(x).toBe(await s2.below(7));
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(7);
    }
  });
  it("is roughly uniform (chi-square over 6 000 draws)", async () => {
    const s = new SeedStream("uniform");
    const counts = new Array(6).fill(0);
    for (let i = 0; i < 6000; i++) counts[await s.below(6)]++;
    const chi = counts.reduce((a, c) => a + (c - 1000) ** 2 / 1000, 0);
    expect(chi).toBeLessThan(20.5); // p ≈ 0.001 for 5 degrees of freedom
  });
});

describe("draw order", () => {
  it("is a permutation and reproducible from the seed alone", async () => {
    const o1 = await drawOrder({ memberIds: ids, guaranteed: new Set(), guaranteedSlots: 0, seed: "x" });
    const o2 = await drawOrder({ memberIds: [...ids].reverse(), guaranteed: new Set(), guaranteedSlots: 0, seed: "x" });
    expect([...o1].sort()).toEqual([...ids].sort());
    expect(o1).toEqual(o2);
  });

  it("gives the early turns only to members with an accepted guarantor", async () => {
    const backed = new Set(["m03", "m05", "m07", "m09", "m11"]);
    for (const seed of ["a", "b", "c", "d", "e"]) {
      const order = await drawOrder({ memberIds: ids, guaranteed: backed, guaranteedSlots: 4, seed });
      expect(order.slice(0, 4).every((id) => backed.has(id))).toBe(true);
      expect(new Set(order).size).toBe(12);
    }
  });

  it("fills spare early turns from everyone when too few have guarantors", async () => {
    const order = await drawOrder({ memberIds: ids, guaranteed: new Set(["m02"]), guaranteedSlots: 4, seed: "s" });
    expect(order[0]).toBe("m02");
    expect(order).toHaveLength(12);
  });

  it("puts every member first about equally often across seeds", async () => {
    const firsts = new Map<string, number>();
    for (let i = 0; i < 600; i++) {
      const [first] = await drawOrder({ memberIds: ids.slice(0, 6), guaranteed: new Set(), guaranteedSlots: 0, seed: `s${i}` });
      firsts.set(first, (firsts.get(first) ?? 0) + 1);
    }
    for (const n of firsts.values()) expect(n).toBeGreaterThan(60); // expected 100 each
  });
});

describe("drand", () => {
  it("converts between rounds and time on quicknet", () => {
    const r = drandRoundAt(1797666148);
    expect(drandRoundTime(r)).toBeLessThanOrEqual(1797666148);
    expect(drandRoundTime(r + 1)).toBeGreaterThan(1797666148);
  });
  it("checks that randomness is sha256 of the signature (a real quicknet beacon)", async () => {
    const beacon = {
      round: 34954261,
      randomness: "bff375ae179a63136e5cc809fd0a23b8489e2308b9e99b76677c0112b82020b8",
      signature:
        "985317fb19f614a1142ed894d75168b127a0a139cbdb21ade67ef182c69f096127bc6b4a626c7a2c208c08addf573d59",
    };
    expect(await randomnessMatchesSignature(beacon)).toBe(true);
    expect(await randomnessMatchesSignature({ ...beacon, randomness: "00".repeat(32) })).toBe(false);
  });
  it("verifies the League of Entropy BLS signature, and rejects it for another round", () => {
    const beacon = {
      round: 34954261,
      randomness: "bff375ae179a63136e5cc809fd0a23b8489e2308b9e99b76677c0112b82020b8",
      signature:
        "985317fb19f614a1142ed894d75168b127a0a139cbdb21ade67ef182c69f096127bc6b4a626c7a2c208c08addf573d59",
    };
    expect(verifyBeacon(beacon)).toBe(true);
    expect(verifyBeacon({ ...beacon, round: beacon.round + 1 })).toBe(false);
  });
});
