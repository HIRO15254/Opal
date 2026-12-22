// Server only: reads db/schema. Do not import from pages/*.tsx.
import { matches, tournaments } from "@schema";
import { and, db, desc, eq } from "void/db";

export interface LastMatch {
  round: number;
  bye: boolean;
  ourScore: number | null;
  theirScore: number | null;
  /** null while the match is still in play. */
  won: boolean | null;
}

export interface TournamentRow {
  id: number;
  name: string;
  date: string;
  family: string;
  kind: string | null;
  scoring: string;
  boardCount: number;
  allPlayed: boolean;
  participantCount: number | null;
  rank: number | null;
  score: number | null;
  level: string | null;
  region: string | null;
  coefficient: string | null;
  awarded: number | null;
  /** The event this is a part of, for events played in several (events.ts). */
  parentSourceId: string | null;
  /** QUALIFIER | FINAL, for a part of an event with stages. */
  stage: string | null;
  playedAt: string | null;
  /** Knockout only: the last round reached. */
  lastMatch: LastMatch | null;
}

/**
 * The user's tournaments, newest first, with the last knockout round reached; with `parent`, only
 * the parts of that event.
 */
export async function listTournaments(
  userId: string,
  parent?: string,
): Promise<Array<TournamentRow>> {
  const rows = await db
    .select({
      id: tournaments.id,
      name: tournaments.name,
      date: tournaments.date,
      family: tournaments.family,
      kind: tournaments.kind,
      scoring: tournaments.scoring,
      boardCount: tournaments.boardCount,
      allPlayed: tournaments.allPlayed,
      participantCount: tournaments.participantCount,
      rank: tournaments.rank,
      score: tournaments.score,
      level: tournaments.level,
      region: tournaments.region,
      coefficient: tournaments.coefficient,
      awarded: tournaments.awarded,
      parentSourceId: tournaments.parentSourceId,
      stage: tournaments.stage,
      playedAt: tournaments.playedAt,
    })
    .from(tournaments)
    .where(
      and(
        eq(tournaments.userId, userId),
        parent === undefined ? undefined : eq(tournaments.parentSourceId, parent),
      ),
    )
    .orderBy(desc(tournaments.date), desc(tournaments.id));

  // Knockout cards show the last round reached and its score.
  const koRows = await db
    .select({
      tournamentId: matches.tournamentId,
      round: matches.round,
      status: matches.status,
      opponentId: matches.opponentId,
      ourScore: matches.ourScore,
      theirScore: matches.theirScore,
      winnerId: matches.winnerId,
    })
    .from(matches)
    .innerJoin(tournaments, eq(matches.tournamentId, tournaments.id))
    .where(and(eq(tournaments.userId, userId), eq(tournaments.kind, "KNOCKOUT")));
  const lastMatch = new Map<number, (typeof koRows)[number]>();
  for (const m of koRows) {
    const cur = lastMatch.get(m.tournamentId);
    if (!cur || m.round > cur.round) {
      lastMatch.set(m.tournamentId, m);
    }
  }

  return rows.map((r) => {
    const m = lastMatch.get(r.id);
    return {
      ...r,
      lastMatch: m
        ? {
            round: m.round,
            bye: !m.opponentId,
            ourScore: m.ourScore,
            theirScore: m.theirScore,
            won: m.opponentId ? (m.winnerId ? m.winnerId !== m.opponentId : null) : true,
          }
        : null,
    };
  });
}
