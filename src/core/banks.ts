/**
 * NIBSS Instant Payment (NIP) institution codes for the banks and wallets most
 * Nigerians transfer from. Snapshot of the public NIP list (cross-checked against
 * the SeerBit, Interswitch and Globus Bank lists).
 */
export interface Institution {
  code: string;
  name: string;
  /** extra spellings seen on receipts and alerts */
  aliases: string[];
}

export const INSTITUTIONS: Institution[] = [
  { code: "000014", name: "Access Bank", aliases: ["access"] },
  { code: "000005", name: "Access Bank (Diamond)", aliases: ["diamond"] },
  { code: "000010", name: "Ecobank", aliases: ["ecobank"] },
  { code: "000003", name: "FCMB", aliases: ["fcmb", "first city monument"] },
  { code: "000007", name: "Fidelity Bank", aliases: ["fidelity"] },
  { code: "000016", name: "First Bank", aliases: ["first bank", "firstbank", "fbn"] },
  { code: "000013", name: "GTBank", aliases: ["gtbank", "gtco", "guaranty trust", "gt bank"] },
  { code: "000002", name: "Keystone Bank", aliases: ["keystone"] },
  { code: "000008", name: "Polaris Bank", aliases: ["polaris"] },
  { code: "000023", name: "Providus Bank", aliases: ["providus"] },
  { code: "000012", name: "Stanbic IBTC", aliases: ["stanbic"] },
  { code: "000001", name: "Sterling Bank", aliases: ["sterling"] },
  { code: "000018", name: "Union Bank", aliases: ["union bank"] },
  { code: "000004", name: "UBA", aliases: ["uba", "united bank for africa"] },
  { code: "000011", name: "Unity Bank", aliases: ["unity"] },
  { code: "000017", name: "Wema Bank", aliases: ["wema", "alat"] },
  { code: "000015", name: "Zenith Bank", aliases: ["zenith"] },
  { code: "000006", name: "Jaiz Bank", aliases: ["jaiz"] },
  { code: "000026", name: "Taj Bank", aliases: ["taj"] },
  { code: "000027", name: "Globus Bank", aliases: ["globus"] },
  { code: "000029", name: "Lotus Bank", aliases: ["lotus"] },
  { code: "000030", name: "Parallex Bank", aliases: ["parallex"] },
  { code: "000031", name: "PremiumTrust Bank", aliases: ["premium trust", "premiumtrust"] },
  { code: "000036", name: "Optimus Bank", aliases: ["optimus"] },
  { code: "000025", name: "Titan Trust Bank", aliases: ["titan"] },
  { code: "100004", name: "OPay", aliases: ["opay", "paycom"] },
  { code: "090405", name: "Moniepoint", aliases: ["moniepoint", "monie point"] },
  { code: "100033", name: "PalmPay", aliases: ["palmpay", "palm pay"] },
  { code: "090267", name: "Kuda", aliases: ["kuda"] },
  { code: "100002", name: "Paga", aliases: ["paga"] },
  { code: "120001", name: "9PSB", aliases: ["9psb", "9 payment service"] },
  { code: "120003", name: "MoMo PSB", aliases: ["momo"] },
  { code: "120002", name: "HopePSB", aliases: ["hopepsb", "hope psb"] },
  { code: "090110", name: "VFD Microfinance Bank", aliases: ["vfd", "v bank", "vbank"] },
];

export function institutionByCode(code: string): Institution | undefined {
  return INSTITUTIONS.find((i) => i.code === code);
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** Match a free-text bank name ("GTBank Plc", "OPay Digital Services") to an institution. */
export function institutionByName(text: string | undefined): Institution | undefined {
  if (!text) return undefined;
  const t = norm(text);
  // longest alias first so "access bank (diamond)" beats "access"
  const candidates = INSTITUTIONS.flatMap((i) => [norm(i.name), ...i.aliases].map((a) => ({ i, a }))).sort(
    (x, y) => y.a.length - x.a.length,
  );
  return candidates.find(({ a }) => t.includes(a))?.i;
}

export interface SessionIdParts {
  institution?: Institution;
  institutionCode: string;
  /** encoded transfer time, interpreted as Lagos local time: YYYY-MM-DDTHH:MM:SS */
  localTime: string;
  sequence: string;
}

/**
 * A NIP session ID is 30 digits: the sending institution's code (6),
 * the transfer time YYMMDDHHMMSS (12), then a sequence (12).
 */
export function parseSessionId(raw: string | undefined): SessionIdParts | null {
  if (!raw) return null;
  const s = raw.replace(/\s+/g, "");
  if (!/^\d{30}$/.test(s)) return null;
  const code = s.slice(0, 6);
  const [yy, mm, dd, hh, mi, ss] = [6, 8, 10, 12, 14, 16].map((i) => s.slice(i, i + 2));
  const month = Number(mm);
  const day = Number(dd);
  if (month < 1 || month > 12 || day < 1 || day > 31 || Number(hh) > 23 || Number(mi) > 59 || Number(ss) > 59) {
    return null;
  }
  return {
    institution: institutionByCode(code),
    institutionCode: code,
    localTime: `20${yy}-${mm}-${dd}T${hh}:${mi}:${ss}`,
    sequence: s.slice(18),
  };
}
