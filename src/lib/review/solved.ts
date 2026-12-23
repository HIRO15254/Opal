// What is computed of a board and the review made of it, without Claude: the board as the user saw
// it, the odds of every card, the comparison of every call, and the verdicts they give. The solver
// is passed in; the server runs it from a queue (backlog.ts).
import { z } from "zod";
import { parseContract, parsePlay, toSeat, toSeatOrNull } from "../bridge";
import { unitOf } from "../score";
import { judgeCall } from "./calls";
import type { PlaySolver } from "./dd";
import { analysePlay } from "./dd";
import { buildFacts } from "./facts";
import type { Claim, Info, ReadCard, ReviewBoard } from "./info";
import { buildInfo, listCalls } from "./info";
import type { Odds, Pause } from "./odds";
import { analyseOdds } from "./odds";
import type { Review } from "./prompt";
import { computedOf } from "./prompt";
import type { Sim } from "./sim";
import { simulateCall } from "./sim";
import { readCalls } from "./system";

/**
 * Raised whenever the systems, the odds or the verdicts change enough to compute every board
 * again. Reviews Claude wrote are left as they are.
 */
export const ENGINE = 5;
/**
 * The first ENGINE with the odds of today (odds.ts, leads.ts, dds.wasm): what they gave is taken
 * over where the claims are the same, for the odds take most of the time a board does. Set to
 * ENGINE whenever the odds change.
 */
const ODDS_SINCE = 2;
/** The same for the comparisons of the calls (sim.ts, system.ts). */
const SIMS_SINCE = 3;
/** Stands for the model in reviews that Claude did not write. */
export const AUTO = "auto";

const CardName = z.string().regex(/^[SHDC][2-9TJQKA]$/);
const SeatName = z.enum(["N", "E", "S", "W"]);
const Tricks = z.number().min(0).max(13);
const Chance = z.number().min(0).max(1);
// A loss in IMPs, in the net share of deals or in tricks; it can be a little below zero.
const Loss = z.number().min(-24).max(24);
const SuitName = z.enum(["S", "H", "D", "C"]);
const Holding = z.string().regex(/^[2-9TJQKA]{0,13}$/);
/** The odds of a decision, as the solver lab sends them. */
const OddsOf = z.object({
  deals: z.number().int().min(1).max(8000),
  loose: z.number().int().min(0).max(8000),
  // Odds the lab kept from before the scoring was used have no unit.
  unit: z.enum(["imp", "mp"]).optional(),
  options: z
    .array(z.object({ card: CardName, tricks: Tricks, goal: Chance, loss: Loss, sure: Loss }))
    .min(1)
    .max(13),
  seats: z
    .array(
      z.object({
        seat: SeatName,
        hcp: z.tuple([z.number().int().min(0).max(37), z.number().int().min(0).max(37)]),
        lengths: z
          .array(
            z.object({
              suit: SuitName,
              length: z.number().int().min(0).max(13),
              chance: Chance,
            }),
          )
          .max(4),
      }),
    )
    .max(3),
  honors: z.array(z.object({ card: CardName, seat: SeatName, chance: Chance })).max(20),
  why: z
    .object({
      against: CardName,
      when: z.union([
        z.object({ seat: SeatName, card: CardName, holds: z.boolean() }),
        z.object({
          seat: SeatName,
          suit: SuitName,
          length: z.tuple([z.number().int().min(0).max(13), z.number().int().min(0).max(13)]),
        }),
      ]),
      share: Chance,
      loss: Loss,
      otherwise: Loss,
      example: z.object({
        hands: z
          .array(
            z.object({
              seat: SeatName,
              hand: z.object({ S: Holding, H: Holding, D: Holding, C: Holding }),
            }),
          )
          .max(3),
        played: Tricks,
        best: Tricks,
      }),
    })
    .nullable()
    .optional(),
});

const Certain = z.enum(["agreed", "inferred"]);
const Points = z.tuple([z.number().int().min(0).max(37), z.number().int().min(0).max(37)]);
const Length = z.tuple([z.number().int().min(0).max(13), z.number().int().min(0).max(13)]);
// Settings are typed in number fields that clamp only on blur, so anything sensible is kept.
const Setting = z.number().min(0).max(10_000);

/** What the solver lab keeps of a board between visits (SavedLab). */
export const SAVED_LAB = z.object({
  switched: z
    .array(z.object({ id: z.string().max(10), on: z.boolean(), certainty: Certain }))
    .max(300),
  added: z
    .array(
      z.object({
        id: z.string().max(10),
        seat: SeatName,
        certainty: Certain,
        on: z.boolean(),
        shows: z.object({
          hcp: Points.optional(),
          length: z
            .object({
              S: Length.optional(),
              H: Length.optional(),
              D: Length.optional(),
              C: Length.optional(),
            })
            .optional(),
          balanced: z.literal(true).optional(),
        }),
      }),
    )
    .max(100),
  settings: z.object({
    deals: Setting,
    agreed: Setting,
    inferred: Setting,
    fine: Setting,
    mistake: Setting,
    unit: z.enum(["imp", "mp"]).optional(),
  }),
  results: z
    .array(
      z.object({
        n: z.number().int().min(1).max(52),
        odds: OddsOf,
        ms: z.number().min(0).nullable(),
      }),
    )
    .max(52),
});

