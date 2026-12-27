// Server only: what the saved reviews say across boards. Which boards were judged and how badly
// each went, and the decisions worth another look with the rules they come back to.
import { boardReviews, boards, tournaments } from "@schema";
import { and, asc, db, desc, eq, inArray, isNotNull, sql } from "void/db";
import { z } from "zod";
import type { Seat } from "../bridge";
import { parseContract, sameSide, toSeat, toSeatOrNull } from "../bridge";
import { tournamentName } from "../format";
import type { Grade, Tally } from "./grade";
import { DOUBTFUL_GRADES, gradeOfCall, gradeOfCard, tallyOf } from "./grade";
import type { ReviewBoard } from "./info";
import { listCalls } from "./info";
import { FRAMEWORK, ruleById, SAYC } from "./knowledge";
import { SEVERITIES, VERDICTS } from "./odds";
import type { DecisionKey, Review } from "./prompt";
import { AUTO } from "./solved";
import { boardKey } from "./store";
import { costOfCard } from "./words";

/** A board in a strip: its result, and what was found in it; null until it is computed. */
export interface BoardMark {
  id: number;
  boardNo: number;
  played: boolean;
  /** Of a knockout. */
  round: number | null;
  /** MP%, IMPs or points; at knockouts, IMPs against the other table. */
  score: number | null;
  review: Tally | null;
  /** Claude has written about it. */
  written: boolean;
}

/** What a board's result, its key and its mark are read from. */
export const MARK_COLUMNS = {
  id: boards.id,
  tournamentId: boards.tournamentId,
  boardNo: boards.boardNo,
  roundNumber: boards.roundNumber,
  status: boards.status,
  score: boards.score,
  impDelta: boards.impDelta,
  vulnerable: boards.vulnerable,
  deal: boards.deal,
  declarer: boards.declarer,
  contract: boards.contract,
  auction: boards.auction,
  play: boards.play,
};
/** What the list of a session's boards tells besides the marks (BoardList). */
export const ROW_COLUMNS = {
  ...MARK_COLUMNS,
  tricks: boards.tricks,
  rawScore: boards.rawScore,
  lead: boards.lead,
  matchBoardNumber: boards.matchBoardNumber,
  opponentContract: boards.opponentContract,
  opponentRawScore: boards.opponentRawScore,
};
interface MarkRow extends ReviewBoard {
  id: number;
  tournamentId: number;
  roundNumber: number | null;
  status: string;
  score: number | null;
  impDelta: number | null;
}

/** The board has what a review needs: a contract, its declarer and an auction. */
export const isReviewable = (b: Pick<ReviewBoard, "contract" | "declarer" | "auction">) =>
  Boolean(parseContract(b.contract) && toSeatOrNull(b.declarer) && listCalls(b.auction));

// D1 allows 100 bound parameters per statement.
const KEYS = 90;

// Only what grading needs leaves the database: the texts make up most of a review.
const bids = sql<string>`(select json_group_array(json_object('verdict', json_extract(value, '$.verdict'), 'level', json_extract(value, '$.stake.level'))) from json_each(${boardReviews.review}, '$.bidding'))`;
const cards = sql<string>`(select json_group_array(json_object('verdict', json_extract(value, '$.verdict'), 'loss', json_extract(value, '$.loss'), 'sure', json_extract(value, '$.sure'), 'unit', json_extract(value, '$.unit'))) from json_each(${boardReviews.review}, '$.play'))`;
const Bids = z.array(z.object({ verdict: z.enum(VERDICTS), level: z.enum(SEVERITIES).nullable() }));
const Cards = z.array(
  z.object({
    verdict: z.enum(VERDICTS),
    loss: z.number(),
    sure: z.number(),
    unit: z.enum(["imp", "mp", "pct", "tricks"]).nullable(),
  }),
);

type Found = Pick<BoardMark, "review" | "written">;

/** What was found in each board, by board key; only `keys` when they are few. */
async function findings(userId: string, keys: Array<string>): Promise<Map<string, Found>> {
  const rows = await db
    .select({
      key: boardReviews.boardKey,
      model: boardReviews.model,
      tally: boardReviews.tally,
      bids: sql<string | null>`case when ${boardReviews.tally} is null then ${bids} end`,
      cards: sql<string | null>`case when ${boardReviews.tally} is null then ${cards} end`,
    })
    .from(boardReviews)
    .where(
      and(
        eq(boardReviews.userId, userId),
        isNotNull(boardReviews.review),
        keys.length <= KEYS ? inArray(boardReviews.boardKey, keys) : undefined,
      ),
    );
  return new Map(
    rows.map((r) => [r.key, { review: r.tally ?? counted(r), written: r.model !== AUTO }]),
  );
}

