// Server only: reads db/schema. Do not import from pages/*.tsx.
import { boards, matches, tournaments } from "@schema";
import { and, count, db, eq, isNull } from "void/db";
import { z } from "zod";
import { enqueueTournament } from "./review/backlog";

const seat = z.enum(["N", "E", "S", "W"]);
const n = z.number().finite().nullable();
const s = (max = 200) => z.string().max(max).nullable();

const boardSchema = z.object({
  boardNo: z.number().int().min(0).max(999),
  dealer: seat,
  vulnerable: z.string().max(10),
  deal: z.string().max(80),
  status: z.enum(["PLAYED", "PASSED_OUT", "NO_CONTRACT_OR_PLAY"]),
  declarer: seat.nullable(),
  contract: s(10),
  tricks: n,
  score: n,
  rank: n,
  participantCount: n,
  rawScore: n,
  lead: s(4),
  auction: s(2000),
  play: s(2000),
  contractGroups: s(20_000),
  roundNumber: n,
  matchBoardNumber: n,
  impDelta: n,
  opponentContract: s(10),
  opponentRawScore: n,
  opponentTricks: n,
});

export const tournamentSchema = z.object({
  sourceId: z.string().min(1).max(100),
  parentSourceId: s(100),
  stage: s(20),
  name: z.string().min(1).max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  family: z.enum(["DAILY", "SERIES", "BP_CIRCUIT", "OTHER"]),
  kind: s(40),
  scoring: z.enum(["MP", "IMP", "RAW"]),
  heroSeat: seat,
  boardCount: z.number().int().min(0).max(999),
  participantCount: n,
  rank: n,
  score: n,
  level: s(20),
  region: s(40),
  coefficient: s(20),
  awarded: n,
  period: s(100),
  periodStartAt: s(40),
  periodEndAt: s(40),
  outcome: s(40),
  endAt: s(40),
  playedAt: s(40),
  completed: z.boolean(),
  matches: z
    .array(
      z.object({
        round: z.number().int(),
        sourceMatchId: z.string().max(40),
        status: z.string().max(40),
        boards: z.number().int(),
        opponentId: s(40),
        ourScore: n,
        theirScore: n,
        winnerId: s(40),
      }),
    )
    .max(20),
  boards: z.array(boardSchema).min(1).max(200),
});

export type TournamentInput = z.infer<typeof tournamentSchema>;

/** The import action's body: one tournament, JSON-encoded in a form field. */
export const importBodySchema = z.object({
  payload: z.string().max(2_000_000),
});

const isPlayed = (b: { status: string }) => b.status !== "NO_CONTRACT_OR_PLAY";

/**
 * Inserts or replaces one tournament with its matches and boards, and has the boards computed.
 * Returns "added" or "updated".
 */
export async function saveTournament(
  userId: string,
  t: TournamentInput,
): Promise<"added" | "updated"> {
  const existing = await db
    .select({ id: tournaments.id })
    .from(tournaments)
    .where(
      and(
        eq(tournaments.userId, userId),
        eq(tournaments.source, "funbridge"),
        eq(tournaments.sourceId, t.sourceId),
      ),
    );
  if (existing[0]) {
    const id = existing[0].id;
    await db.batch([
      db.delete(boards).where(eq(boards.tournamentId, id)),
      db.delete(matches).where(eq(matches.tournamentId, id)),
      db.delete(tournaments).where(eq(tournaments.id, id)),
    ]);
  }
  const played = t.boards.filter(isPlayed).length;
  const [row] = await db
    .insert(tournaments)
    .values({
      userId,
      source: "funbridge",
      sourceId: t.sourceId,
      parentSourceId: t.parentSourceId,
      stage: t.stage,
      name: t.name,
      date: t.date,
      family: t.family,
      kind: t.kind,
      scoring: t.scoring,
      heroSeat: t.heroSeat,
      boardCount: Math.max(t.boardCount, t.boards.length),
      playedBoardCount: played,
      allPlayed: played === t.boards.length,
      participantCount: t.participantCount,
      rank: t.rank,
      score: t.score,
      level: t.level,
      region: t.region,
      coefficient: t.coefficient,
      awarded: t.awarded,
      periodStartAt: t.periodStartAt,
      periodEndAt: t.periodEndAt,
      outcome: t.outcome,
      endAt: t.endAt,
      playedAt: t.playedAt,
      completed: t.completed,
    })
    .returning({ id: tournaments.id });
  const tournamentId = row.id;
  // D1 allows 100 bound parameters per statement, so insert one row per statement in a batch.
  const stmts = [
    ...t.matches.map((m) => db.insert(matches).values({ tournamentId, ...m })),
    ...t.boards.map((b) => db.insert(boards).values({ tournamentId, ...b })),
  ];
  if (stmts.length > 0) {
    await db.batch([stmts[0], ...stmts.slice(1)]);
  }
  await enqueueTournament(tournamentId);
  return existing[0] ? "updated" : "added";
}

/** A tournament as the exporter sees it, to skip the ones the user already has. */
export interface KnownTournament {
  family: string;
  sourceId: string;
  parentSourceId: string | null;
  completed: boolean;
}

/**
 * Up to version 3.3.0 the exporter left the play and the result out of knockout boards. Those
 * tournaments count as not completed, so that it sends them once more.
 */
export async function listSourceIds(userId: string): Promise<Array<KnownTournament>> {
  const rows = await db
    .select({
      family: tournaments.family,
      sourceId: tournaments.sourceId,
      parentSourceId: tournaments.parentSourceId,
      completed: tournaments.completed,
      halfBoards: count(boards.id),
    })
    .from(tournaments)
    .leftJoin(
      boards,
      and(
        eq(boards.tournamentId, tournaments.id),
        eq(boards.status, "PLAYED"),
        isNull(boards.tricks),
      ),
    )
    .where(and(eq(tournaments.userId, userId), eq(tournaments.source, "funbridge")))
    .groupBy(tournaments.id);
  return rows.map(({ halfBoards, ...t }) => ({
    ...t,
    completed: t.completed && halfBoards === 0,
  }));
}
