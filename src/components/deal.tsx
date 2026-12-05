import { Box, Card, Group, Stack, Text } from "@mantine/core";
import type { CSSProperties } from "react";
import type { Call, Hands, Seat, Strain, Trick } from "../lib/bridge";
import { SEATS, SUITS } from "../lib/bridge";
import { CallChip, CardText, Mono, SuitIcon } from "./bridge";

const SEAT_NAME: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };

function Hand({
  seat,
  hands,
  hero,
  dealer,
}: {
  seat: Seat;
  hands: Hands;
  hero: Seat;
  dealer: Seat;
}) {
  return (
    <Stack gap={1}>
      <Group gap={4}>
        <Text fz={11} fw={600} c={seat === hero ? undefined : "dimmed"}>
          {SEAT_NAME[seat]}
          {seat === hero ? " (You)" : ""}
        </Text>
        {seat === dealer && (
          <Text fz={10} c="dimmed">
            dealer
          </Text>
        )}
      </Group>
      {SUITS.map((s) => (
        <Group key={s} gap={4} wrap="nowrap">
          <SuitIcon suit={s} size={13} />
          <Mono fz={13}>{hands[seat][s] || "—"}</Mono>
        </Group>
      ))}
    </Stack>
  );
}

function vulnerableSeats(v: string): Array<Seat> {
  if (v === "Both" || v === "All") {
    return [...SEATS];
  }
  if (v === "NS") {
    return ["N", "S"];
  }
  if (v === "EW") {
    return ["E", "W"];
  }
  return [];
}

/** Four hands around a compass. Vulnerable seats are marked on the compass. */
export function DealDiagram({
  hands,
  hero,
  dealer,
  vulnerable,
}: {
  hands: Hands;
  hero: Seat;
  dealer: Seat;
  vulnerable: string;
}) {
  const vul = vulnerableSeats(vulnerable);
  const compass = (
    <Box
      w={64}
      h={64}
      style={{
        position: "relative",
        borderRadius: 10,
        border: "1px solid var(--mantine-color-default-border)",
        background: "var(--mantine-color-default-hover)",
        margin: "0 auto",
      }}
      aria-label={`Vulnerable: ${vulnerable}`}
    >
      {SEATS.map((s) => {
        const pos: Record<Seat, CSSProperties> = {
          N: { top: 2, left: 0, right: 0, textAlign: "center" },
          S: { bottom: 2, left: 0, right: 0, textAlign: "center" },
          W: { left: 5, top: 23 },
          E: { right: 5, top: 23 },
        };
        return (
          <Text
            key={s}
            component="span"
            fz={11}
            fw={700}
            style={{
              position: "absolute",
              ...pos[s],
              color: vul.includes(s)
                ? "var(--mantine-color-red-text)"
                : "var(--mantine-color-dimmed)",
            }}
          >
            {s}
          </Text>
        );
      })}
    </Box>
  );
  return (
    <Card withBorder padding="sm">
      <Box
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr",
          gridTemplateRows: "auto auto auto",
          gap: 6,
          alignItems: "center",
        }}
      >
        <div />
        <Hand seat="N" hands={hands} hero={hero} dealer={dealer} />
        <div />
        <Hand seat="W" hands={hands} hero={hero} dealer={dealer} />
        {compass}
        <Box style={{ justifySelf: "end" }}>
          <Hand seat="E" hands={hands} hero={hero} dealer={dealer} />
        </Box>
        <div />
        <Hand seat="S" hands={hands} hero={hero} dealer={dealer} />
        <div />
      </Box>
    </Card>
  );
}

const AUCTION_COLS: Array<Seat> = ["W", "N", "E", "S"];

export function AuctionTable({ dealer, calls }: { dealer: Seat; calls: Array<Call> }) {
  const offset = AUCTION_COLS.indexOf(dealer);
  const cells: Array<Call | null> = [...Array<null>(offset).fill(null), ...calls];
  return (
    <Card withBorder padding="sm">
      <Box
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          rowGap: 6,
          columnGap: 6,
          justifyItems: "center",
        }}
      >
        {AUCTION_COLS.map((s) => (
          <Text key={s} fz="xs" fw={600} c="dimmed">
            {s}
          </Text>
        ))}
        {cells.map((c, i) => (c ? <CallChip key={i} call={c} /> : <span key={i} />))}
      </Box>
    </Card>
  );
}

