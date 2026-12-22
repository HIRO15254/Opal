import { Box, Button, Group, Paper, Stack, Text } from "@mantine/core";
import { IconCalendar, IconCoin, IconDownload, IconScale, IconUsers } from "@tabler/icons-react";
import { BatchReview } from "../../src/components/BatchReview";
import { BoardList, BoardListKey } from "../../src/components/BoardList";
import { Fact, Facts } from "../../src/components/Fact";
import { KindSign } from "../../src/components/KindSign";
import { Luck } from "../../src/components/Luck";
import { MatchEnd, Stages } from "../../src/components/Session";
import { TagButton, TagsOf } from "../../src/components/tags";
import { Block, Page } from "../../src/components/ui";
import { useReviews } from "../../src/components/useReviews";
import { toSeat } from "../../src/lib/bridge";
import { partNames } from "../../src/lib/events";
import {
  dayText,
  familyText,
  rankText,
  scoreText,
  toScoring,
  tournamentName,
} from "../../src/lib/format";
import type { Props } from "./[id].server";

type Match = Props["matches"][number];

const ended = (m: Match) => ({
  ...m,
  bye: !m.opponentId,
  won: m.status === "FINISHED" ? m.winnerId !== m.opponentId : null,
});

export default function SessionPage({
  tournament: t,
  parts,
  matches,
  boards,
  batch,
  tagging,
}: Props) {
  const knockout = t.kind === "KNOCKOUT";
  // A knockout board is scored against the other table, the others against the field.
  const scoring = knockout ? "IMP" : toScoring(t.scoring);
  const played = boards.filter((b) => b.played);
  const last = matches.at(-1);
  // Its name among the parts of its event.
  const part =
    parts.length > 0 ? partNames(parts)[parts.findIndex((p) => p.id === t.id)] : partNames([t])[0];
  const hero = toSeat(t.heroSeat, "S");
  const reviewed = played.filter((b) => b.review).length;
  const reviews = useReviews({ hero, scoring: t.scoring });
  // Where a review can be had of a board in the list.
  const review = batch &&
    batch.leftUsd > 0 && { ...reviews, pending: batch.pending, perBoardUsd: batch.perBoardUsd };

  return (
    <TagsOf value={tagging}>
      <Page
        size="lg"
        title={
          <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
            <KindSign family={t.family} kind={t.kind} coefficient={t.coefficient} level={t.level} />
            {tournamentName(t)}
          </span>
        }
        note={
          <Facts>
            <Fact icon={IconCalendar} label="日付">
              {dayText(t.date)}
            </Fact>
            <span>{familyText(t.family, t.kind)}</span>
            {part && <b>{part}</b>}
            <Fact icon={IconScale} label="得点方式">
              {scoring === "RAW" ? "素点" : scoring}
            </Fact>
          </Facts>
        }
        right={
          <Box ta={{ base: "left", xs: "right" }}>
            <Text fz={28} fw={650} lh={1.2}>
              {knockout && last ? `${last.round}回戦` : scoreText(scoring, t.score)}
            </Text>
            <Text fz="sm" c="dimmed">
              <Facts>
                {knockout && last ? (
                  <MatchEnd match={ended(last)} />
                ) : (
                  t.rank !== null && (
                    <Fact icon={IconUsers} label="順位">
                      {rankText(t.rank, t.participantCount)}
                    </Fact>
                  )
                )}
                {t.awarded !== null && (
                  <Fact icon={IconCoin} label="獲得ポイント">
                    {t.awarded} BP
                  </Fact>
                )}
              </Facts>
            </Text>
          </Box>
        }
      >
        <Group gap="xs">
          <TagButton on={{ tournament: t.id }} name={tournamentName(t)} />
        </Group>

        {parts.length > 0 && (
          <Paper px="sm" py={2}>
            <Stages parts={parts} current={t.id} />
          </Paper>
        )}

        {batch && (
          <BatchReview
            reviews={reviews}
            pending={batch.pending}
            perBoardUsd={batch.perBoardUsd}
            leftUsd={batch.leftUsd}
          />
        )}

        {scoring !== "RAW" && reviewed > 0 && (
          <Block
            title="判断と結果"
            note={`左上は判断が良くても結果が悪かったボード、右下はミスがあっても結果が良かったボードです。${reviewed < played.length ? `未レビューの${played.length - reviewed}ボードは含みません。` : ""}`}
          >
            <Luck boards={played} scoring={scoring} />
          </Block>
        )}

        {knockout ? (
          <Block title="回戦">
            <Stack gap="sm">
              {matches.map((m) => {
                const own = boards.filter((b) => b.round === m.round);
                return (
                  <div key={m.id}>
                    <Group justify="space-between" fz="sm" mb={own.length > 0 ? 4 : 0}>
                      <Text fz="sm" fw={650}>
                        {m.round}回戦
                      </Text>
                      <MatchEnd match={ended(m)} />
                    </Group>
                    {own.length > 0 && (
                      <BoardList
                        boards={own}
                        hero={hero}
                        scoring="IMP"
                        versus
                        review={review || null}
                      />
                    )}
                  </div>
                );
              })}
            </Stack>
          </Block>
        ) : (
          <Block title="ボード">
            <BoardList boards={boards} hero={hero} scoring={scoring} review={review || null} />
          </Block>
        )}

        <Group justify="space-between">
          <BoardListKey />
          {/* A plain link: /api/export answers with the file as a download. */}
          <Button
            component="a"
            href={`/api/export?id=${t.id}`}
            variant="default"
            size="xs"
            leftSection={<IconDownload size={15} />}
          >
            PBN
          </Button>
        </Group>
      </Page>
    </TagsOf>
  );
}
