// The questions of a drill with everything needed to answer at once: every call or card that comes
// into question, graded the way the user's own boards are, with its loss and the reason. Pure and
// light: what the pages need. They are made in make.ts.
import type { Seat } from "../bridge";
import type { Grade } from "../review/grade";
import type { Odds } from "../review/odds";
import type { Counted, Scored } from "../score";

interface Common {
  unit: Scored;
  dealer: Seat;
  vulnerable: string;
  /** All four hands, "N:…". The page keeps the hidden ones to itself until they are asked for. */
  deal: string;
  calls: Array<string>;
  /** The deals the numbers were drawn from. */
  deals: number;
}

/** A call the user may choose, and what comes of it. */
export interface CallOption {
  call: string;
  grade: Grade;
  /** What it gives up against the best one, and the part clear of the sampling error. */
  loss: number;
  sure: number;
  /** The contract it most often leads to, how often, and how often that makes. */
  end: { contract: string; declarer: Seat; share: number; make: number };
  /** What the call shows where the hand does not fit it; what the hand should call instead. */
  conflict: string;
  follows: string;
}

export interface BidQuestion extends Common {
  kind: "bid";
  /** What the losses count; questions from before there was a field lack it: the scoring's. */
  counted?: Counted;
  /** The call the system has the hand make. */
  want: string;
  /** What the user knows, in a sentence. */
  known: string;
  /** The least loss first. */
  options: Array<CallOption>;
}

export interface LeadOption {
  card: string;
  grade: Grade;
  /** The lead agreement on its suit, and whether it keeps it. */
  rule: { id: string; kept: boolean } | null;
}

export interface LeadQuestion extends Common {
  kind: "lead";
  contract: string;
  declarer: Seat;
  /** The leads that give up least and keep the agreements. */
  indicated: Array<string>;
  options: Array<LeadOption>;
  odds: Odds;
}

export type Question = BidQuestion | LeadQuestion;

/** Where an auction ended, played double dummy on the real deal; no contract when passed out. */
export interface Ending {
  calls: Array<string>;
  contract: string | null;
  declarer: Seat | null;
  tricks: number | null;
  /** The user's side's score. */
  score: number;
}

/** How a chosen call or card was graded; null when it is not among the options. */
export function answerOf(q: Question, choice: string): { grade: Grade; loss: number } | null {
  if (q.kind === "bid") {
    return q.options.find((o) => o.call === choice) ?? null;
  }
  const option = q.options.find((o) => o.card === choice);
  const odds = q.odds.options.find((o) => o.card === choice);
  return option && odds ? { grade: option.grade, loss: odds.loss } : null;
}
