import { Alert, Button, Group, Progress, Stack, Text } from "@mantine/core";
import type { ModelId } from "../lib/claude-models";
import { reviewUsd, usdText } from "../lib/claude-models";
import { ModelSelect } from "./ModelSelect";
import { Block } from "./ui";
import type { Reviewable, Reviews } from "./useReviews";

/** How the reviews of a tournament are going, and the button for all that are left. */
export function BatchReview({
  reviews: r,
  pending,
  model,
  onModel,
  leftUsd,
}: {
  reviews: Reviews;
  pending: Array<Reviewable>;
  model: ModelId;
  onModel: (model: ModelId) => void;
  leftUsd: number;
}) {
  const { running } = r;
  if (pending.length === 0 && !running && r.failed.length === 0 && !r.stopped) {
    return null;
  }
  const total = r.done + 1 + r.waiting.length;
  return (
    <Stack gap="sm">
      {running ? (
        <Block
          title={`ボード${running.boardNo}をレビュー中${total > 1 ? `（${r.done + 1} / ${total}）` : ""}`}
          note="1ボード1分ほどです。終わるまでこの画面を開いたままにしてください。"
          right={
            r.waiting.length > 0 || r.ending ? (
              <Button size="xs" variant="default" disabled={r.ending} onClick={r.stop}>
                {r.ending ? "このボードで終わります" : "中止"}
              </Button>
            ) : undefined
          }
        >
          <Progress value={(r.done / total) * 100} size="sm" animated aria-label="進み具合" />
        </Block>
      ) : (
        pending.length > 0 && (
          <Block>
            <Group justify="space-between">
              <div>
                <Text fw={600}>Claudeのレビューがないボードが{pending.length}つあります</Text>
                <Text fz="sm" c="dimmed">
                  1ボード1分ほど・約 {usdText(reviewUsd(model) * pending.length)}
                  ・今月の残り {usdText(leftUsd)}
                </Text>
              </div>
              <Group gap="xs">
                <ModelSelect value={model} onChange={onModel} />
                <Button onClick={() => r.add(pending, model)} disabled={leftUsd <= 0}>
                  まとめてレビュー
                </Button>
              </Group>
            </Group>
          </Block>
        )
      )}
      {r.stopped && !running && <Alert color="gray">{r.stopped}</Alert>}
      {r.failed.map((f) => (
        <Alert key={f.boardNo} color="red" title={`ボード${f.boardNo}`}>
          {f.error}
        </Alert>
      ))}
    </Stack>
  );
}
