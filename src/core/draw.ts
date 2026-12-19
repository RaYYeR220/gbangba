import { bls12_381 } from "@noble/curves/bls12-381.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { hexToBytes } from "@noble/hashes/utils.js";
import { canonical, sha256Hex } from "./ledger";

/** drand "quicknet": a public coin flipped every 3 seconds by the League of Entropy. */
export const DRAND_CHAIN = "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971";
export const DRAND_PUBLIC_KEY =
  "83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a";
export const DRAND_GENESIS = 1692803367; // unix seconds
export const DRAND_PERIOD = 3; // seconds
const DRAND_DST = "BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_";

export function drandRoundAt(unixSeconds: number): number {
  return Math.floor((unixSeconds - DRAND_GENESIS) / DRAND_PERIOD) + 1;
}

export function drandRoundTime(round: number): number {
  return DRAND_GENESIS + (round - 1) * DRAND_PERIOD;
}

/**
 * The seed mixes every member's committed word with a beacon value that did not
 * exist when the member list was locked. Nobody, organiser included, can steer it.
 */
export function drawSeed(members: { memberId: string; wordHash: string }[], beaconRandomness: string): string {
  const words = [...members]
    .sort((a, b) => (a.memberId < b.memberId ? -1 : a.memberId > b.memberId ? 1 : 0))
    .map((m) => [m.memberId, m.wordHash]);
  return sha256Hex(canonical({ words, beacon: beaconRandomness }));
}

/** Deterministic stream of uniform integers from a seed (SHA-256 in counter mode). */
export class SeedStream {
  private counter = 0;
  private buffer: number[] = [];
  constructor(private readonly seed: string) {}

  uint32(): number {
    if (this.buffer.length === 0) {
      const block = sha256Hex(`${this.seed}:${this.counter++}`);
      for (let i = 0; i < 64; i += 8) this.buffer.push(parseInt(block.slice(i, i + 8), 16));
    }
    return this.buffer.shift()!;
  }

  /** Uniform integer in [0, n) by rejection sampling: no modulo bias. */
  below(n: number): number {
    if (n <= 0 || !Number.isInteger(n)) throw new Error("below(n) needs a positive integer");
    const limit = Math.floor(0x100000000 / n) * n;
    for (;;) {
      const x = this.uint32();
      if (x < limit) return x % n;
    }
  }
}

function shuffle<T>(items: T[], stream: SeedStream): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = stream.below(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface DrawInput {
  memberIds: string[];
  /** members whose guarantor had accepted when the circle was locked */
  guaranteed: ReadonlySet<string>;
  guaranteedSlots: number;
  seed: string;
}

/**
 * Early turns are where "collect and vanish" hurts most, so the first
 * `guaranteedSlots` turns go to members with an accepted guarantor, drawn at
 * random among them. Everyone else, and any guaranteed member left over, is
 * drawn at random into the remaining turns. Same seed, same order, everywhere.
 */
export function drawOrder({ memberIds, guaranteed, guaranteedSlots, seed }: DrawInput): string[] {
  const stream = new SeedStream(seed);
  const sorted = [...memberIds].sort();
  const backed = sorted.filter((id) => guaranteed.has(id));
  const early = shuffle(backed, stream).slice(0, Math.min(guaranteedSlots, backed.length));
  const earlySet = new Set(early);
  const rest = shuffle(
    sorted.filter((id) => !earlySet.has(id)),
    stream,
  );
  return [...early, ...rest];
}

export interface DrandBeacon {
  round: number;
  randomness: string;
  signature: string;
}

const HEX_SIG = /^[0-9a-f]{96}$/; // compressed G1 point, lowercase only
const HEX_32 = /^[0-9a-f]{64}$/;

/** For quicknet the randomness is sha256(signature). Exact lowercase hex only: one value, one spelling. */
export function randomnessMatchesSignature(b: Pick<DrandBeacon, "randomness" | "signature">): boolean {
  if (!HEX_SIG.test(b.signature) || !HEX_32.test(b.randomness)) return false;
  return sha256Hex(hexToBytes(b.signature)) === b.randomness;
}

/** The randomness a beacon really carries, derived from its signature (never taken on trust). */
export function beaconRandomness(signature: string): string {
  if (!HEX_SIG.test(signature)) throw new Error("not a quicknet signature");
  return sha256Hex(hexToBytes(signature));
}

const verified = new Map<string, boolean>();

/** Full check: the League of Entropy's BLS signature over this round number (memoised). */
export function verifyBeacon(b: DrandBeacon): boolean {
  if (!randomnessMatchesSignature(b)) return false;
  const k = `${b.round}:${b.signature}`;
  const known = verified.get(k);
  if (known !== undefined) return known;
  const ok = blsCheck(b);
  verified.set(k, ok);
  return ok;
}

function blsCheck(b: DrandBeacon): boolean {
  try {
    const roundBytes = new Uint8Array(8);
    new DataView(roundBytes.buffer).setBigUint64(0, BigInt(b.round));
    const bls = bls12_381.shortSignatures;
    const msg = bls.hash(sha256(roundBytes), DRAND_DST);
    return bls.verify(hexToBytes(b.signature), msg, hexToBytes(DRAND_PUBLIC_KEY));
  } catch {
    return false;
  }
}
