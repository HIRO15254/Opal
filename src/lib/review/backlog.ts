// Server only: the boards whose verdicts are still to be computed. Importing a tournament puts its
// boards in the queue `boards` (queues/boards.ts), which computes them one by one; a cron
// (crons/boards.ts) puts back what got lost, and every board after ENGINE was raised.
import { boardReviews, boards, boardWork, tournaments } from "@schema";
import { and, count, db, eq, inArray, isNotNull, lt, ne, or, sql } from "void/db";
import { queues } from "void/queues";
import { serverSolver } from "./dds-server";
import { isReviewable } from "./journal";
import type { Solved } from "./solved";
import { AUTO, autoReview, ENGINE, readBoard, savedNumbers, solveBoard } from "./solved";
import type { OwnedBoard } from "./store";
import { boardKey, findBoard, getSaved, saveCheck } from "./store";

export interface BoardMessage {
  userId: string;
  boardId: number;
}

/** A board that was started this often without getting anywhere is given up. */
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
}

/** The boards without verdicts of this version, of one tournament or of everybody. */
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
    .where(
      and(
        isNotNull(boards.auction),
        tournamentId === undefined ? undefined : eq(tournaments.id, tournamentId),
      ),
    )
    .orderBy(sql`${tournaments.date} desc`, boards.boardNo);
  const [done, keys] = await Promise.all([
    db
      .select({ userId: boardReviews.userId, key: boardReviews.boardKey })
      .from(boardReviews)
      .where(
        and(
          isNotNull(boardReviews.review),
          or(ne(boardReviews.model, AUTO), eq(boardReviews.engine, ENGINE)),
        ),
      ),
    Promise.all(rows.map((r) => boardKey(r.board, r.heroSeat))),
  ]);
  const has = new Set(done.map((d) => d.userId + d.key));
  const open = new Map<string, Waiting>();
  rows.forEach((r, i) => {
    const id = r.userId + keys[i];
    // The same play imported twice is computed once.
    if (!has.has(id) && !open.has(id) && isReviewable(r.board)) {
      open.set(id, { userId: r.userId, boardId: r.boardId, key: keys[i] });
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

/**
 * Puts every board without verdicts in the queue that is not there: a board from before this
 * version, or one whose message was lost. As long as others get on, one that has not moved is
 * only waiting for its turn. Gives up those that keep failing.
 */
export async function enqueueLost(): Promise<number> {
  const [open, work] = await Promise.all([
    findOpen(),
    db
      .select({
        userId: boardWork.userId,
        key: boardWork.boardKey,
        tries: boardWork.tries,
        moved: sql<number>`${boardWork.updatedAt} > datetime('now', '-15 minutes')`,
      })
      .from(boardWork)
      .where(eq(boardWork.engine, ENGINE)),
  ]);
  const moving = work.some((w) => w.moved && w.tries < TRIES);
  const has = new Set(work.flatMap((w) => (moving || w.tries >= TRIES ? [w.userId + w.key] : [])));
  const lost = open.filter((w) => !has.has(w.userId + w.key)).slice(0, AT_ONCE);
  await send(lost);
  return lost.length;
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
 * has them; null when there is nothing to judge.
 */
export async function numbersOf(
  owned: OwnedBoard,
  saved: Awaited<ReturnType<typeof getSaved>>,
  begun?: Solved | null,
  goOn?: (solved: Solved) => Promise<boolean>,
) {
  const solver = serverSolver();
  const read = readBoard(solver, owned.board, owned.heroSeat);
  if (!read) {
    return null;
  }
  const kept = savedNumbers(saved, read.info, owned.scoring);
  const solved = await solveBoard({
    solver,
    info: read.info,
    scoring: owned.scoring,
    from: begun ? { sims: begun.sims, odds: kept?.odds ?? begun.odds } : kept,
    goOn,
    pause,
  });
  return { ...read, solved };
}

/** Computes a board from the queue, or goes on with it, and saves its verdicts. */
export async function computeBoard(message: BoardMessage): Promise<void> {
  const { userId, boardId } = message;
  const owned = await findBoard(userId, boardId);
  // Imported again since: the new rows have messages of their own.
  if (!owned) {
    return;
  }
  const { key } = owned;
  const [saved, [work]] = await Promise.all([
    getSaved(userId, key),
    db
      .select()
      .from(boardWork)
      .where(and(eq(boardWork.userId, userId), eq(boardWork.boardKey, key))),
  ]);
  if (saved?.review && (saved.model !== AUTO || saved.engine === ENGINE)) {
    await drop(userId, [key]);
    return;
  }
  const mine = and(eq(boardWork.userId, userId), eq(boardWork.boardKey, key));
  await db
    .update(boardWork)
    .set({ tries: sql`${boardWork.tries} + 1`, updatedAt: now })
    .where(mine);
  const until = Date.now() + TURN_MS;
  const found = await numbersOf(
    owned,
    saved,
    work?.engine === ENGINE ? work.solved : null,
    async (solved) => {
      // Kept after every decision: the Worker may be stopped at any time.
      await db.update(boardWork).set({ solved, tries: 0, updatedAt: now }).where(mine);
      return Date.now() < until;
    },
  );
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
  await drop(userId, [key]);
}
