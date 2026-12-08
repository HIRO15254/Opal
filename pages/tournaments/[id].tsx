import {
  ActionIcon,
  Badge,
  Box,
  Card,
  Group,
  SimpleGrid,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import {
  IconAward,
  IconCards,
  IconCoin,
  IconDownload,
  IconGitMerge,
  IconScale,
} from "@tabler/icons-react";
import { Link } from "@void/react";
import type { ReactNode } from "react";
import { routeUrl } from "void/routes";
import { ContractChip, Mono } from "../../src/components/bridge";
import { BpBadge, LevelCircle, TypeIcon } from "../../src/components/TournamentIcons";
import { PageHeader, RowCard, rowStyle, Section, Stat, Tile } from "../../src/components/ui";
import { parseContract, resultText } from "../../src/lib/bridge";
import type { ScoringKind } from "../../src/lib/format";
import {
  dateText,
  impColor,
  pctColor,
  rankText,
  rawText,
  scoreColor,
  scoreText,
  toScoring,
  tournamentName,
} from "../../src/lib/format";
import type { Props } from "./[id].server";

type BoardRow = Props["boards"][number];

const familyLabel = (f: string) =>
  f === "DAILY"
    ? "Daily"
    : f === "SERIES"
      ? "Series"
      : f === "BP_CIRCUIT"
        ? "BP Circuit"
        : "Tournament";

export default function TournamentPage({ tournament: t, matches, boards }: Props) {
  const scoring = toScoring(t.scoring);
  const knockout = t.kind === "KNOCKOUT";
  const name = tournamentName(t);
  const played = boards.filter((b) => b.status !== "NO_CONTRACT_OR_PLAY").length;
  const last = matches.at(-1);

  const subtitle = knockout ? `${familyLabel(t.family)} · knockout` : familyLabel(t.family);

  let big: string;
  let bigColor: string | undefined;
  let under: ReactNode = t.rank ? rankText(t.rank, t.participantCount) : null;
  if (knockout && last) {
    big = `R${last.round}`;
    const won = last.opponentId ? last.winnerId !== last.opponentId : true;
    under = last.status === "FINISHED" ? (won ? "through" : "out") : "in play";
    bigColor = undefined;
  } else {
    big = scoreText(scoring, t.score);
    bigColor = scoreColor(scoring, t.score, t.boardCount);
  }

  return (
    <Stack gap="sm" p="md" pt={4} maw={720} mx="auto">
      <PageHeader
        title={name}
        back="/tournaments"
        right={
          // A plain link: /api/export answers with the file as a download.
          <ActionIcon
            component="a"
            href={`/api/export?id=${t.id}`}
            variant="subtle"
            color="gray"
            size="lg"
            aria-label="Download PBN"
          >
            <IconDownload size={20} />
          </ActionIcon>
        }
      />

      <Card withBorder padding="md">
        <Stack gap="sm">
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <Group gap="sm" wrap="nowrap" miw={0}>
              {t.family === "SERIES" && t.level ? (
                <LevelCircle level={t.level} size={40} />
              ) : (
                <Tile>
                  <TypeIcon family={t.family} kind={t.kind} size={20} />
                </Tile>
              )}
              <Stack gap={0} miw={0}>
                <Text fz="xs" c="dimmed">
                  {subtitle} · {dateText(t.date)}
                </Text>
                <Group gap={6} wrap="nowrap">
                  <Text fz={17} fw={700} truncate>
                    {name}
                  </Text>
                  <BpBadge coefficient={t.coefficient} height={20} />
                </Group>
              </Stack>
            </Group>
            <Stack gap={0} align="flex-end" style={{ flexShrink: 0 }}>
              <Mono fz={26} fw={600} c={bigColor}>
                {big}
              </Mono>
              {under && (
                <Group gap={4} c="dimmed" fz="xs" wrap="nowrap">
                  {!knockout && <IconAward size={12} />}
                  <span>{under}</span>
                </Group>
              )}
            </Stack>
          </Group>
          <SimpleGrid
            cols={t.awarded !== null ? 3 : 2}
            pt="sm"
            style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}
          >
            <Stat
              label="Played"
              icon={<IconCards size={12} />}
              value={`${played} / ${boards.length}`}
            />
            <Stat
              label="Scoring"
              icon={<IconScale size={12} />}
              value={scoring === "RAW" ? "Points" : scoring}
            />
            {t.awarded !== null && (
              <Stat label="Awarded" icon={<IconCoin size={12} />} value={`${t.awarded} BP`} />
            )}
          </SimpleGrid>
        </Stack>
      </Card>

      {knockout ? (
        <Knockout matches={matches} boards={boards} />
      ) : (
        <BoardList boards={boards} scoring={scoring} />
      )}
    </Stack>
  );
}

const boardHref = (id: number) => routeUrl("/boards/[id]", { params: { id: String(id) } });

function Contract({ b }: { b: Pick<BoardRow, "contract" | "declarer" | "tricks"> }) {
  return (
    <Box
      style={{
        display: "grid",
        gridTemplateColumns: "75px 18px 28px",
        gap: 6,
        alignItems: "center",
      }}
    >
      <ContractChip contract={b.contract} slot />
      <Text fz="xs" fw={600} c="dimmed">
        {b.declarer ?? ""}
      </Text>
      <Mono fz="sm">{resultText(parseContract(b.contract), b.tricks)}</Mono>
    </Box>
  );
}