/** The tally of a review from before it was kept beside it. */
function counted(r: { bids: string | null; cards: string | null }): Tally {
  return tallyOf({
    bidding: Bids.parse(JSON.parse(r.bids ?? "[]")).map(({ verdict, level }) => ({
      verdict,
      stake: level ? { level, text: "" } : undefined,
    })),
    play: Cards.parse(JSON.parse(r.cards ?? "[]")).map(({ unit, ...p }) => ({
      ...p,
      unit: unit ?? undefined,
    })),
  });
}

/** A board as the list shows it (BoardList), from its columns and its mark. */
export const rowOf = (
  b: Pick<
    typeof boards.$inferSelect,
    | "declarer"
    | "contract"
    | "tricks"
    | "rawScore"
    | "lead"
    | "matchBoardNumber"
    | "opponentContract"
    | "opponentRawScore"
  >,
  { key: _key, ...mark }: BoardMark & { key: string },
) => ({
  ...mark,
  declarer: b.declarer,
  contract: b.contract,
  tricks: b.tricks,
  rawScore: b.rawScore,
  lead: b.lead,
  matchBoardNumber: b.matchBoardNumber,
  opponentContract: b.opponentContract,
  opponentRawScore: b.opponentRawScore,
});

/** The rows' marks and keys, in the order given. */
export async function markBoards(
  userId: string,
  rows: Array<{ board: MarkRow; heroSeat: string; knockout: boolean }>,
): Promise<Array<BoardMark & { key: string }>> {
  const keys = await Promise.all(rows.map((r) => boardKey(r.board, r.heroSeat)));
  const found = keys.length > 0 ? await findings(userId, keys) : new Map<string, Found>();
  return rows.map(({ board: b, knockout }, i) => ({
    id: b.id,
    boardNo: b.boardNo,
    played: b.status !== "NO_CONTRACT_OR_PLAY",
    round: b.roundNumber,
    score: knockout ? b.impDelta : b.score,
    review: found.get(keys[i])?.review ?? null,
    written: found.get(keys[i])?.written ?? false,
    key: keys[i],
  }));
}

/** The user's boards with their marks, by tournament; of every one, or of those in `only`. */
export async function listMarks(
  userId: string,
  only?: Array<number>,
): Promise<Map<number, Array<BoardMark>>> {
  const rows = await db
    .select({ board: MARK_COLUMNS, heroSeat: tournaments.heroSeat, kind: tournaments.kind })
    .from(boards)
    .innerJoin(tournaments, eq(boards.tournamentId, tournaments.id))
    .where(and(eq(tournaments.userId, userId), only && inArray(tournaments.id, only)))
    .orderBy(asc(boards.boardNo));
  const marks = await markBoards(
    userId,
    rows.map((r) => ({
      board: r.board,
      heroSeat: r.heroSeat,
      knockout: r.kind === "KNOCKOUT",
    })),
  );
  const byTournament = new Map<number, Array<BoardMark>>();
  marks.forEach(({ key: _key, ...mark }, i) => {
    const id = rows[i].board.tournamentId;
    const list = byTournament.get(id);
    if (list) {
      list.push(mark);
    } else {
      byTournament.set(id, [mark]);
    }
  });
  return byTournament;
}

/** The parts of the game a decision belongs to. */
export type Phase = "bidding" | "lead" | "declarer" | "defence";

/** A doubtful decision, as the list of them shows it. */
export interface Doubt {
  boardId: number;
  boardNo: number;
  tournament: string;
  date: string;
  contract: string | null;
  declarer: string | null;
  key: DecisionKey;
  phase: Phase;
  grade: Grade;
  /** The call or card chosen, and what the review recommends. */
  chosen: string;
  indicated: Array<string>;
  /** What it cost in a few words; "" when nothing was measured. */
  cost: string;
  /** The rules it comes back to. */
  rules: Array<string>;
}

export interface Journal {
  /** The boards it is drawn from: the latest ones. */
  boards: number;
  decisions: number;
  /** The grades of every decision, by the part of the game. */
  phases: Array<{ phase: Phase; grades: Partial<Record<Grade, number>>; total: number }>;
  doubts: Array<Doubt>;
  /** The rules most of the doubtful decisions come back to. */
  rules: Array<{ id: string; title: string; body: string; count: number }>;
}

// Recent boards say how the user plays now; older ones are left out.
const LATEST = 60;
const RULES = 6;
const PHASES: Array<Phase> = ["bidding", "lead", "declarer", "defence"];
// Says how every decision is judged, so it names no weakness.
const GENERAL = new Set(["F1"]);

