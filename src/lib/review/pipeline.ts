// The browser's side of a board review: Claude reads the auction, the odds of every decision and
// the contracts another call would have led to are computed in the lab's Web Worker, and Claude
// writes the review from them. Browser only.
import { fetch } from "void/client";
import type { Seat } from "../bridge";
import { unitOf } from "../score";
import type { ReviewBoard } from "./info";
import { CONFIDENCE } from "./info";
import type { Lab } from "./lab";
import type { Odds } from "./odds";
import type { Sim } from "./sim";

export type Step =
  | { at: "reading" }
  | { at: "solving"; done: number; of: number }
  | { at: "writing" };

/** Deals drawn for each decision (a quarter of it before dummy is seen), and for each call. */
const DEALS = 200;
const SIM_DEALS = 100;

/**
 * Reviews a board and saves the review. `again` reads the auction again instead of reusing the
 * saved reading. Throws an Error whose message can be shown.
 */
export async function reviewBoard(a: {
  lab: Lab;
  id: number;
  board: ReviewBoard;
  hero: Seat;
  /** The tournament's scoring: MP | IMP | RAW. */
  scoring: string;
  again: boolean;
  onStep: (step: Step) => void;
}): Promise<void> {
  const params = { id: String(a.id) };
  a.onStep({ at: "reading" });
  const { reading, alternatives } = await fetch("/api/boards/[id]/reading", {
    method: "POST",
    params,
    body: { again: a.again },
  });
  const info = await a.lab.open(a.board, a.hero, reading);
  if (!info) {
    throw new Error("このボードにはレビューできるコントラクトかオークションがありません。");
  }
  const unit = unitOf(a.scoring);
  const calls = [...new Set(alternatives.map((x) => x.call))];
  const of = info.views.length + calls.length;
  const odds: Array<Odds> = [];
  // One decision at a time, so that the progress shows.
  for (const [i, view] of info.views.entries()) {
    a.onStep({ at: "solving", done: i, of });
    const solved = await a.lab.odds(
      { ...info, views: [view] },
      { unit, deals: DEALS, confidence: CONFIDENCE },
    );
    odds.push(solved.odds);
  }
  const sims: Array<Sim> = [];
  for (const [i, call] of calls.entries()) {
    a.onStep({ at: "solving", done: info.views.length + i, of });
    const sim = await a.lab.sim(
      { ...info, views: [] },
      call,
      alternatives.filter((x) => x.call === call),
      { unit, deals: SIM_DEALS, confidence: CONFIDENCE },
    );
    if (sim) {
      sims.push(sim);
    }
  }
  a.onStep({ at: "writing" });
  await fetch("/api/boards/[id]/review", {
    method: "POST",
    params,
    body: { cards: info.cards, odds, sims },
  });
}
