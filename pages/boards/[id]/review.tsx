import { Stack, Text } from "@mantine/core";
import { routeUrl } from "void/routes";
import { BoardReview } from "../../../src/components/BoardReview";
import { SolverLab } from "../../../src/components/SolverLab";
import { PageHeader, Section } from "../../../src/components/ui";
import { toSeat } from "../../../src/lib/bridge";
import type { Props } from "./review.server";

export default function ReviewPage({
  id,
  heroSeat,
  board,
  reviewable,
  allowed,
  saved,
  lab,
}: Props) {
  const hero = toSeat(heroSeat, "S");
  return (
    <Stack gap="sm" p="md" pt={4} maw={1100} mx="auto">
      <PageHeader
        title={`Review · Board ${board.boardNo}`}
        back={routeUrl("/boards/[id]", { params: { id: String(id) } })}
      />
      <BoardReview
        key={id}
        id={id}
        board={board}
        hero={hero}
        reviewable={reviewable}
        allowed={allowed}
        saved={saved}
      />
      {reviewable && board.play && (
        <Section title="Solver lab">
          {lab ? (
            // Keyed by the saved row, so that a new review restarts the lab from its odds.
            <SolverLab
              key={`${id}:${lab.updatedAt}`}
              board={board}
              hero={hero}
              read={lab.read}
              initial={lab.odds}
            />
          ) : (
            <Text fz="sm" c="dimmed">
              Review the board first: the lab starts from the review&apos;s reading of the auction
              and its odds, and lets you switch claims off, add your own and solve again.
            </Text>
          )}
        </Section>
      )}
    </Stack>
  );
}
