/**
 * Does Akọ̀wé find what a notebook hides? Five fictional ajo chats (English,
 * Pidgin, Yoruba, Hausa, Igbo; Android and iPhone exports) with planted
 * problems and an answer key. Akọ̀wé runs through the real /api/import
 * pipeline; the baseline is an English keyword search given the true payout
 * order. Both go through the same reconciliation.
 *
 *   pnpm eval:import http://localhost:3410
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseWhatsAppExport, reconcileImport, type ImportIssue, type ImportProposal } from "../src/core/whatsapp";

type Kind = ImportIssue["kind"];
interface Expected {
  kind: Kind;
  round: number;
  member: string;
}

const dir = join(process.cwd(), "eval");
const key = JSON.parse(readFileSync(join(dir, "answers.json"), "utf8")) as Record<string, Expected[]>;

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const GAP: Kind[] = ["missing", "unconfirmed"];

function score(found: ImportIssue[], expected: Expected[]) {
  const relevant = found.filter((i) => i.kind !== "unknown-member" && i.kind !== "bad-round");
  const same = (i: ImportIssue, e: Expected, lenient: boolean) =>
    i.round === e.round &&
    !!i.member &&
    norm(i.member) === norm(e.member) &&
    (i.kind === e.kind || (lenient && GAP.includes(i.kind) && GAP.includes(e.kind)));
  const hitsStrict = expected.filter((e) => relevant.some((i) => same(i, e, false))).length;
  const hits = expected.filter((e) => relevant.some((i) => same(i, e, true))).length;
  const falsePos = relevant.filter((i) => !expected.some((e) => same(i, e, true))).length;
  return { expected: expected.length, hits, hitsStrict, falsePos };
}

/** The naive baseline: English payment words + an amount + a member's name, with the true order handed to it. */
function keywordBaseline(text: string, order: string[], contribution: number): ImportProposal {
  const msgs = parseWhatsAppExport(text);
  const payments: ImportProposal["payments"] = [];
  const turn = (name: string) => order.findIndex((m) => norm(m) === norm(name)) + 1;
  for (const m of msgs) {
    const t = m.text;
    if (/\b(paid|sent|send|transferred|transfer)\b/i.test(t) && /\d/.test(t)) {
      const recipient = order.find((o) => norm(o) !== norm(m.author) && new RegExp(`\\b${o.split(" ")[0]}\\b`, "i").test(t));
      if (!recipient) continue;
      const a = t.match(/(?:₦|N)?\s?(\d[\d,]*)(k)?/i);
      const amount = a ? Number(a[1].replace(/,/g, "")) * (a[2] ? 1000 : 1) : contribution;
      payments.push({ round: turn(recipient), payer: m.author, amount, message: m.index, confirmedByRecipient: false });
    }
    if (/\b(received|receive|got)\b/i.test(t)) {
      for (const p of payments) if (norm(order[p.round - 1]) === norm(m.author)) p.confirmedByRecipient = true;
    }
  }
  return { contribution, frequency: "weekly", order, payments: payments.filter((p) => p.round > 0) };
}

async function main() {
  const base = process.argv[2] ?? "http://localhost:3410";
  const rows: { chat: string; akowe: ReturnType<typeof score>; baseline: ReturnType<typeof score>; seconds: number }[] = [];
  for (const file of readdirSync(join(dir, "chats")).sort()) {
    const text = readFileSync(join(dir, "chats", file), "utf8");
    const expected = key[file] ?? [];
    const t0 = Date.now();
    const res = await fetch(`${base}/api/import`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    const data = (await res.json()) as { proposal: ImportProposal; report: { issues: ImportIssue[] }; error?: string };
    if (!res.ok) throw new Error(`${file}: ${data.error}`);
    const seconds = (Date.now() - t0) / 1000;
    // the baseline gets the true order and amount for free
    const order = data.proposal.order;
    const lastRound = Math.max(...expected.map((e) => e.round));
    const baselineReport = reconcileImport(keywordBaseline(text, order, data.proposal.contribution), lastRound);
    rows.push({ chat: file, akowe: score(data.report.issues, expected), baseline: score(baselineReport.issues, expected), seconds });
    console.log(`${file}: Akọ̀wé ${rows.at(-1)!.akowe.hits}/${expected.length} (fp ${rows.at(-1)!.akowe.falsePos}) · keywords ${rows.at(-1)!.baseline.hits}/${expected.length} (fp ${rows.at(-1)!.baseline.falsePos}) · ${seconds.toFixed(1)}s`);
  }
  const sum = (k: "akowe" | "baseline", f: "hits" | "hitsStrict" | "falsePos" | "expected") => rows.reduce((a, r) => a + r[k][f], 0);
  const total = {
    planted: sum("akowe", "expected"),
    akowe: { found: sum("akowe", "hits"), foundExactKind: sum("akowe", "hitsStrict"), falsePositives: sum("akowe", "falsePos") },
    keywords: { found: sum("baseline", "hits"), foundExactKind: sum("baseline", "hitsStrict"), falsePositives: sum("baseline", "falsePos") },
    medianSeconds: rows.map((r) => r.seconds).sort((a, b) => a - b)[Math.floor(rows.length / 2)],
  };
  console.log("\n", JSON.stringify(total, null, 2));
  writeFileSync(join(dir, "results.json"), JSON.stringify({ ranAt: new Date().toISOString(), total, rows }, null, 2) + "\n");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
