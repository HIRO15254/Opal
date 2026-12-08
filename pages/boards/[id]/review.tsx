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
        title={`レビュー · ボード ${board.boardNo}`}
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
        <Section title="ソルバーラボ">
          {lab ? (
            // Keyed by the saved row, so that a new reading or review restarts the lab from it.
            <SolverLab
              key={`${id}:${lab.updatedAt}`}
              id={id}
              board={board}
              hero={hero}
              read={lab.read}
              initial={lab.odds}
              saved={lab.saved}
              since={lab.updatedAt}
            />
          ) : (
            <Text fz="sm" c="dimmed">
              {
                "先にボードをレビューしてください。ラボはレビューが読んだオークションとその確率から始まり、情報のオン・オフや追加をして計算し直せます。ラボの内容は保存され、次に開いたときも残ります。"
              }
            </Text>
          )}
        </Section>
      )}
    </Stack>
  );
}
