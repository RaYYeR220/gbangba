import { describe, expect, it } from "vitest";
import { parseAlert } from "./alert";
import { parseWhatsAppExport, reconcileImport } from "./whatsapp";
import { compareModels } from "./compare";

describe("bank alert parser", () => {
  it("reads a GTBank-style SMS", () => {
    const a = parseAlert("Acct: 0******702\nAmt: NGN50,000.00 CR\nDesc: TRF FROM BOLANLE OKAFOR/OPAY\nAvail Bal: NGN212,400.00\nDate: 2026-12-19 09:14");
    expect(a).toMatchObject({ direction: "credit", amount: 50000, senderName: "BOLANLE OKAFOR", at: "2026-12-19T09:14", accountTail: "702" });
  });
  it("reads an app notification", () => {
    const a = parseAlert("You have received ₦50,000.00 from MUSA IBRAHIM on 19/12/2026 10:02 AM. Moniepoint");
    expect(a).toMatchObject({ direction: "credit", amount: 50000, senderName: "MUSA IBRAHIM", at: "2026-12-19T10:02", bank: "Moniepoint" });
  });
  it("knows a debit is not a payment to you", () => {
    expect(parseAlert("Debit Alert: Amt NGN2,000.00 DR to SHOPRITE").direction).toBe("debit");
  });
});

describe("WhatsApp export parser", () => {
  it("reads Android exports, joins multi-line messages and spots media", () => {
    const raw = [
      "19/11/2026, 09:14 - Mama Risi: Good morning all",
      "this week na Bola turn",
      "19/11/2026, 09:20 - Musa: I don send 50k to Bola ✅",
      "19/11/2026, 09:21 - Musa: IMG-20261119-WA0004.jpg (file attached)",
    ].join("\n");
    const m = parseWhatsAppExport(raw);
    expect(m).toHaveLength(3);
    expect(m[0]).toMatchObject({ author: "Mama Risi", at: "2026-11-19T09:14", text: "Good morning all\nthis week na Bola turn" });
    expect(m[2].media).toBe(true);
  });
  it("reads iPhone exports with 12-hour times", () => {
    const m = parseWhatsAppExport("[19/11/2026, 9:14:02 PM] Ngozi: Paid ✅\n[20/11/2026, 12:05:00 AM] Femi: Me too");
    expect(m.map((x) => x.at)).toEqual(["2026-11-19T21:14", "2026-11-20T00:05"]);
  });
  it("detects month-first dates", () => {
    const m = parseWhatsAppExport("11/19/26, 9:14 AM - A: x\n11/20/26, 9:14 AM - B: y");
    expect(m[0].at).toBe("2026-11-19T09:14");
  });
});

describe("import reconciliation", () => {
  const order = ["Risi", "Bola", "Musa", "Ngozi"];
  it("finds what the notebook hid: a missing payment, a double record and a wrong amount", () => {
    const r = reconcileImport(
      {
        contribution: 20_000,
        frequency: "weekly",
        order,
        payments: [
          { round: 1, payer: "Bola", amount: 20_000, message: 1, confirmedByRecipient: true },
          { round: 1, payer: "Musa", amount: 20_000, message: 2, confirmedByRecipient: true },
          { round: 1, payer: "Ngozi", amount: 20_000, message: 3, confirmedByRecipient: true },
          { round: 2, payer: "Risi", amount: 20_000, message: 4, confirmedByRecipient: true },
          { round: 2, payer: "Risi", amount: 20_000, message: 5, confirmedByRecipient: true },
          { round: 2, payer: "Musa", amount: 15_000, message: 6, confirmedByRecipient: false },
        ],
      },
      2,
    );
    expect(r.counts).toMatchObject({ duplicates: 1, mismatched: 1, missing: 1 });
    expect(r.issues.find((i) => i.kind === "missing")).toMatchObject({ round: 2, member: "Ngozi" });
    expect(r.issues.find((i) => i.kind === "unconfirmed")).toMatchObject({ round: 2, member: "Musa" });
    expect(r.matrix[0].Risi.status).toBe("recipient");
  });
});

describe("where the money sits", () => {
  it("pins the comparison for 12 members at ₦50,000 with 6 guaranteed turns", () => {
    const [treasurer, notebook, gbangba] = compareModels({ members: 12, contribution: 50_000, guaranteedSlots: 6 });
    expect(treasurer.peakCustody).toBe(600_000);
    expect(treasurer.throughMiddlePerCycle).toBe(7_200_000);
    expect(notebook.peakCustody).toBe(0);
    expect(notebook.worstLoss).toBe(550_000);
    expect(notebook.expectedLoss).toBe(275_000);
    expect(gbangba.peakCustody).toBe(0);
    expect(gbangba.worstLoss).toBe(250_000);
    expect(gbangba.expectedLoss).toBe(62_500);
  });
});
