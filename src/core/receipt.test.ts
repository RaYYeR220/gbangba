import { describe, expect, it } from "vitest";
import { accountDigitsMatch, checkReceipt, nameOverlap } from "./receipt";
import { parseSessionId, institutionByName } from "./banks";
import type { ReceiptFields } from "./types";

const recipient = { bankCode: "090405", bankName: "Moniepoint", accountNumber: "8123456702", accountName: "RISIKAT ADEBAYO" };
const expectation = {
  amount: 50_000,
  recipient,
  opensAt: "2026-12-12T22:59:00.000Z",
  nowIso: "2026-12-19T12:00:00.000Z",
  usedSessionIds: new Set<string>(["100004261218094500111122223333"]),
};

const genuine: ReceiptFields = {
  amount: 50_000,
  status: "Successful",
  dateTime: "2026-12-19T09:14",
  senderName: "BOLANLE OKAFOR",
  senderBank: "OPay",
  beneficiaryName: "Risikat Adebayo",
  beneficiaryBank: "Moniepoint MFB",
  beneficiaryAccount: "812****702",
  sessionId: "100004261219091402555566667777",
};

describe("NIP session IDs", () => {
  it("reads the sending institution and the time inside the ID", () => {
    const p = parseSessionId("100004261219091402555566667777")!;
    expect(p.institution?.name).toBe("OPay");
    expect(p.localTime).toBe("2026-12-19T09:14:02");
  });
  it("rejects wrong lengths and impossible dates", () => {
    expect(parseSessionId("12345")).toBeNull();
    expect(parseSessionId("100004261319091402555566667777")).toBeNull(); // month 13
  });
  it("matches bank names as receipts print them", () => {
    expect(institutionByName("Guaranty Trust Bank Plc")?.code).toBe("000013");
    expect(institutionByName("OPay Digital Services Limited")?.code).toBe("100004");
    expect(institutionByName("MONIEPOINT MFB")?.code).toBe("090405");
  });
});

describe("receipt checks", () => {
  it("passes a consistent receipt", () => {
    const r = checkReceipt(genuine, expectation);
    expect(r.verdict).toBe("consistent");
    expect(r.checks.filter((c) => c.result === "fail")).toEqual([]);
  });

  it("flags money sent to the wrong account", () => {
    const r = checkReceipt({ ...genuine, beneficiaryAccount: "8123450099", beneficiaryName: "TUNDE BELLO" }, expectation);
    expect(r.verdict).toBe("suspicious");
    expect(r.checks.find((c) => c.id === "account")?.result).toBe("fail");
    expect(r.checks.find((c) => c.id === "name")?.result).toBe("fail");
  });

  it("flags an edited amount", () => {
    const r = checkReceipt({ ...genuine, amount: 5_000 }, expectation);
    expect(r.checks.find((c) => c.id === "amount")?.result).toBe("fail");
  });

  it("flags a doctored date that no longer fits the session ID", () => {
    const r = checkReceipt({ ...genuine, dateTime: "2026-12-19T16:40" }, expectation);
    expect(r.checks.find((c) => c.id === "session-time")?.result).toBe("fail");
    expect(r.verdict).toBe("suspicious");
  });

  it("flags a session ID from another bank than the receipt claims", () => {
    const r = checkReceipt({ ...genuine, senderBank: "GTBank" }, expectation);
    expect(r.checks.find((c) => c.id === "session-bank")?.result).toBe("fail");
  });

  it("flags an old receipt shown again", () => {
    const r = checkReceipt({ ...genuine, sessionId: "100004261218094500111122223333", dateTime: "2026-12-18T09:45" }, expectation);
    expect(r.checks.find((c) => c.id === "reuse")?.result).toBe("fail");
  });

  it("flags a receipt from before the round opened", () => {
    const r = checkReceipt({ ...genuine, dateTime: "2026-12-01T09:14", sessionId: "100004261201091402555566667777" }, expectation);
    expect(r.checks.find((c) => c.id === "date")?.result).toBe("fail");
  });

  it("says incomplete, not consistent, when the key fields are unreadable", () => {
    const r = checkReceipt({ status: "Successful" }, expectation);
    expect(r.verdict).toBe("incomplete");
  });
});

describe("helpers", () => {
  it("compares masked account numbers by their visible digits", () => {
    expect(accountDigitsMatch("812****702", "8123456702")).toBe(true);
    expect(accountDigitsMatch("******6702", "8123456702")).toBe(true);
    expect(accountDigitsMatch("******6703", "8123456702")).toBe(false);
    expect(accountDigitsMatch("**", "8123456702")).toBeNull();
  });
  it("matches names in any order and case", () => {
    expect(nameOverlap("Adebayo, Risikat O.", "RISIKAT ADEBAYO")).toBe(1);
    expect(nameOverlap("Tunde Bello", "RISIKAT ADEBAYO")).toBe(0);
  });
});
