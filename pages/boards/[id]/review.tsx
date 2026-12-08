import { Stack } from "@mantine/core";
import { routeUrl } from "void/routes";
import { BoardReview } from "../../../src/components/BoardReview";
import { PageHeader } from "../../../src/components/ui";
import { toSeat } from "../../../src/lib/bridge";
import type { Props } from "./review.server";

export default function ReviewPage({ id, heroSeat, board, reviewable, allowed, saved }: Props) {
  return (
    <Stack gap="sm" p="md" pt={4} maw={720} mx="auto">
      <PageHeader
        title={`Review · Board ${board.boardNo}`}
        back={routeUrl("/boards/[id]", { params: { id: String(id) } })}
      />
      <BoardReview
        key={id}
        id={id}
        board={board}
        hero={toSeat(heroSeat, "S")}
        reviewable={reviewable}
        allowed={allowed}
        saved={saved}
      />
    </Stack>
  );
}