interface Graded {
  key: DecisionKey;
  phase: Phase;
  grade: Grade;
  chosen: string;
  indicated: Array<string>;
  cost: string;
  rules: Array<string>;
}

function gradedOf(review: Review, declarer: Seat | null, hero: Seat): Array<Graded> {
  const declaring = declarer !== null && sameSide(declarer, hero);
  return [
    ...review.bidding
      .filter((b) => !b.unread)
      .map((b): Graded => ({
        key: `call:${b.call}`,
        phase: "bidding",
        grade: gradeOfCall(b),
        chosen: b.text,
        indicated: [...new Set(b.indicated)],
        cost: b.stake?.text ?? "",
        rules: b.knowledge,
      })),
    ...review.play.map((p): Graded => ({
      key: `card:${p.card}`,
      phase: declaring ? "declarer" : p.card === 1 ? "lead" : "defence",
      grade: gradeOfCard(p),
      chosen: p.played,
      indicated: p.indicated,
      cost: costOfCard(p),
      rules: p.rule && !p.rule.kept ? [p.rule.id, ...p.knowledge] : p.knowledge,
    })),
  ];
}

/** What the reviews of the user's latest boards add up to; null before the first one. */
export async function readJournal(userId: string): Promise<Journal | null> {
  const rows = await db
    .select({
      id: boards.id,
      boardNo: boards.boardNo,
      vulnerable: boards.vulnerable,
      deal: boards.deal,
      declarer: boards.declarer,
      contract: boards.contract,
      auction: boards.auction,
      play: boards.play,
      heroSeat: tournaments.heroSeat,
      name: tournaments.name,
      family: tournaments.family,
      region: tournaments.region,
      level: tournaments.level,
      date: tournaments.date,
    })
    .from(boards)
    .innerJoin(tournaments, eq(boards.tournamentId, tournaments.id))
    .where(and(eq(tournaments.userId, userId), isNotNull(boards.auction)))
    .orderBy(desc(tournaments.date), desc(tournaments.id), asc(boards.boardNo));
  const [keys, judged] = await Promise.all([
    Promise.all(rows.map((r) => boardKey(r, r.heroSeat))),
    db
      .select({ key: boardReviews.boardKey })
      .from(boardReviews)
      .where(and(eq(boardReviews.userId, userId), isNotNull(boardReviews.review))),
  ]);
  const has = new Set(judged.map((r) => r.key));
  const latest = [...new Set(keys.filter((k) => has.has(k)))].slice(0, LATEST);
  if (latest.length === 0) {
    return null;
  }
  const reviews = await db
    .select({ key: boardReviews.boardKey, review: boardReviews.review })
    .from(boardReviews)
    .where(and(eq(boardReviews.userId, userId), inArray(boardReviews.boardKey, latest)));
  const byKey = new Map(reviews.map((r) => [r.key, r.review]));

  const phases = PHASES.map((phase): Journal["phases"][number] => ({
    phase,
    grades: {},
    total: 0,
  }));
  const doubts: Array<Doubt> = [];
  const counts = new Map<string, number>();
  let reviewed = 0;
  rows.forEach((r, i) => {
    const review = byKey.get(keys[i]);
    if (!review) {
      return;
    }
    // A board imported twice counts once.
    byKey.delete(keys[i]);
    reviewed++;
    for (const d of gradedOf(review, toSeatOrNull(r.declarer), toSeat(r.heroSeat, "S"))) {
      const p = phases[PHASES.indexOf(d.phase)];
      p.grades[d.grade] = (p.grades[d.grade] ?? 0) + 1;
      p.total++;
      if (!DOUBTFUL_GRADES.includes(d.grade)) {
        continue;
      }
      const rules = [...new Set(d.rules)].filter((id) => !GENERAL.has(id));
      for (const id of rules) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      doubts.push({
        ...d,
        rules,
        boardId: r.id,
        boardNo: r.boardNo,
        tournament: tournamentName(r),
        date: r.date,
        contract: r.contract,
        declarer: r.declarer,
      });
    }
  });
  const rules = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, RULES)
    .flatMap(([id, count]) => {
      const rule = FRAMEWORK.find((e) => e.id === id) ?? ruleById(SAYC, id);
      return rule ? [{ id, title: rule.title, body: rule.body, count }] : [];
    });
  return {
    boards: reviewed,
    decisions: phases.reduce((n, p) => n + p.total, 0),
    phases,
    doubts,
    rules,
  };
}
