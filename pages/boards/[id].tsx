import { ActionIcon, Box, Button, Card, Group, Loader, Stack, Tabs, Text } from "@mantine/core";
import {
  IconAward,
  IconChevronDown,
  IconChevronUp,
  IconFlask,
  IconGavel,
  IconNotes,
  IconPlayCard,
  IconStack2,
  IconTable,
  IconUsers,
} from "@tabler/icons-react";
import { Link } from "@void/react";
import { routeUrl } from "void/routes";
import { CardText, ContractChip, Mono } from "../../src/components/bridge";
import { AuctionTable, DdTable, DealDiagram, PlayTable } from "../../src/components/deal";
import { PageHeader, RowCard, rowStyle } from "../../src/components/ui";
import { useDds } from "../../src/components/useDds";
import type { Seat } from "../../src/lib/bridge";
import {
  mergeField,
  parseAuction,
  parseCard,
  parseContract,
  parseContractGroups,
  parseDeal,
  parsePlay,
  resultText,
  sameSide,
  nextSeat,
  toSeat,
  toSeatOrNull,
} from "../../src/lib/bridge";
import type { ScoringKind } from "../../src/lib/format";
import { impColor, pctColor, rankText, rawText, toScoring } from "../../src/lib/format";
import type { Props } from "./[id].server";

