// Server only: the boards whose verdicts and figures (figures.ts) are still to be computed. Importing a tournament puts its
// boards in the queue `boards` (queues/boards.ts), which computes them one by one; a cron
// (crons/boards.ts) puts back what got lost, and every board after ENGINE or FIGURES was raised. Boards that
// had verdicts and whose numbers do not hold any more are not computed here, for that is a lot of
// CPU at once: they keep the old verdicts until `pnpm compute` (scripts/compute.ts) sends the
// numbers from another computer (routes/api/compute).
import { boardFigures, boardReviews, boards, boardWork, tournaments } from "@schema";
import { and, count, db, eq, inArray, isNotNull, lt, ne, or, sql } from "void/db";
import { queues } from "void/queues";
import { parseDeal } from "../bridge";
import { serverSolver } from "./dds-server";
import { FIGURES, figuresOf } from "./figures";
import type { Claim } from "./info";
import { isReviewable } from "./journal";
import type { Solved } from "./solved";
import { AUTO, autoReview, ENGINE, isWhole, readBoard, savedNumbers, solveBoard } from "./solved";
import type { OwnedBoard } from "./store";
import { boardKey, findBoard, getFigures, getSaved, saveCheck, saveFigures } from "./store";

export interface BoardMessage {
  userId: string;
  boardId: number;
}

/**
 * A board that was started this often without getting anywhere is given up. One left to another
 * computer counts as such.
 */
const TRIES = 4;
/** Boards the cron puts in the queue at a time. */
const AT_ONCE = 500;
/** A Worker may run for five minutes at most (void.config.ts): it hands over well before. */
const TURN_MS = 90_000;
// D1 allows 100 bound parameters per statement.
const ROWS = 20;

const now = sql`(datetime('now'))`;

interface Waiting extends BoardMessage {
  key: string;
  /** Its verdicts are missing, not only its figures. */
  unjudged: boolean;
}

/** The boards without verdicts or figures of this version, of one tournament or of everybody. */
async function findOpen(tournamentId?: number): Promise<Array<Waiting>> {
  const rows = await db
    .select({
      userId: tournaments.userId,
      boardId: boards.id,
      heroSeat: tournaments.heroSeat,
      board: {
        boardNo: boards.boardNo,
        vulnerable: boards.vulnerable,
        deal: boards.deal,
        declarer: boards.declarer,
        contract: boards.contract,
        auction: boards.auction,
        play: boards.play,
      },
    })
    .from(boards)
    .innerJoin(tournaments, eq(boards.tournamentId, tournaments.id))
    .where(tournamentId === undefined ? undefined : eq(tournaments.id, tournamentId))
    .orderBy(sql`${tournaments.date} desc`, boards.boardNo);
  const [done, drawn, keys] = await Promise.all([
    db
      .select({ userId: boardReviews.userId, key: boardReviews.boardKey })
      .from(boardReviews)
      .where(
        and(
          isNotNull(boardReviews.review),
          or(ne(boardReviews.model, AUTO), eq(boardReviews.engine, ENGINE)),
        ),
      ),
    db
      .select({ userId: boardFigures.userId, key: boardFigures.boardKey })
      .from(boardFigures)
      .where(eq(boardFigures.version, FIGURES)),
    Promise.all(rows.map((r) => boardKey(r.board, r.heroSeat))),
  ]);
  const judged = new Set(done.map((d) => d.userId + d.key));
  const shown = new Set(drawn.map((d) => d.userId + d.key));
  const open = new Map<string, Waiting>();
  rows.forEach((r, i) => {
    const id = r.userId + keys[i];
    // The same play imported twice is computed once.
    if (open.has(id)) {
      return;
    }
    const unjudged = !judged.has(id) && isReviewable(r.board);
    if (unjudged || (!shown.has(id) && parseDeal(r.board.deal))) {
      open.set(id, { userId: r.userId, boardId: r.boardId, key: keys[i], unjudged });
    }
  });
  return [...open.values()];
}

