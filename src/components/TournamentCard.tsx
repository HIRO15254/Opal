import { Card, Group, Stack, Text } from "@mantine/core";
import {
  IconAward,
  IconCards,
  IconCheck,
  IconGitMerge,
  IconScale,
  IconX,
} from "@tabler/icons-react";
import { Link } from "@void/react";
import type { ReactNode } from "react";
import { routeUrl } from "void/routes";
import type { TournamentRow } from "../lib/tournament-list";
import {
  impColor,
  rankText,
  scoreColor,
  scoreText,
  toScoring,
  tournamentName,
} from "../lib/format";
import { Mono } from "./bridge";
import { BpBadge, TypeIcon } from "./TournamentIcons";

function Meta({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <Group gap={4} wrap="nowrap" c="dimmed" fz="xs">
      {icon}
      <span>{children}</span>
    </Group>
  );
}

export function TournamentCard({ t }: { t: TournamentRow }) {
  const ko = t.kind === "KNOCKOUT" ? t.lastMatch : null;
  let big: string;
  let sub: ReactNode;
  let color: string | undefined;
  if (ko) {
    big = ko.bye ? "Bye" : `${ko.ourScore ?? "–"}–${ko.theirScore ?? "–"}`;
    color = ko.bye ? undefined : impColor((ko.ourScore ?? 0) - (ko.theirScore ?? 0), 30);
    sub = (
      <Meta icon={ko.won ? <IconCheck size={12} /> : <IconX size={12} />}>
        {ko.won ? "Won" : ko.won === false ? "Lost" : "In play"}
      </Meta>
    );
  } else {
    big = scoreText(toScoring(t.scoring), t.score);
    color = scoreColor(toScoring(t.scoring), t.score, t.boardCount);
    sub = t.rank ? (
      <Meta icon={<IconAward size={12} />}>{rankText(t.rank, t.participantCount)}</Meta>
    ) : null;
  }
  return (
    <Card
      component={Link}
      href={routeUrl("/tournaments/[id]", { params: { id: String(t.id) } })}
      withBorder
      padding="sm"
      h={68}
      style={{ justifyContent: "center" }}
    >
      <Group wrap="nowrap" gap="sm">
        <Stack gap={4} flex={1} miw={0}>
          <Group gap={6} wrap="nowrap">
            <TypeIcon family={t.family} kind={t.kind} />
            <Text fw={600} truncate>
              {tournamentName(t)}
            </Text>
            <BpBadge coefficient={t.coefficient} />
          </Group>
          <Group gap={10} wrap="nowrap">
            {ko ? (
              <Meta icon={<IconGitMerge size={12} />}>Round {ko.round}</Meta>
            ) : (
              <Meta icon={<IconCards size={12} />}>{t.boardCount} boards</Meta>
            )}
            <Meta icon={<IconScale size={12} />}>{t.scoring === "RAW" ? "Points" : t.scoring}</Meta>
          </Group>
        </Stack>
        <Stack gap={2} align="flex-end" style={{ flexShrink: 0 }}>
          <Mono fz={17} fw={600} c={color}>
            {big}
          </Mono>
          {sub}
        </Stack>
      </Group>
    </Card>
  );
}
