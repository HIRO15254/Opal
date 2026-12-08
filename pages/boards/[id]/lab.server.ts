import { boards, tournaments } from "@schema";
import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { and, db, eq } from "void/db";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const id = Number(c.req.param("id"));
  const [row] = await db
    .select({
      boardNo: boards.boardNo,
      vulnerable: boards.vulnerable,
      deal: boards.deal,
      declarer: boards.declarer,
      contract: boards.contract,
      auction: boards.auction,
      play: boards.play,
      heroSeat: tournaments.heroSeat,
    })
    .from(boards)
    .innerJoin(tournaments, eq(boards.tournamentId, tournaments.id))
    .where(and(eq(boards.id, id), eq(tournaments.userId, user.id)));
  if (!row) {
    throw new HTTPException(404, { message: "Board not found" });
  }
  const { heroSeat, ...board } = row;
  return { id, heroSeat, board };
});

export const head = defineHead<Props>((_c, props) => ({
  title: `Solver lab · Board ${props.board.boardNo}`,
}));
