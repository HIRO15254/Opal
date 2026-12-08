import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { parseContract, toSeatOrNull } from "../../../src/lib/bridge";
import { canReview } from "../../../src/lib/genui/policy";
import { listCalls } from "../../../src/lib/review/info";
import { findBoard, getSaved } from "../../../src/lib/review/store";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const id = Number(c.req.param("id"));
  const owned = await findBoard(user.id, id);
  if (!owned) {
    throw new HTTPException(404, { message: "Board not found" });
  }
  const { board } = owned;
  const saved = await getSaved(user.id, owned.key);
  return {
    id,
    heroSeat: owned.heroSeat,
    board,
    reviewable: Boolean(
      parseContract(board.contract) && toSeatOrNull(board.declarer) && listCalls(board.auction),
    ),
    allowed: canReview(user),
    saved: saved?.review
      ? {
          review: saved.review,
          claims: saved.claims ?? [],
          model: saved.model,
          costUsd: saved.costUsd,
          updatedAt: saved.updatedAt,
        }
      : null,
    // The solver lab below the review starts from the review's reading and odds; null until the
    // auction has been read, odds null until a review has been written from it.
    lab: saved
      ? {
          read: saved.reading,
          odds: saved.review ? saved.odds : null,
          updatedAt: saved.updatedAt,
        }
      : null,
  };
});

export const head = defineHead<Props>((_c, props) => ({
  title: `Review · Board ${props.board.boardNo}`,
}));
