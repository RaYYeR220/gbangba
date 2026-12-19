import { canonical, sha256Hex } from "./ledger";

/** drand "quicknet": a public coin flipped every 3 seconds by the League of Entropy. */
export const DRAND_CHAIN = "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971";
export const DRAND_GENESIS = 1692803367; // unix seconds
export const DRAND_PERIOD = 3; // seconds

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
export async function drawSeed(
  members: { memberId: string; wordHash: string }[],
  beaconRandomness: string,
): Promise<string> {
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

  private async refill() {
    const block = await sha256Hex(`${this.seed}:${this.counter++}`);
    for (let i = 0; i < 64; i += 8) this.buffer.push(parseInt(block.slice(i, i + 8), 16));
  }

  async uint32(): Promise<number> {
    if (this.buffer.length === 0) await this.refill();
    return this.buffer.shift()!;
  }

  /** Uniform integer in [0, n) by rejection sampling: no modulo bias. */
  async below(n: number): Promise<number> {
    if (n <= 0 || !Number.isInteger(n)) throw new Error("below(n) needs a positive integer");
    const limit = Math.floor(0x100000000 / n) * n;
    for (;;) {
      const x = await this.uint32();
      if (x < limit) return x % n;
    }
  }
}

async function shuffle<T>(items: T[], stream: SeedStream): Promise<T[]> {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = await stream.below(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface DrawInput {
  memberIds: string[];
  /** members whose guarantor has accepted at lock time */
  guaranteed: Set<string>;
  guaranteedSlots: number;
  seed: string;
}

/**
 * Early turns are where "collect and vanish" hurts most, so the first
 * `guaranteedSlots` turns go to members with an accepted guarantor, drawn at
 * random among them. Everyone else, and any guaranteed member left over, is
 * drawn at random into the remaining turns. Same seed, same order, everywhere.
 */
export async function drawOrder({ memberIds, guaranteed, guaranteedSlots, seed }: DrawInput): Promise<string[]> {
  const stream = new SeedStream(seed);
  const sorted = [...memberIds].sort();
  const backed = sorted.filter((id) => guaranteed.has(id));
  const early = (await shuffle(backed, stream)).slice(0, Math.min(guaranteedSlots, backed.length));
  const earlySet = new Set(early);
  const rest = await shuffle(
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

/** For quicknet the randomness is sha256(signature): anyone can re-check it. */
export async function randomnessMatchesSignature(b: DrandBeacon): Promise<boolean> {
  const sig = b.signature.match(/.{2}/g)?.map((h) => parseInt(h, 16)) ?? [];
  return (await sha256Hex(new Uint8Array(sig))) === b.randomness;
}
