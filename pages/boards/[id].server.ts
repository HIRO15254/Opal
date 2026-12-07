import { boards, tournaments } from "@schema";
import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { and, asc, db, eq } from "void/db";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const id = Number(c.req.param("id"));
  const [row] = await db
    .select({ board: boards, tournament: tournaments })
    .from(boards)
    .innerJoin(tournaments, eq(boards.tournamentId, tournaments.id))
    .where(and(eq(boards.id, id), eq(tournaments.userId, user.id)));
  if (!row) {
    throw new HTTPException(404, { message: "Board not found" });
  }

  const siblings = await db
    .select({ id: boards.id })
    .from(boards)
    .where(eq(boards.tournamentId, row.tournament.id))
    .orderBy(asc(boards.boardNo));
  const i = siblings.findIndex((s) => s.id === id);
  const t = row.tournament;

  return {
    board: row.board,
    tournament: {
      id: t.id,
      name: t.name,
      family: t.family,
      kind: t.kind,
      scoring: t.scoring,
      heroSeat: t.heroSeat,
      region: t.region,
      level: t.level,
    },
    prevId: siblings[i - 1]?.id ?? null,
    nextId: siblings[i + 1]?.id ?? null,
  };
});

export const head = defineHead<Props>((_c, props) => ({ title: `Board ${props.board.boardNo}` }));
