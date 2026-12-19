import "server-only";
import { DRAND_CHAIN, verifyBeacon, type DrandBeacon } from "@/core/draw";

const RELAYS = ["https://api.drand.sh", "https://api2.drand.sh", "https://drand.cloudflare.com"];

async function get(path: string): Promise<DrandBeacon> {
  let last: unknown;
  for (const relay of RELAYS) {
    try {
      const res = await fetch(`${relay}/${DRAND_CHAIN}/public/${path}`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
      if (res.status === 425 || res.status === 404) throw new Error("not yet");
      if (!res.ok) throw new Error(`drand ${res.status}`);
      const b = (await res.json()) as DrandBeacon;
      if (!verifyBeacon(b)) throw new Error("drand beacon failed BLS verification");
      return b;
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error("drand unreachable");
}

export const latestBeacon = () => get("latest");

/** null while the round is still in the future */
export async function beaconForRound(round: number): Promise<DrandBeacon | null> {
  try {
    return await get(String(round));
  } catch (e) {
    if (e instanceof Error && e.message === "not yet") return null;
    throw e;
  }
}
