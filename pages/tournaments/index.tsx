import {
  Box,
  Button,
  Card,
  Drawer,
  Group,
  Stack,
  Text,
  Title,
  UnstyledButton,
} from "@mantine/core";
import {
  IconAward,
  IconCalendarEvent,
  IconCards,
  IconCheck,
  IconChevronDown,
  IconCircleCheck,
  IconCircleDashed,
  IconGitMerge,
  IconList,
  IconScale,
  IconX,
} from "@tabler/icons-react";
import type { LinkProps } from "@void/react";
import { Link } from "@void/react";
import type { ReactNode } from "react";
import { useState } from "react";
import { routeUrl } from "void/routes";
import { Mono } from "../../src/components/bridge";
import { BpBadge, BpLogo, StarCircle, TypeIcon } from "../../src/components/TournamentIcons";
import type { FilterDef, FilterOption } from "../../src/lib/filters";
import { FILTERS, filterQuery } from "../../src/lib/filters";
import {
  dateText,
  impColor,
  rankText,
  scoreColor,
  scoreText,
  toScoring,
  tournamentName,
} from "../../src/lib/format";
import type { Props } from "./index.server";

type Row = Props["tournaments"][number];

export default function TournamentsPage({ filter, counts, total, tournaments }: Props) {
  const [open, setOpen] = useState<FilterDef["key"] | null>(null);
  const sheet = FILTERS.find((f) => f.key === open);
  const thisYear = Number((tournaments[0]?.date ?? "").slice(0, 4)) || undefined;

  // Group by date, newest first (the loader already sorts).
  const groups: Array<{ date: string; rows: Array<Row> }> = [];
  for (const t of tournaments) {
    const g = groups.at(-1);
    if (g && g.date === t.date) {
      g.rows.push(t);
    } else {
      groups.push({ date: t.date, rows: [t] });
    }
  }

  return (
    <Stack gap="sm" p="md" maw={720} mx="auto">
      <Title order={2} fz={18} ta={{ base: "center", sm: "left" }}>
        Boards
      </Title>

      <Group gap={6} wrap="nowrap">
        {FILTERS.map((f) => {
          const v = filter[f.key];
          const opt = f.options.find((o) => o.value === v);
          const on = v !== "all";
          return (
            <Button
              key={f.key}
              size="compact-sm"
              radius="xl"
              variant={on ? "filled" : "default"}
              color={on ? "gray" : undefined}
              rightSection={<IconChevronDown size={14} />}
              onClick={() => setOpen(f.key)}
              styles={{ root: { height: 32, paddingInline: 12 } }}
            >
              {on ? `${f.label} · ${opt?.label}` : f.label}
            </Button>
          );
        })}
      </Group>

      {total === 0 ? (
        <Card withBorder padding="lg" mt="md">
          <Stack gap="xs" align="flex-start">
            <Text fw={600}>No tournaments yet</Text>
            <Text c="dimmed" fz="sm">
              Import the PBN files (or the ZIP) from the Funbridge History Exporter.
            </Text>
            <Button component={Link} href="/import" mt="xs">
              Import PBN
            </Button>
          </Stack>
        </Card>
      ) : tournaments.length === 0 ? (
        <Text c="dimmed" fz="sm" mt="md">
          No tournaments match these filters.
        </Text>
      ) : (
        groups.map((g) => (
          <Stack key={g.date} gap={8}>
            <Group gap={6} mt={6}>
              <IconCalendarEvent size={14} color="var(--mantine-color-dimmed)" />
              <Text fz="xs" fw={600} c="dimmed">
                {dateText(g.date, thisYear)}
              </Text>
            </Group>
            {g.rows.map((t) => (
              <TournamentCard key={t.id} t={t} />
            ))}
          </Stack>
        ))
      )}

      <Drawer
        opened={sheet !== undefined}
        onClose={() => setOpen(null)}
        position="bottom"
        size="auto"
        title={sheet?.label}
        radius="md"
        styles={{ title: { fontWeight: 600 }, content: { maxWidth: 720, margin: "0 auto" } }}
      >
        {sheet && (
          <Stack gap={0} pb="md">
            {sheet.options.map((o) => (
              <OptionRow
                key={o.value}
                option={o}
                count={counts[sheet.key]?.[o.value] ?? 0}
                selected={filter[sheet.key] === o.value}
                href={routeUrl("/tournaments", { query: filterQuery(filter, sheet.key, o.value) })}
                onPick={() => setOpen(null)}
              />
            ))}
          </Stack>
        )}
      </Drawer>
    </Stack>
  );
}

const OPTION_ICON: Record<NonNullable<FilterOption["icon"]> | "all", ReactNode> = {
  all: <IconList size={18} />,
  calendar: <TypeIcon family="DAILY" kind={null} size={18} />,
  series: <StarCircle size={18} color="var(--mantine-color-dimmed)" />,
  bp: <BpLogo size={18} color="var(--mantine-color-dimmed)" />,
  check: <IconCircleCheck size={18} />,
  dashed: <IconCircleDashed size={18} />,
};

function OptionRow({
  option,
  count,
  selected,
  href,
  onPick,
}: {
  option: FilterOption;
  count: number;
  selected: boolean;
  href: LinkProps["href"];
  onPick: () => void;
}) {
  return (
    <UnstyledButton
      component={Link}
      href={href}
      onClick={onPick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        height: 48,
        borderBottom: "1px solid var(--mantine-color-default-border)",
      }}
    >
      <Box w={22} c="dimmed" style={{ display: "flex", justifyContent: "center" }}>
        {option.icon ? OPTION_ICON[option.icon] : option.value === "all" ? OPTION_ICON.all : null}
      </Box>
      <Text
        flex={1}
        fw={selected ? 600 : 400}
        c={selected ? "var(--mantine-primary-color-text)" : undefined}
      >
        {option.label}
      </Text>
      <Mono c="var(--mantine-color-dimmed)">{count}</Mono>
      <Box w={22} style={{ display: "flex", justifyContent: "flex-end" }}>
        {selected && <IconCheck size={18} color="var(--mantine-primary-color-text)" />}
      </Box>
    </UnstyledButton>
  );
}

function Meta({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <Group gap={4} wrap="nowrap" c="dimmed" fz="xs">
      {icon}
      <span>{children}</span>
    </Group>
  );
}

function TournamentCard({ t }: { t: Row }) {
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