/** The numbers of a board. A board half computed has the first of each. */
export interface Solved {
  /** Per call of the user, in order; null where there is nothing to compare. */
  sims: Array<Sim | null>;
  /** One per decision in the play, in order. */
  odds: Array<Odds>;
}

/** What the numbers of a review are, in the order they are kept in. */
export const keptSims = (sims: Array<Sim | null>): Array<Sim> => sims.flatMap((x) => x ?? []);

/**
 * Whether computing the odds again would give the same: the deals are drawn from the claims, by
 * the same chance every time.
 */
export const sameOdds = (
  saved: { claims: Array<Claim> | null; odds: Array<Odds> },
  info: Info,
  scoring: string,
): boolean =>
  saved.odds.length === info.views.length &&
  saved.odds.every((o) => o.unit === unitOf(scoring)) &&
  JSON.stringify(saved.claims) === JSON.stringify(info.claims);

/** The numbers a saved review was made from that still hold; null when none do. */
export function savedNumbers(
  saved: {
    engine: number | null;
    review: Review | null;
    claims: Array<Claim> | null;
    odds: Array<Odds> | null;
  } | null,
  info: Info,
  scoring: string,
): Solved | null {
  if (!saved?.engine || !saved.review || !saved.odds) {
    return null;
  }
  const { engine, review, claims, odds } = saved;
  if (engine !== ENGINE && !(engine >= ODDS_SINCE && sameOdds({ claims, odds }, info, scoring))) {
    return null;
  }
  // In the order of the calls; Claude answers in any.
  const calls = [...review.bidding].sort((a, b) => a.call - b.call);
  return { sims: engine >= SIMS_SINCE ? calls.map((b) => b.sim ?? null) : [], odds };
}

/** Whether every number of the board is there, so that only its verdicts are to be made. */
export const isWhole = (info: Info, solved: Solved | null): boolean =>
  solved !== null &&
  solved.sims.length >= info.calls.filter((c) => c.hero).length &&
  solved.odds.length >= info.views.length;

/** Deals drawn for each decision in the play. */
const DEALS = 100;

/**
 * The board with what each call of its auction shows and what each card cost double dummy; null
 * when it has no hands, contract or auction to judge.
 */
export function readBoard(
  solver: PlaySolver,
  board: ReviewBoard,
  heroSeat: string,
): { info: Info; reading: Array<ReadCard> } | null {
  const hero = toSeat(heroSeat, "S");
  const auction = listCalls(board.auction);
  const contract = parseContract(board.contract);
  const declarer = toSeatOrNull(board.declarer);
  if (!auction || !contract || !declarer) {
    return null;
  }
  const reading = readCalls(auction.calls, hero);
  const cards = analysePlay(solver, {
    deal: board.deal,
    trump: contract.strain,
    declarer,
    tricks: parsePlay(board.play, contract.strain),
  });
  const info = buildInfo({ board, hero, cards, read: reading });
  return info && { info, reading };
}

/**
 * Computes what `from` still lacks, a decision at a time. After each one `goOn` is given what
 * there is, to keep it; the work stops when it says no. Null when it was stopped.
 */
export async function solveBoard(a: {
  solver: PlaySolver;
  info: Info;
  scoring: string;
  from?: Solved | null;
  goOn?: (solved: Solved) => Promise<boolean>;
  pause?: Pause;
}): Promise<Solved | null> {
  const { solver, info, pause } = a;
  const unit = unitOf(a.scoring);
  const calls = info.calls.filter((c) => c.hero);
  // Pushed to and handed over as they are.
  const solved: Solved = { sims: [...(a.from?.sims ?? [])], odds: [...(a.from?.odds ?? [])] };
  while (solved.sims.length < calls.length || solved.odds.length < info.views.length) {
    const call = calls.at(solved.sims.length);
    if (call) {
      solved.sims.push(await simulateCall(solver, info, call.n, unit, undefined, undefined, pause));
    } else {
      const view = info.views[solved.odds.length];
      const found = await analyseOdds(
        solver,
        { ...info, views: [view] },
        unit,
        DEALS,
        undefined,
        pause,
      );
      solved.odds.push(...found.values());
    }
    const more = (await a.goOn?.(solved)) ?? true;
    if (!more) {
      return null;
    }
  }
  return solved;
}

const SILENT = { known: "", follows: "", conflict: "" };

/** The review as computed: the verdicts with the numbers behind them. */
export function autoReview(info: Info, scoring: string, solved: Solved): Review {
  const sims = keptSims(solved.sims);
  const facts = buildFacts({ info, scoring, odds: solved.odds, sims });
  return {
    summary: { bidding: "", play: "" },
    bidding: info.calls.flatMap((c) =>
      c.hero
        ? [judgeCall(info, c.n, unitOf(scoring), sims.find((s) => s.call === c.n) ?? null)]
        : [],
    ),
    play: facts.cards.flatMap((c) =>
      c.judged
        ? [
            {
              ...computedOf(c, c.judged),
              card: c.n,
              reasoning: SILENT,
              because: [],
              knowledge: c.judged.rule && !c.judged.rule.kept ? [c.judged.rule.id] : [],
            },
          ]
        : [],
    ),
    lessons: [],
  };
}
