import { boards, tournaments } from "@schema";
import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { asc, db, desc, eq, inArray } from "void/db";
import { listMarks, markBoards, ROW_COLUMNS, rowOf } from "../../src/lib/review/journal";
import { getTag, listTagged, readTagging } from "../../src/lib/tags";
import { listTournaments } from "../../src/lib/tournament-list";

export type Props = InferProps<typeof loader>;

// D1 allows 100 bound parameters per statement.
const CHUNK = 90;

/** The boards of the given rows with their tournaments, newest tournament first. */
async function readBoards(ids: Array<number>) {
  const chunks: Array<Array<number>> = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    chunks.push(ids.slice(i, i + CHUNK));
  }
  const rows = await Promise.all(
    chunks.map((chunk) =>
      db
        .select({
          board: ROW_COLUMNS,
          tournament: {
            id: tournaments.id,
            name: tournaments.name,
            date: tournaments.date,
            family: tournaments.family,
            kind: tournaments.kind,
            scoring: tournaments.scoring,
            region: tournaments.region,
            level: tournaments.level,
            coefficient: tournaments.coefficient,
            heroSeat: tournaments.heroSeat,
          },
        })
        .from(boards)
        .innerJoin(tournaments, eq(boards.tournamentId, tournaments.id))
        .where(inArray(boards.id, chunk))
        .orderBy(desc(tournaments.date), desc(tournaments.id), asc(boards.boardNo)),
    ),
  );
  return rows.flat();
}

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const id = Number(c.req.param("id"));
  const tag = await getTag(user.id, id);
  if (!tag) {
    throw new HTTPException(404, { message: "タグが見つかりません" });
  }
  const [on, tagging] = await Promise.all([listTagged(user.id, id), readTagging(user.id)]);
  const [all, rows, strips] = await Promise.all([
    on.tournaments.length > 0 ? listTournaments(user.id) : [],
    readBoards(on.boards),
    on.tournaments.length > 0 ? listMarks(user.id) : new Map<number, never>(),
  ]);
  const marks = await markBoards(
    user.id,
    rows.map((r) => ({
      board: r.board,
      heroSeat: r.tournament.heroSeat,
      knockout: r.tournament.kind === "KNOCKOUT",
    })),
  );
  const groups = new Map<
    number,
    { tournament: (typeof rows)[number]["tournament"]; boards: Array<ReturnType<typeof rowOf>> }
  >();
  rows.forEach((r, i) => {
    const group = groups.get(r.tournament.id) ?? { tournament: r.tournament, boards: [] };
    group.boards.push(rowOf(r.board, marks[i]));
    groups.set(r.tournament.id, group);
  });
  return {
    tag,
    tagging,
    tournaments: all.flatMap((t) =>
      on.tournaments.includes(t.id) ? [{ ...t, boards: strips.get(t.id) ?? [] }] : [],
    ),
    groups: [...groups.values()],
  };
});

export const head = defineHead<Props>((_c, props) => ({ title: props.tag.name }));
