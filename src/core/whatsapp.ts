export interface ChatMessage {
  index: number;
  /** Lagos local YYYY-MM-DDTHH:MM */
  at: string;
  author: string;
  text: string;
  media: boolean;
}

const ANDROID = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp]\.?[Mm]\.?)?\s+[-–]\s+([^:]{1,60}?):\s([\s\S]*)$/;
const IOS = /^\[(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp]\.?[Mm]\.?)?\]\s+([^:]{1,60}?):\s([\s\S]*)$/;
const MEDIA = /<media omitted>|<attached:|\(file attached\)|image omitted|\.jpg|\.jpeg|\.png|\.pdf/i;

interface RawHead {
  a: number;
  b: number;
  year: string;
  hour: number;
  minute: string;
  ampm?: string;
  author: string;
  text: string;
}

/**
 * Parse a WhatsApp "Export chat" text file (Android or iPhone format).
 * Nigerian phones write dates day-first; if any date has a first part above 12
 * the file is day-first, if any second part is above 12 it is month-first.
 */
export function parseWhatsAppExport(raw: string): ChatMessage[] {
  const lines = raw.replace(/[\u200e\u200f\u202a-\u202e]/g, "").replace(/\u202f|\u00a0/g, " ").split(/\r?\n/);
  const heads: (RawHead & { lines: string[] })[] = [];
  for (const line of lines) {
    const m = line.match(IOS) ?? line.match(ANDROID);
    if (m) {
      heads.push({
        a: Number(m[1]),
        b: Number(m[2]),
        year: m[3].length === 2 ? `20${m[3]}` : m[3],
        hour: Number(m[4]),
        minute: m[5],
        ampm: m[6]?.replace(/\./g, "").toUpperCase(),
        author: m[7].trim(),
        text: m[8],
        lines: [],
      });
    } else if (heads.length && line.trim()) {
      heads[heads.length - 1].lines.push(line);
    }
  }
  const monthFirst = heads.some((h) => h.b > 12) && !heads.some((h) => h.a > 12);
  return heads.map((h, index) => {
    const day = monthFirst ? h.b : h.a;
    const month = monthFirst ? h.a : h.b;
    let hour = h.hour;
    if (h.ampm === "PM" && hour < 12) hour += 12;
    if (h.ampm === "AM" && hour === 12) hour = 0;
    const text = [h.text, ...h.lines].join("\n").trim();
    return {
      index,
      at: `${h.year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${h.minute}`,
      author: h.author,
      text,
      media: MEDIA.test(text),
    };
  });
}

export interface ImportProposal {
  circleName?: string;
  contribution: number;
  frequency: "daily" | "weekly" | "monthly";
  /** member names in payout order (turn 1 first) */
  order: string[];
  payments: {
    round: number;
    payer: string;
    amount: number;
    /** message index the claim came from */
    message: number;
    confirmedByRecipient: boolean;
  }[];
}

export interface ImportIssue {
  kind: "missing" | "duplicate" | "amount" | "unknown-member" | "self-payment" | "unconfirmed" | "bad-round";
  round?: number;
  member?: string;
  detail: string;
  message?: number;
}

export interface ImportCell {
  status: "confirmed" | "claimed" | "missing" | "recipient";
  amount?: number;
  messages: number[];
}

export interface ImportReport {
  members: string[];
  rounds: number;
  /** matrix[round - 1][member] */
  matrix: Record<string, ImportCell>[];
  issues: ImportIssue[];
  counts: { claims: number; confirmed: number; missing: number; duplicates: number; mismatched: number };
}

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Turn the model's reading of an old chat into a checked record: every round
 * of the payout order against every member, with the gaps a notebook hides.
 * `throughRound` limits "missing" to rounds that should already be paid.
 */
export function reconcileImport(p: ImportProposal, throughRound = p.order.length): ImportReport {
  const members = p.order;
  const known = new Map(members.map((m) => [key(m), m]));
  const matrix: Record<string, ImportCell>[] = members.map((recipient) => {
    const row: Record<string, ImportCell> = {};
    for (const m of members) row[m] = m === recipient ? { status: "recipient", messages: [] } : { status: "missing", messages: [] };
    return row;
  });
  const issues: ImportIssue[] = [];
  let duplicates = 0;
  let mismatched = 0;

  for (const pay of p.payments) {
    const payer = known.get(key(pay.payer));
    if (!payer) {
      issues.push({ kind: "unknown-member", member: pay.payer, detail: `"${pay.payer}" is not in the payout list.`, message: pay.message });
      continue;
    }
    if (pay.round < 1 || pay.round > members.length) {
      issues.push({ kind: "bad-round", member: payer, detail: `A payment by ${payer} points at round ${pay.round}, which does not exist.`, message: pay.message });
      continue;
    }
    const recipient = members[pay.round - 1];
    if (payer === recipient) {
      issues.push({ kind: "self-payment", round: pay.round, member: payer, detail: `${payer} is the recipient of round ${pay.round}; a payment to themself was recorded.`, message: pay.message });
      continue;
    }
    const cell = matrix[pay.round - 1][payer];
    if (cell.status !== "missing") {
      duplicates++;
      issues.push({ kind: "duplicate", round: pay.round, member: payer, detail: `${payer} is recorded as paying ${recipient} twice in round ${pay.round}.`, message: pay.message });
      cell.messages.push(pay.message);
      continue;
    }
    cell.status = pay.confirmedByRecipient ? "confirmed" : "claimed";
    cell.amount = pay.amount;
    cell.messages.push(pay.message);
    if (Math.abs(pay.amount - p.contribution) > 0.01) {
      mismatched++;
      issues.push({ kind: "amount", round: pay.round, member: payer, detail: `${payer} paid ₦${pay.amount.toLocaleString("en-NG")} in round ${pay.round}; the contribution is ₦${p.contribution.toLocaleString("en-NG")}.`, message: pay.message });
    }
  }

  let missing = 0;
  let confirmed = 0;
  matrix.forEach((row, i) => {
    for (const [m, cell] of Object.entries(row)) {
      if (cell.status === "confirmed") confirmed++;
      if (i + 1 > throughRound) continue;
      if (cell.status === "missing") {
        missing++;
        issues.push({ kind: "missing", round: i + 1, member: m, detail: `No record of ${m} paying ${members[i]} in round ${i + 1}.` });
      } else if (cell.status === "claimed") {
        issues.push({ kind: "unconfirmed", round: i + 1, member: m, detail: `${m} says they paid ${members[i]} in round ${i + 1}; ${members[i]} never confirmed it.` });
      }
    }
  });

  return {
    members,
    rounds: members.length,
    matrix,
    issues,
    counts: { claims: p.payments.length, confirmed, missing, duplicates, mismatched },
  };
}