async function send(open: Array<Waiting>): Promise<void> {
  for (let i = 0; i < open.length; i += ROWS) {
    const some = open.slice(i, i + ROWS);
    await db
      .insert(boardWork)
      .values(some.map((w) => ({ userId: w.userId, boardKey: w.key, engine: ENGINE, tries: 0 })))
      .onConflictDoUpdate({
        target: [boardWork.userId, boardWork.boardKey],
        set: {
          // What an older version computed is of no use.
          solved: sql`case when ${boardWork.engine} = ${ENGINE} then ${boardWork.solved} end`,
          tries: sql`case when ${boardWork.engine} = ${ENGINE} then ${boardWork.tries} else 0 end`,
          engine: ENGINE,
          updatedAt: now,
        },
      });
    await Promise.all(some.map(({ userId, boardId }) => queues.boards.send({ userId, boardId })));
  }
}

/** Has the boards of a tournament just imported computed. */
export const enqueueTournament = async (id: number): Promise<void> => send(await findOpen(id));

const listWork = () =>
  db
    .select({
      userId: boardWork.userId,
      key: boardWork.boardKey,
      tries: boardWork.tries,
      moved: sql<number>`${boardWork.updatedAt} > datetime('now', '-15 minutes')`,
    })
    .from(boardWork)
    .where(eq(boardWork.engine, ENGINE));

/**
 * Puts every board without verdicts or figures in the queue that is not there: a board from before this
 * version, or one whose message was lost. As long as others get on, one that has not moved is
 * only waiting for its turn. Gives up those that keep failing.
 */
export async function enqueueLost(): Promise<number> {
  const [open, work] = await Promise.all([findOpen(), listWork()]);
  const moving = work.some((w) => w.moved && w.tries < TRIES);
  const has = new Set(work.flatMap((w) => (moving || w.tries >= TRIES ? [w.userId + w.key] : [])));
  const lost = open.filter((w) => !has.has(w.userId + w.key)).slice(0, AT_ONCE);
  await send(lost);
  return lost.length;
}

/** The ids of the boards of everybody without verdicts that the queue is not at work on. */
export async function listLeft(): Promise<Array<number>> {
  const [open, work] = await Promise.all([findOpen(), listWork()]);
  const has = new Set(work.flatMap((w) => (w.moved && w.tries < TRIES ? [w.userId + w.key] : [])));
  return open.flatMap((w) => (w.unjudged && !has.has(w.userId + w.key) ? [w.boardId] : []));
}

async function ownerOf(boardId: number): Promise<string | null> {
  const [row] = await db
    .select({ userId: tournaments.userId })
    .from(boards)
    .innerJoin(tournaments, eq(boards.tournamentId, tournaments.id))
    .where(eq(boards.id, boardId));
  return row?.userId ?? null;
}

/** What another computer needs to compute a board; null when it is gone. */
export async function boardToCompute(boardId: number) {
  const userId = await ownerOf(boardId);
  const owned = userId && (await findBoard(userId, boardId));
  if (!owned) {
    return null;
  }
  const { board, heroSeat, scoring, key } = owned;
  const saved = await getSaved(userId, key);
  return {
    board,
    heroSeat,
    scoring,
    saved: saved && {
      engine: saved.engine,
      review: saved.review,
      claims: saved.claims,
      odds: saved.odds,
    },
  };
}

/** Takes the numbers another computer found; the queue makes the verdicts. False: no such board. */
export async function takeNumbers(boardId: number, solved: Solved): Promise<boolean> {
  const userId = await ownerOf(boardId);
  const owned = userId && (await findBoard(userId, boardId));
  if (!owned) {
    return false;
  }
  const row = { engine: ENGINE, solved, tries: 0 };
  await db
    .insert(boardWork)
    .values({ userId, boardKey: owned.key, ...row })
    .onConflictDoUpdate({
      target: [boardWork.userId, boardWork.boardKey],
      set: { ...row, updatedAt: now },
    });
  await queues.boards.send({ userId, boardId });
  return true;
}

/** How many of the user's boards are waiting or being computed. */
export async function countWaiting(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(boardWork)
    .where(and(eq(boardWork.userId, userId), lt(boardWork.tries, TRIES)));
  return row?.n ?? 0;
}

