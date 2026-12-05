import { matches, tournaments } from "@schema";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { and, db, desc, eq } from "void/db";
import { FILTERS, matchesFilter, readFilter } from "../../src/lib/filters";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const filter = readFilter((k) => c.req.query(k));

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
    })
    .from(tournaments)
    .where(eq(tournaments.userId, user.id))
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
    .where(and(eq(tournaments.userId, user.id), eq(tournaments.kind, "KNOCKOUT")));
  const lastMatch = new Map<number, (typeof koRows)[number]>();
  for (const m of koRows) {
    const cur = lastMatch.get(m.tournamentId);
    if (!cur || m.round > cur.round) {
      lastMatch.set(m.tournamentId, m);
    }
  }

  // Option counts are over all tournaments, so each sheet shows what a choice would leave.
  const counts = Object.fromEntries(
    FILTERS.map((f) => [
      f.key,
      Object.fromEntries(f.options.map((o) => [o.value, rows.filter((r) => o.test(r)).length])),
    ]),
  ) as Record<string, Record<string, number>>;

  const list = rows
    .filter((r) => matchesFilter(r, filter))
    .map((r) => {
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

  return { filter, counts, total: rows.length, tournaments: list };
});

export const head = defineHead(() => ({ title: "Tournaments" }));
