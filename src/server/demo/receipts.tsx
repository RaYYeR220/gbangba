import "server-only";
import { ImageResponse } from "next/og";
import { loadState } from "../repo";
import { PEOPLE, accountNameOf } from "./people";
import { demoSessionId } from "./seed";
import { recipientOf } from "@/core/state";

export type SampleKind = "genuine" | "edited-time" | "wrong-account" | "reused";

export const SAMPLE_KINDS: { kind: SampleKind; label: string; expect: string }[] = [
  { kind: "genuine", label: "A real-looking receipt", expect: "checks pass" },
  { kind: "edited-time", label: "Receipt with an edited time", expect: "the time inside the session ID gives it away" },
  { kind: "wrong-account", label: "Paid to the wrong person", expect: "account and name don't match the collector" },
  { kind: "reused", label: "Last week's receipt, shown again", expect: "the session ID was already used" },
];

const p2 = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function printed(ms: number) {
  const t = new Date(ms + 3600_000);
  return `${p2(t.getUTCDate())} ${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}, ${p2(t.getUTCHours())}:${p2(t.getUTCMinutes())}`;
}

/**
 * Unbranded sample receipts for the demo group only: no bank logos or styling,
 * a SAMPLE watermark, and demo account numbers that are not real accounts.
 * They exist so a visitor can watch the receipt checks work without a real transfer.
 */
export async function sampleReceiptPng(circleId: string, payerId: string, round: number, kind: SampleKind): Promise<Uint8Array> {
  const { state } = await loadState(circleId);
  const payer = PEOPLE.find((p) => p.id === payerId);
  if (!payer) throw new Error("not a demo member");
  const recipient = PEOPLE.find((p) => p.id === recipientOf(state, round))!;
  const now = Date.now() - 4 * 60_000;
  let sentMs = now;
  let shownMs = now;
  let beneficiary = recipient;
  let sessionId = demoSessionId(payer.bankCode, sentMs, `sample:${round}:${payerId}:${Math.floor(now / 3600_000)}`);
  if (kind === "edited-time") {
    sentMs = now - 3 * 86_400_000 - 5 * 3600_000; // a transfer from days ago, re-dated to today
    sessionId = demoSessionId(payer.bankCode, sentMs, `sample-old:${round}:${payerId}`);
  } else if (kind === "wrong-account") {
    beneficiary = PEOPLE.find((p) => p.id !== recipient.id && p.id !== payer.id)!;
  } else if (kind === "reused") {
    const earlier = state.payments
      .slice(0, round - 1)
      .map((r) => r[payerId])
      .reverse()
      .find((p) => p?.sessionId);
    if (earlier?.sessionId) {
      sessionId = earlier.sessionId;
      const s = earlier.sessionId;
      sentMs = Date.UTC(2000 + Number(s.slice(6, 8)), Number(s.slice(8, 10)) - 1, Number(s.slice(10, 12)), Number(s.slice(12, 14)), Number(s.slice(14, 16))) - 3600_000;
      shownMs = sentMs;
    }
  }
  const acct = beneficiary.accountNumber;
  const rows: [string, string][] = [
    ["Amount", "NGN 20,000.00"],
    ["Status", "Successful"],
    ["Date", printed(shownMs)],
    ["Sender", `${accountNameOf(payer)} · ${payer.bankName}`],
    ["Beneficiary", accountNameOf(beneficiary)],
    ["Beneficiary bank", beneficiary.bankName],
    ["Account", `${acct.slice(0, 3)}****${acct.slice(-3)}`],
    ["Session ID", sessionId],
    ["Narration", `Ajo round ${round}`],
  ];
  const img = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#fbfbf9", padding: "44px 48px", fontSize: 26, color: "#1b1d1c", position: "relative" }}>
        <div style={{ display: "flex", fontSize: 30, fontWeight: 700, marginBottom: 8 }}>Transfer receipt</div>
        <div style={{ display: "flex", fontSize: 20, color: "#6b6f6c", marginBottom: 28 }}>Sample for the Gbangba demo group</div>
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "13px 0", borderBottom: "1px solid #e4e4df" }}>
            <div style={{ display: "flex", color: "#6b6f6c" }}>{k}</div>
            <div style={{ display: "flex", fontWeight: 600, fontSize: k === "Session ID" ? 22 : 26 }}>{v}</div>
          </div>
        ))}
        <div style={{ position: "absolute", top: 330, left: -40, width: 900, display: "flex", justifyContent: "center", transform: "rotate(-24deg)", fontSize: 78, fontWeight: 800, color: "rgba(200, 40, 40, 0.16)", letterSpacing: 6 }}>
          SAMPLE · NOT REAL
        </div>
      </div>
    ),
    { width: 760, height: 860 },
  );
  return new Uint8Array(await img.arrayBuffer());
}