export default function BoardPage({ board: b, tournament: t, prevId, nextId }: Props) {
  const scoring = toScoring(t.scoring);
  const hero = toSeat(t.heroSeat, "S");
  const dealer = toSeat(b.dealer, "N");
  const hands = parseDeal(b.deal);
  const contract = parseContract(b.contract);
  const notPlayed = b.status === "NO_CONTRACT_OR_PLAY";
  const auction = parseAuction(b.auction);
  const tricks = parsePlay(b.play, contract?.strain ?? null);
  const declarer = toSeatOrNull(b.declarer);
  const leader = tricks[0]?.leader ?? null;

  const cards = tricks
    .flatMap((tr) => {
      const order: Array<Seat> = [
        tr.leader,
        nextSeat(tr.leader),
        nextSeat(tr.leader, 2),
        nextSeat(tr.leader, 3),
      ];
      return order.flatMap((x) => tr.cards[x] ?? []);
    })
    .map((c) => `${c.suit}${c.rank}`)
    .join("");

  const dds = useDds(
    hands
      ? {
          deal: b.deal,
          dealer,
          vulnerable: b.vulnerable,
          play: contract && leader && cards ? { trump: contract.strain, leader, cards } : undefined,
        }
      : null,
  );

  // Change of the declaring side's DD tricks during each trick.
  const pt = dds.status === "ready" ? dds.playTricks : null;
  const ddDelta = pt
    ? tricks.map((_, i) => {
        const a = pt[i * 4];
        const z = pt[Math.min(i * 4 + 4, pt.length - 1)];
        return a === undefined || z === undefined || a < 0 || z < 0 ? null : z - a;
      })
    : null;

  const scoreCol =
    b.score === null
      ? undefined
      : scoring === "MP"
        ? pctColor(b.score)
        : scoring === "IMP"
          ? impColor(b.score)
          : undefined;
  const scoreStr =
    b.score === null
      ? "—"
      : scoring === "MP"
        ? `${b.score.toFixed(0)}%`
        : rawText(b.score) + (scoring === "IMP" ? " IMP" : "");
  const lead = parseCard(b.lead ?? "");
  const defaultTab = notPlayed ? "dd" : "auction";

  const nav = (
    <Group gap={0} wrap="nowrap">
      <ActionIcon
        component={Link}
        href={prevId ? routeUrl("/boards/[id]", { params: { id: String(prevId) } }) : "#"}
        variant="subtle"
        color="gray"
        disabled={!prevId}
        aria-label="Previous board"
      >
        <IconChevronUp size={20} />
      </ActionIcon>
      <ActionIcon
        component={Link}
        href={nextId ? routeUrl("/boards/[id]", { params: { id: String(nextId) } }) : "#"}
        variant="subtle"
        color="gray"
        disabled={!nextId}
        aria-label="Next board"
      >
        <IconChevronDown size={20} />
      </ActionIcon>
    </Group>
  );

  return (
    <Stack gap="sm" p="md" pt={4} maw={720} mx="auto">
      <PageHeader
        title={`Board ${b.boardNo}`}
        back={routeUrl("/tournaments/[id]", { params: { id: String(t.id) } })}
        right={nav}
      />

      <Card withBorder padding="sm">
        {notPlayed ? (
          <Stack gap={4}>
            <Group justify="space-between">
              <Text fw={600} c="dimmed">
                Not played
              </Text>
              <Mono fz={22} fw={600} c="var(--mantine-color-dimmed)">
                —
              </Mono>
            </Group>
            <Text fz="xs" c="dimmed">
              No contract or play in the export. The deal, double dummy and the field are still
              available.
            </Text>
          </Stack>
        ) : (
          <Stack gap={6}>
            <Group justify="space-between" wrap="nowrap">
              <Group gap={8} wrap="nowrap">
                <ContractChip contract={b.contract} h={28} w={52} />
                <Text fz="sm" fw={600} c="dimmed">
                  {b.declarer ?? ""}
                </Text>
                <Mono fz={15}>{resultText(contract, b.tricks)}</Mono>
              </Group>
              <Mono fz={22} fw={600} c={scoreCol}>
                {scoreStr}
              </Mono>
            </Group>
            <Group justify="space-between" wrap="nowrap">
              <Group gap={12} c="dimmed" fz="xs" wrap="nowrap">
                {b.tricks !== null && (
                  <Group gap={4} wrap="nowrap">
                    <IconStack2 size={12} />
                    <span>{b.tricks} tricks</span>
                  </Group>
                )}
                {lead && leader && (
                  <Group gap={4} wrap="nowrap">
                    <IconPlayCard size={12} />
                    <span>{leader}</span>
                    <CardText suit={lead.suit} rank={lead.rank} />
                  </Group>
                )}
                {b.rank !== null && (
                  <Group gap={4} wrap="nowrap">
                    <IconAward size={12} />
                    <span>{rankText(b.rank, b.participantCount)}</span>
                  </Group>
                )}
              </Group>
              <Mono fz="sm">{rawText(b.rawScore)}</Mono>
            </Group>
          </Stack>
        )}
      </Card>

      {auction && contract && (
        <Group gap="xs">
          <Button
            component={Link}
            href={routeUrl("/boards/[id]/review", { params: { id: String(b.id) } })}
            variant="default"
            size="xs"
            leftSection={<IconNotes size={14} />}
          >
            Review
          </Button>
          {tricks.length > 0 && (
            <Button
              component={Link}
              href={routeUrl("/boards/[id]/lab", { params: { id: String(b.id) } })}
              variant="default"
              size="xs"
              leftSection={<IconFlask size={14} />}
            >
              Solver lab
            </Button>
          )}
        </Group>
      )}

      <Tabs defaultValue={defaultTab} variant="pills" radius="md" keepMounted={false}>
        <Tabs.List
          grow
          mb="sm"
          style={{ background: "var(--mantine-color-default-hover)", borderRadius: 10, padding: 3 }}
        >
          <Tabs.Tab value="auction" leftSection={<IconGavel size={14} />} disabled={!auction}>
            Auction
          </Tabs.Tab>
          <Tabs.Tab
            value="play"
            leftSection={<IconPlayCard size={14} />}
            disabled={tricks.length === 0}
          >
            Play
          </Tabs.Tab>
          <Tabs.Tab value="dd" leftSection={<IconTable size={14} />}>
            DD
          </Tabs.Tab>
          <Tabs.Tab
            value="field"
            leftSection={<IconUsers size={14} />}
            disabled={!b.contractGroups}
          >
            Field
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="auction">
          <Stack gap="sm">
            {hands && (
              <DealDiagram hands={hands} hero={hero} dealer={dealer} vulnerable={b.vulnerable} />
            )}
            {auction && <AuctionTable dealer={auction.dealer} calls={auction.calls} />}
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="play">
          <Stack gap="xs">
            <PlayTable
              tricks={tricks}
              ddDelta={ddDelta}
              heroDeclaring={declarer ? sameSide(declarer, hero) : false}
            />
            <Text fz="xs" c="dimmed">
              Lead underlined, winning card boxed. DD: change in declarer&apos;s double dummy tricks
              during the trick
              {dds.status === "loading" ? " (computing…)" : ""}.
            </Text>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="dd">
          <Stack gap="sm">
            {hands && (
              <DealDiagram hands={hands} hero={hero} dealer={dealer} vulnerable={b.vulnerable} />
            )}
            {dds.status === "loading" && (
              <Group gap="xs">
                <Loader size="xs" />
                <Text fz="sm" c="dimmed">
                  Solving double dummy…
                </Text>
              </Group>
            )}
            {dds.status === "error" && (
              <Text fz="sm" c="red">
                Double dummy failed: {dds.message}
              </Text>
            )}
            {dds.status === "ready" && (
              <>
                <DdTable table={dds.table} />
                <Card withBorder padding="sm">
                  <Group justify="space-between">
                    <Text fz="sm" c="dimmed">
                      Par
                    </Text>
                    <Group gap="xs">
                      <Text fz="sm">{dds.par.contracts.join(", ")}</Text>
                      <Mono fz="sm" fw={600}>
                        {rawText(dds.par.score)}
                      </Mono>
                    </Group>
                  </Group>
                </Card>
              </>
            )}
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="field">
          <Field b={b} scoring={scoring} />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}

function Field({ b, scoring }: { b: Props["board"]; scoring: ScoringKind }) {
  const rows = mergeField(parseContractGroups(b.contractGroups));
  const mine = (r: (typeof rows)[number]) =>
    !!b.contract &&
    r.contract === b.contract &&
    r.declarer === b.declarer &&
    r.tricks === b.tricks &&
    (b.rawScore === null || r.score === b.rawScore);
  return (
    <Stack gap={6}>
      <Group gap={10} px="sm" fz="xs" c="dimmed" wrap="nowrap">
        <Box w={75}>Contract</Box>
        <Box w={18}>By</Box>
        <Box w={24}>Tr</Box>
        <Box flex={1}>Score</Box>
        <Box w={48} ta="right">
          {scoring === "IMP" ? "IMP" : "%"}
        </Box>
        <Box w={44} ta="right">
          Players
        </Box>
      </Group>
      <RowCard>
        {rows.map((r, i) => {
          const me = mine(r);
          return (
            <Box
              key={i}
              style={{
                ...rowStyle,
                minHeight: 36,
                background: me ? "var(--mantine-color-default-hover)" : undefined,
                marginInline: -12,
                paddingInline: 12,
              }}
            >
              <ContractChip contract={r.contract} slot />
              <Text w={18} fz="xs" fw={600} c="dimmed">
                {r.declarer ?? ""}
              </Text>
              <Mono fz="xs" c="var(--mantine-color-dimmed)">
                <Box component="span" w={24} display="inline-block">
                  {r.tricks ?? ""}
                </Box>
              </Mono>
              <Group flex={1} gap={4} wrap="nowrap">
                <Mono fz="xs">{rawText(r.score)}</Mono>
                {me && (
                  <Text fz={10} c="dimmed">
                    You
                  </Text>
                )}
              </Group>
              <Box w={48} ta="right">
                <Mono
                  fz={13}
                  c={
                    scoring === "MP"
                      ? pctColor(r.result)
                      : scoring === "IMP"
                        ? impColor(r.result)
                        : undefined
                  }
                >
                  {scoring === "MP" ? `${r.result}%` : rawText(r.result)}
                </Mono>
              </Box>
              <Box w={44} ta="right">
                <Mono fz="xs" c="var(--mantine-color-dimmed)">
                  {r.count}
                </Mono>
              </Box>
            </Box>
          );
        })}
      </RowCard>
      <Text fz="xs" c="dimmed">
        From the field distribution in the export (contract, declarer, tricks, score, players).
      </Text>
    </Stack>
  );
}
