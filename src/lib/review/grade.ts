// How each decision of a review is graded for display, finer than its verdict, in the manner of
// a chess engine's move classes: the verdict decides the band and the size of the loss splits it.
// Derived from what reviews keep, so reviews written before it are graded too. Pure.
import type { Unit } from "../score";
import type { Verdict } from "./odds";
import { BANDS, levelOf } from "./odds";
import type { Review } from "./prompt";

/**
 * Best first. `good`: a call better than any the system would think of. `best`: the call the system
 * makes, or a call or card that gives up nothing. `fine`: one that gives up less than the band
 * allows. `close`: one that gives up more on average, but not enough to hold against it. `blunder`:
 * a mistake whose loss is large (BANDS' `large`), or a call whose stake is.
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

/** A loss alone, as each of the cards that could have been played is shown. */
export function gradeOfLoss(loss: number, sure: number, unit: Unit): Grade {
  const bands = BANDS[unit];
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

/**
 * A call of the user's: a mistake is a blunder when its stake is large. A sound one was compared
 * only where the system left a choice; without a comparison nothing could have been better.
 */
export function gradeOfCall(
  b: Pick<Review["bidding"][number], "verdict" | "stake" | "sim">,
): Grade {
  if (b.verdict === "mistake") {
    return b.stake?.level === "large" ? "blunder" : "mistake";
  }
  if (b.verdict !== "fine") {
    return b.verdict;
  }
  const loss = Math.max(0, ...(b.sim?.options.map((o) => o.gain) ?? []));
  return loss === 0 || !b.sim ? "best" : levelOf(loss, BANDS[b.sim.unit]) > 0 ? "close" : "fine";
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
