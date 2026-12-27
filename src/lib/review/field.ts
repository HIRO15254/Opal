// How the other tables of the field may be expected to do on a deal, and what a result is worth
// against them. For a card they are taken to play the same contract, for a call one of those the
// calls compared lead to: what the field was really in is known only afterwards and has no part in
// a verdict. Pure.
import type { Strain } from "../bridge";
import type { Counted } from "../score";
import { imps } from "../score";

// The solver's estimates (tricks.ts) are off by about this many tricks, so each stands for the
// tricks around it.
const OFF = 0.6;
const AROUND = [-2, -1, 0, 1, 2];

/** Declarer's tricks an estimate stands for, by how likely they are (not adding up to 1). */
export const tricksAround = (estimate: number) => {
  const middle = Math.round(estimate);
  return AROUND.map((step) => {
    const off = (middle + step - estimate) / OFF;
    return {
      tricks: Math.min(13, Math.max(0, middle + step)),
      weight: Math.exp((-off * off) / 2),
    };
  });
};

/**
 * How many tables in a hundred took three tricks fewer than double dummy, two fewer, and so on up
 * to three more, in the fields of 280 of the user's boards (docs/bridge.md).
 */
const TABLES = { notrump: [4, 7, 20, 42, 19, 5, 3], suit: [2, 5, 19, 55, 16, 2, 1] };

/** The share of the field by declarer's tricks, when double dummy is estimated to give so many. */
export function fieldAround(strain: Strain, estimate: number): Array<number> {
  const tables = TABLES[strain === "NT" ? "notrump" : "suit"];
  const field = Array.from({ length: 14 }, () => 0);
  let whole = 0;
  for (const { tricks, weight } of tricksAround(estimate)) {
    tables.forEach((n, i) => {
      field[Math.min(13, Math.max(0, tricks + i - 3))] += weight * n;
      whole += weight * n;
    });
  }
  return field.map((n) => n / whole);
}

/** A result of other tables: the user's side's score, and the share of the field that has it. */
export interface Table {
  score: number;
  share: number;
}

/** The share of the matchpoints a score gets: the tables below it, and half of those level. */
export const matchpoints = (score: number, field: Array<Table>): number =>
  field.reduce(
    (sum, t) => sum + (score > t.score ? t.share : score === t.score ? t.share / 2 : 0),
    0,
  );

/**
 * What each number of declarer's tricks is worth against the field, from the scores they give the
 * user's side: the share of the matchpoints, or the IMPs against the field's average score.
 */
export function worthIn(field: Array<number>, scores: Array<number>, unit: Counted): Array<number> {
  const tables = field.map((share, i) => ({ score: scores[i], share }));
  if (unit === "pct") {
    return scores.map((score) => matchpoints(score, tables));
  }
  const average = tables.reduce((sum, t) => sum + t.share * t.score, 0);
  return scores.map((score) => imps(score - average));
}