const drop = (userId: string, keys: Array<string>) =>
  db.delete(boardWork).where(and(eq(boardWork.userId, userId), inArray(boardWork.boardKey, keys)));

/** Lets other requests of the Worker have a turn; its clock moves on only then. */
const pause = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

/**
 * The numbers of a board and what they are about, computed as far as neither `saved` nor `begun`
 * has them; null when there is nothing to judge. `mayCompute`: false leaves a board alone that
 * lacks some (`left`).
 */
export async function numbersOf(
  owned: OwnedBoard,
  saved: Awaited<ReturnType<typeof getSaved>>,
  a: {
    begun?: Solved | null;
    mayCompute?: boolean;
    goOn?: (solved: Solved) => Promise<boolean>;
  } = {},
) {
  const solver = serverSolver();
  const read = readBoard(solver, owned.board, owned.heroSeat);
  if (!read) {
    return null;
  }
  const { begun, mayCompute = true, goOn } = a;
  const kept = savedNumbers(saved, read.info, owned.scoring);
  const from = begun ? { sims: begun.sims, odds: kept?.odds ?? begun.odds } : kept;
  if (!mayCompute && !isWhole(read.info, from)) {
    return { ...read, solved: null, left: true };
  }
  const solved = await solveBoard({
    solver,
    info: read.info,
    scoring: owned.scoring,
    from,
    goOn,
    pause,
  });
  return { ...read, solved, left: false };
}

/** Computes the figures of a board from what is known of it, and saves them. */
export async function drawFigures(
  userId: string,
  owned: OwnedBoard,
  claims: Array<Claim>,
): Promise<void> {
  const { board, dealer, heroSeat, key } = owned;
  const figures = figuresOf(serverSolver(), { ...board, dealer }, heroSeat, claims);
  if (figures) {
    await saveFigures(userId, key, figures);
  }
}

/** Computes a board from the queue, or goes on with it, and saves its verdicts and figures. */
export async function computeBoard(message: BoardMessage): Promise<void> {
  const { userId, boardId } = message;
  const owned = await findBoard(userId, boardId);
  // Imported again since: the new rows have messages of their own.
  if (!owned) {
    return;
  }
  const { key } = owned;
  const [saved, figures, [work]] = await Promise.all([
    getSaved(userId, key),
    getFigures(userId, key),
    db
      .select()
      .from(boardWork)
      .where(and(eq(boardWork.userId, userId), eq(boardWork.boardKey, key))),
  ]);
  const mine = and(eq(boardWork.userId, userId), eq(boardWork.boardKey, key));
  await db
    .update(boardWork)
    .set({ tries: sql`${boardWork.tries} + 1`, updatedAt: now })
    .where(mine);
  if (saved?.review && figures?.version !== FIGURES) {
    await drawFigures(userId, owned, saved.claims ?? []);
  }
  if (saved?.review && (saved.model !== AUTO || saved.engine === ENGINE)) {
    await drop(userId, [key]);
    return;
  }
  const until = Date.now() + TURN_MS;
  const begun = work?.engine === ENGINE ? work.solved : null;
  const found = await numbersOf(owned, saved, {
    begun,
    // The verdicts there are will do until another computer has the new numbers.
    mayCompute: begun !== null || !saved?.review,
    goOn: async (solved) => {
      // Kept after every decision: the Worker may be stopped at any time.
      await db.update(boardWork).set({ solved, tries: 0, updatedAt: now }).where(mine);
      return Date.now() < until;
    },
  });
  if (found?.left) {
    await db.update(boardWork).set({ tries: TRIES, updatedAt: now }).where(mine);
    return;
  }
  if (found && !found.solved) {
    await queues.boards.send(message);
    return;
  }
  if (found?.solved) {
    const { info, reading, solved } = found;
    await saveCheck(userId, key, {
      review: autoReview(info, owned.scoring, solved),
      reading,
      claims: info.claims,
      odds: solved.odds,
    });
  }
  if (!found || found.solved) {
    await drawFigures(userId, owned, found?.info.claims ?? []);
  }
  await drop(userId, [key]);
}
