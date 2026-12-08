import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { findBoard, getSaved } from "../../../src/lib/review/store";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const id = Number(c.req.param("id"));
  const owned = await findBoard(user.id, id);
  if (!owned) {
    throw new HTTPException(404, { message: "Board not found" });
  }
  // The auction as the review read it, so the lab starts from the same claims.
  const saved = await getSaved(user.id, owned.key);
  return { id, heroSeat: owned.heroSeat, board: owned.board, read: saved?.reading ?? [] };
});

export const head = defineHead<Props>((_c, props) => ({
  title: `Solver lab · Board ${props.board.boardNo}`,
}));
