/**
 * Where the money sits, three ways, on the same circle. Pure arithmetic: every
 * figure on the comparison page comes from here, and the tests pin them.
 */
export interface CompareInput {
  members: number;
  contribution: number;
  /** how many of the earliest turns need an accepted guarantor (Gbangba only) */
  guaranteedSlots: number;
}

export interface ModelResult {
  id: "treasurer" | "notebook" | "gbangba";
  name: string;
  /** most money resting with one person who is not its owner, at any moment */
  peakCustody: number;
  /** money that passes through a middle person over one full cycle */
  throughMiddlePerCycle: number;
  /** loss to the group if the member at turn k collects and then stops paying, k = 1..N */
  lossIfVanishAtTurn: number[];
  worstLoss: number;
  /** average over k of the loss, one vanisher at a random turn */
  expectedLoss: number;
  /** who can show a disputed payment happened */
  proof: string;
  /** when the group finds out about a missed payment */
  noticed: string;
}

export function compareModels({ members: n, contribution: c, guaranteedSlots: g }: CompareInput): ModelResult[] {
  const turns = Array.from({ length: n }, (_, i) => i + 1);
  // after collecting at turn k, the member still owes the n - k later rounds
  const owed = turns.map((k) => (n - k) * c);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  const treasurer: ModelResult = {
    id: "treasurer",
    name: "A treasurer holds the pot",
    peakCustody: n * c,
    throughMiddlePerCycle: n * n * c,
    lossIfVanishAtTurn: owed,
    worstLoss: Math.max(n * c, ...owed),
    expectedLoss: avg(owed),
    proof: "The treasurer's notebook",
    noticed: "On payout day, when the money is not there",
  };

  const notebook: ModelResult = {
    id: "notebook",
    name: "Pay the recipient directly, keep a list",
    peakCustody: 0,
    throughMiddlePerCycle: 0,
    lossIfVanishAtTurn: owed,
    worstLoss: Math.max(...owed),
    expectedLoss: avg(owed),
    proof: "Screenshots in the group chat",
    noticed: "When someone checks the list",
  };

  // Gbangba: the first g turns go to members whose guarantor accepted, so a
  // vanisher at those turns is covered; later turns owe less by construction.
  const gLoss = turns.map((k) => (k <= g ? 0 : (n - k) * c));
  const gbangba: ModelResult = {
    id: "gbangba",
    name: "Gbangba",
    peakCustody: 0,
    throughMiddlePerCycle: 0,
    lossIfVanishAtTurn: gLoss,
    worstLoss: Math.max(...gLoss),
    expectedLoss: avg(gLoss),
    proof: "Both sides confirm; the record cannot be quietly changed",
    noticed: "The moment the grace period ends",
  };

  return [treasurer, notebook, gbangba];
}