const PLAY_COLS: Array<Seat> = ["S", "W", "N", "E"];

/**
 * One row per trick, columns S W N E. The card led is underlined; the winning card is boxed.
 * `ddLoss` gives, per trick, the change in the declaring side's double dummy tricks.
 */
export function PlayTable({
  tricks,
  ddDelta,
  heroDeclaring,
}: {
  tricks: Array<Trick>;
  ddDelta: Array<number | null> | null;
  heroDeclaring: boolean;
}) {
  return (
    <Card withBorder padding={0} px="sm">
      <Box
        style={{
          display: "grid",
          gridTemplateColumns: "28px repeat(4, 1fr) 40px",
          alignItems: "center",
          rowGap: 0,
        }}
      >
        <Text fz="xs" c="dimmed" py={6}>
          #
        </Text>
        {PLAY_COLS.map((s) => (
          <Text key={s} fz="xs" fw={600} c="dimmed" ta="center" py={6}>
            {s}
          </Text>
        ))}
        <Text fz="xs" c="dimmed" ta="right" py={6}>
          DD
        </Text>
        {tricks.map((t, i) => {
          const d = ddDelta?.[i] ?? null;
          // A change in DD tricks is good or bad for the user's side.
          const good = d === null || d === 0 ? null : heroDeclaring ? d > 0 : d < 0;
          return [
            <Mono key={`n${i}`} fz="xs" c="var(--mantine-color-dimmed)">
              {i + 1}
            </Mono>,
            ...PLAY_COLS.map((s) => {
              const c = t.cards[s];
              return (
                <Box
                  key={`${i}${s}`}
                  ta="center"
                  py={5}
                  style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}
                >
                  {c && (
                    <Box
                      component="span"
                      px={5}
                      py={1}
                      style={{
                        borderRadius: 5,
                        border:
                          t.winner === s
                            ? "1px solid var(--mantine-primary-color-filled)"
                            : "1px solid transparent",
                      }}
                    >
                      <CardText suit={c.suit} rank={c.rank} underline={t.leader === s} />
                    </Box>
                  )}
                </Box>
              );
            }),
            <Box key={`d${i}`} ta="right">
              <Mono
                fz="xs"
                c={
                  good === null
                    ? "var(--mantine-color-dimmed)"
                    : good
                      ? "var(--mantine-color-green-text)"
                      : "var(--mantine-color-red-text)"
                }
              >
                {d === null ? "" : d === 0 ? "·" : d > 0 ? `+${d}` : `−${-d}`}
              </Mono>
            </Box>,
          ];
        })}
      </Box>
    </Card>
  );
}

const DD_STRAINS: Array<Strain> = ["NT", "S", "H", "D", "C"];
const DD_SEATS: Array<Seat> = ["N", "S", "E", "W"];

export function DdTable({ table }: { table: Record<string, Record<string, number>> }) {
  return (
    <Card withBorder padding="sm">
      <Box
        style={{
          display: "grid",
          gridTemplateColumns: "40px repeat(4, 1fr)",
          rowGap: 6,
          alignItems: "center",
        }}
      >
        <span />
        {DD_SEATS.map((s) => (
          <Text key={s} fz="xs" fw={600} c="dimmed" ta="center">
            {s}
          </Text>
        ))}
        {DD_STRAINS.map((st) => [
          <Box key={st}>
            {st === "NT" ? <Text fz="sm">NT</Text> : <SuitIcon suit={st} size={15} />}
          </Box>,
          ...DD_SEATS.map((s) => {
            const n = table[st]?.[s] ?? 0;
            return (
              <Mono
                key={`${st}${s}`}
                fz={14}
                c={n >= 7 ? undefined : "var(--mantine-color-dimmed)"}
              >
                <Box component="span" display="block" ta="center">
                  {n >= 7 ? n - 6 : "–"}
                </Box>
              </Mono>
            );
          }),
        ])}
      </Box>
      <Text fz="xs" c="dimmed" mt="xs">
        Level each seat makes double dummy (tricks − 6). “–” means fewer than 7 tricks.
      </Text>
    </Card>
  );
}
