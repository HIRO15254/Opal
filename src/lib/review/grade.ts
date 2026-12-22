// How each decision of a review is graded for display, finer than its verdict, in the manner of
// a chess engine's move classes: the verdict decides the band and the size of the loss splits it.
// Derived from what reviews keep, so reviews written before it are graded too. Pure.
import type { Unit } from "../score";
import type { Bands, Verdict } from "./odds";
import { BANDS, levelOf } from "./odds";
import type { Review } from "./prompt";

/**
 * Best first. `good`: a call Claude found better than the obvious one. `best`: a card that gives
 * up nothing. `fine`: a sound call, or a card that gives up less than the band allows. `close`:
 * a card that gives up something on average, but within the sampling error. `blunder`: a mistake
 * whose loss is large (BANDS' `large`), or a call whose stake Claude rated large.
 */
export const GRADES = [
  "good",
  "best",
  "fine",
  "close",
  "questionable",
  "mistake",
  "blunder",
] as const;
export type Grade = (typeof GRADES)[number];

/** The grades worth a second look, worst first. */
export const DOUBTFUL_GRADES: ReadonlyArray<Grade> = ["blunder", "mistake", "questionable"];

/** A mistake is a blunder once what it gives up, clear of the sampling error, is large. */
const blunders = (sure: number, unit: Unit) => sure >= BANDS[unit].large;

/** A loss alone, as the lab shows each card at its own bands. */
export function gradeOfLoss(loss: number, sure: number, unit: Unit, bands: Bands): Grade {
  const level = levelOf(sure, bands);
  if (level === 2) {
    return blunders(sure, unit) ? "blunder" : "mistake";
  }
  if (level === 1) {
    return "questionable";
  }
  return levelOf(loss, bands) > 0 ? "close" : loss > 0 ? "fine" : "best";
}

/** A card the user chose; without a unit, the loss is in expected tricks. */
export function gradeOfCard(p: {
  verdict: Verdict;
  loss: number;
  sure: number;
  unit?: Unit;
  unsettled?: boolean;
}): Grade {
  switch (p.verdict) {
    case "mistake": {
      return blunders(p.sure, p.unit ?? "tricks") ? "blunder" : "mistake";
    }
    case "fine": {
      return p.unsettled ? "close" : p.loss > 0 ? "fine" : "best";
    }
    default: {
      return p.verdict;
    }
  }
}

/** A call of the user's: a mistake is a blunder when its stake is large. */
export function gradeOfCall(b: Pick<Review["bidding"][number], "verdict" | "stake">): Grade {
  return b.verdict === "mistake" && b.stake?.level === "large" ? "blunder" : b.verdict;
}

/** How many doubtful decisions of each kind a review found. */
export interface Tally {
  blunder: number;
  mistake: number;
  questionable: number;
}

/** What grading reads of a review. */
interface Graded {
  bidding: Array<Parameters<typeof gradeOfCall>[0] & { unread?: true }>;
  play: Array<Parameters<typeof gradeOfCard>[0]>;
}

export function tallyOf(review: Graded): Tally {
  const grades = gradesOf(review);
  const count = (g: Grade) => grades.filter((x) => x === g).length;
  return {
    blunder: count("blunder"),
    mistake: count("mistake"),
    questionable: count("questionable"),
  };
}

/** Every decision of a review, the calls first. */
export const gradesOf = (review: Graded): Array<Grade> => [
  ...review.bidding.flatMap((b) => (b.unread ? [] : [gradeOfCall(b)])),
  ...review.play.map(gradeOfCard),
];