function BoardList({ boards, scoring }: { boards: Array<BoardRow>; scoring: ScoringKind }) {
  return (
    <Section
      icon={<IconCards size={14} />}
      title="Boards"
      right={
        scoring === "IMP" ? "IMP vs field · score" : scoring === "MP" ? "MP% · score" : "score"
      }
    >
      <RowCard>
        {boards.map((b) => {
          const notPlayed = b.status === "NO_CONTRACT_OR_PLAY";
          const v = b.score;
          const col =
            v === null
              ? undefined
              : scoring === "MP"
                ? pctColor(v)
                : scoring === "IMP"
                  ? impColor(v)
                  : undefined;
          return (
            <UnstyledButton key={b.id} component={Link} href={boardHref(b.id)} style={rowStyle}>
              <Mono fz="xs" c="var(--mantine-color-dimmed)">
                <Box component="span" w={22} display="inline-block" ta="right">
                  {b.boardNo}
                </Box>
              </Mono>
              <Box flex={1} miw={0}>
                {notPlayed ? (
                  <Text fz="sm" c="dimmed">
                    Not played
                  </Text>
                ) : (
                  <Contract b={b} />
                )}
              </Box>
              <Box w={56} ta="right">
                <Mono fz={14} c={col}>
                  {notPlayed
                    ? ""
                    : v === null
                      ? "—"
                      : scoring === "MP"
                        ? `${v.toFixed(1)}%`
                        : scoring === "IMP"
                          ? rawText(v)
                          : rawText(v)}
                </Mono>
              </Box>
              <Box w={48} ta="right">
                <Mono fz="xs" c="var(--mantine-color-dimmed)">
                  {notPlayed ? "" : rawText(b.rawScore)}
                </Mono>
              </Box>
            </UnstyledButton>
          );
        })}
      </RowCard>
    </Section>
  );
}

function Knockout({ matches, boards }: { matches: Props["matches"]; boards: Array<BoardRow> }) {
  return (
    <>
      <Section icon={<IconGitMerge size={14} />} title="Rounds">
        <RowCard>
          {matches.map((m) => {
            const bye = !m.opponentId;
            const won = bye || m.winnerId !== m.opponentId;
            const diff = (m.ourScore ?? 0) - (m.theirScore ?? 0);
            return (
              <Box key={m.id} style={{ ...rowStyle, minHeight: 52 }}>
                <Badge variant="default" radius="sm" size="lg" w={36} px={0}>
                  R{m.round}
                </Badge>
                <Stack gap={0} flex={1}>
                  <Text fw={500}>{bye ? "Bye" : `vs player ${m.opponentId}`}</Text>
                  <Text fz="xs" c="dimmed">
                    {m.boards} boards
                  </Text>
                </Stack>
                <Stack gap={0} align="flex-end">
                  {!bye && (
                    <Mono fz={15} c={impColor(diff, 30)}>
                      {m.ourScore}–{m.theirScore}
                    </Mono>
                  )}
                  <Text fz="xs" c="dimmed">
                    {bye ? "Through" : m.status !== "FINISHED" ? "In play" : won ? "Won" : "Lost"}
                  </Text>
                </Stack>
              </Box>
            );
          })}
        </RowCard>
      </Section>
      {matches
        .filter((m) => boards.some((b) => b.roundNumber === m.round))
        .map((m) => (
          <Section key={m.id} icon={<IconCards size={14} />} title={`Round ${m.round} · boards`}>
            <Group gap={10} px="sm" fz="xs" c="dimmed" wrap="nowrap">
              <Box w={22} />
              <Box flex={1}>You</Box>
              <Box flex={1}>Other table</Box>
              <Box w={34} ta="right">
                IMP
              </Box>
            </Group>
            <RowCard>
              {boards
                .filter((b) => b.roundNumber === m.round)
                .map((b) => (
                  <UnstyledButton
                    key={b.id}
                    component={Link}
                    href={boardHref(b.id)}
                    style={rowStyle}
                  >
                    <Box w={22} ta="right">
                      <Mono fz="xs" c="var(--mantine-color-dimmed)">
                        {b.matchBoardNumber ?? b.boardNo}
                      </Mono>
                    </Box>
                    <Group flex={1} gap={6} wrap="nowrap">
                      <ContractChip
                        contract={b.status === "NO_CONTRACT_OR_PLAY" ? null : b.contract}
                        slot
                      />
                      <Mono fz="xs" c="var(--mantine-color-dimmed)">
                        {rawText(b.rawScore)}
                      </Mono>
                    </Group>
                    <Group flex={1} gap={6} wrap="nowrap">
                      <ContractChip contract={b.opponentContract} slot />
                      <Mono fz="xs" c="var(--mantine-color-dimmed)">
                        {rawText(b.opponentRawScore)}
                      </Mono>
                    </Group>
                    <Box w={34} ta="right">
                      <Mono fz={14} c={b.impDelta === null ? undefined : impColor(b.impDelta)}>
                        {b.impDelta === null ? "—" : rawText(b.impDelta)}
                      </Mono>
                    </Box>
                  </UnstyledButton>
                ))}
            </RowCard>
          </Section>
        ))}
    </>
  );
}
