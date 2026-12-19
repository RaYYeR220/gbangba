/**
 * Verify a Gbangba circle from the outside, with nothing but its public record.
 *
 *   pnpm verify https://<host>/c/oja-oba-demo
 *   pnpm verify https://<host>/c/<id> --remember   keep this run's hashes, like a phone does,
 *                                                  and flag any entry that changes before the next run
 *
 * Checks: every hash and link in the chain, the drand beacon's BLS signature,
 * that the payout order follows from the members' words and the beacon, and
 * that every entry obeys the circle's rules. Exits non-zero on any failure.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { compareWithMemory, verifyChain, fingerprint } from "../src/core/ledger";
import { beaconRandomness, drandRoundTime, drawOrder, drawSeed, verifyBeacon } from "../src/core/draw";
import { buildState, describe } from "../src/core/state";
import { naira } from "../src/core/format";
import type { LedgerEvent } from "../src/core/types";

async function main() {
  const arg = process.argv.slice(2).find((a) => !a.startsWith("--"));
  const remember = process.argv.includes("--remember");
  if (!arg) {
    console.error("usage: pnpm verify <circle url | personal link>");
    process.exit(2);
  }
  // accepts a circle URL (/c/<id>) or a personal link (/c/<id>/k/<token>) for private circles
  const u = new URL(arg);
  const parts = u.pathname.split("/").filter(Boolean);
  const id = parts[1];
  const token = parts[2] === "k" ? parts[3] : undefined;
  const res = await fetch(`${u.origin}/api/circles/${id}/events`, {
    cache: "no-store",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!res.ok) throw new Error(`could not load the record (${res.status})`);
  const { events } = (await res.json()) as { events: LedgerEvent[] };

  let failed = 0;
  const ok = (label: string, pass: boolean, detail = "") => {
    console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
    if (!pass) failed++;
  };

  const chain = verifyChain(events);
  ok("hash chain", chain.ok, chain.ok ? `${chain.length} entries, head ${fingerprint(chain.head)}` : `broken at #${chain.brokenAt}: ${chain.reason}`);

  if (remember) {
    // the same check a member's phone makes: does today's record continue what this machine saw last time?
    const file = join(homedir(), ".gbangba-verify.json");
    const store = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Record<string, string[]>) : {};
    const key = `${u.origin}/c/${id}`;
    const seen = store[key];
    if (seen) {
      const changed = seen.findIndex((h, i) => events[i]?.hash !== h);
      const last = { seq: seen.length, hash: seen.at(-1)! };
      const verdict = compareWithMemory(events, last);
      ok("continues what this machine saw last time", changed === -1, changed === -1 ? `${verdict}: ${seen.length} → ${events.length} entries` : `entry #${changed + 1} changed since the last run`);
    }
    if (chain.ok && (!seen || seen.every((h, i) => events[i]?.hash === h))) {
      store[key] = events.map((e) => e.hash);
      writeFileSync(file, JSON.stringify(store));
    }
  }

  let state;
  try {
    state = buildState(events);
    ok("every entry obeys the circle's rules", true);
  } catch (e) {
    ok("every entry obeys the circle's rules", false, (e as Error).message);
  }

  if (state?.draw && state.locked) {
    const b = state.draw.beacon;
    ok("drand beacon signature (League of Entropy, quicknet)", verifyBeacon(b), `round ${b.round}`);
    const lead = (drandRoundTime(b.round) * 1000 - Date.parse(state.locked.at)) / 1000;
    ok("beacon round was fixed at lock, before it was published", b.round === state.locked.beacon.round && lead > 0, `${lead.toFixed(0)} s ahead`);
    const seed = drawSeed(state.members.map((m) => ({ memberId: m.id, wordHash: m.wordHash })), beaconRandomness(b.signature));
    ok("seed follows from members' words + beacon", seed === state.draw.seed);
    const order = drawOrder({ memberIds: state.locked.memberIds, guaranteed: new Set(state.locked.guaranteed), guaranteedSlots: state.config.guaranteedSlots, seed });
    ok("payout order follows from the seed", order.join() === state.draw.order.join());
  }

  if (state) {
    const v = describe(state, new Date().toISOString());
    console.log("");
    console.log(`${state.config.name}: ${state.members.length} members, ${naira(state.config.contribution)} per round, round ${v.currentRound ?? "-"} of ${v.rounds.length}`);
    console.log(`paid directly member to member: ${naira(v.totals.paidDirect)} · held in the middle: ${naira(v.totals.heldInMiddle)}`);
    console.log(`at risk if a collector stops paying: ${naira(v.totals.atRisk)} (covered by guarantors: ${naira(v.totals.atRiskCovered)})`);
  }
  console.log("");
  console.log(failed ? `${failed} check(s) failed` : "all checks passed");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(2);
});
