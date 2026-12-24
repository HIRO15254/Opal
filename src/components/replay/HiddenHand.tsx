// A hidden hand as the user could picture it. Two things are always told apart: what follows from
// the bidding, the leads and the cards seen (情報), and what the drawn deals make likely (推定).
import { Drawer, Group, Stack, Table, Text, useMatches, VisuallyHidden } from "@mantine/core";
import type { ReactNode } from "react";
import type { Seat, Suit } from "../../lib/bridge";
import { SUITS } from "../../lib/bridge";
import type { Bounds, Moment, Replay } from "../../lib/replay";
import { goneAt, suitOf, unseenAt } from "../../lib/replay";
import type { Guesses, HandGuess } from "../../lib/review/guess";
import type { Claim, Hand } from "../../lib/review/info";
import { describe, hcp } from "../../lib/review/info";
import { CERTAINTY } from "../../lib/review/words";
import { CardList, SuitIcon } from "../cards";
import { Prose } from "../Prose";
import classes from "./HiddenHand.module.css";

type Range = [number, number];

/** What a hand has played by a moment, to take off what it was dealt. */
function spentBy(m: Moment, seat: Seat) {
  const played = m.kind === "card" ? m.before.played[seat] : [];
  return {
    any: played.length > 0,
    hcp: hcp(played.map((c) => c.slice(1)).join("")),
    of: (u: Suit) => played.filter((c) => suitOf(c) === u).length,
  };
}

const span = ([lo, hi]: Range, less: number) =>
  lo === hi ? `${lo - less}` : `${lo - less}–${hi - less}`;
/** A range that may have no end worth naming: `open` is as good as none. */
const told = ([lo, hi]: Range, less: number, open: number) =>
  hi < open ? span([lo, hi], less) : lo > less ? `${lo - less}+` : "—";
const OPEN = { hcp: 25, length: 9 };

const guessOf = (guesses: Guesses | null, m: Moment, seat: Seat) =>
  guesses?.[m.key]?.find((h) => h.seat === seat) ?? null;

/** What a hand has left and, where that is another, what it was dealt. */
function Both({ less, text }: { less: number; text: (less: number) => string }) {
  const [now, dealt] = [text(less), text(0)];
  return (
    <b className={classes.both}>
      {now}
      {dealt !== now && (
        <small>
          <VisuallyHidden>最初は</VisuallyHidden>
          {dealt}
        </small>
      )}
    </b>
  );
}

/** On the table: the ranges in little room. */
export function Ghost({
  moment: m,
  seat,
  bounds,
  guesses,
  wide,
}: {
  moment: Moment;
  seat: Seat;
  bounds: Bounds;
  /** Null while the user is to think for themselves, and until they are computed. */
  guesses: Guesses | null;
  /** Lying across the table rather than at its side. */
  wide: boolean;
}) {
  const spent = spentBy(m, seat);
  const guess = guessOf(guesses, m, seat);
  return (
    <span className={classes.ghost} data-wide={wide || undefined}>
      <span className={classes.both}>
        {spent.any && (
          <>
            いま<small>最初</small>
          </>
        )}
      </span>
      <span>HCP</span>
      {SUITS.map((u) => (
        <SuitIcon key={u} suit={u} />
      ))}
      <span>情報</span>
      <Both less={spent.hcp} text={(n) => told(bounds.hcp, n, OPEN.hcp)} />
      {SUITS.map((u) => (
        <Both key={u} less={spent.of(u)} text={(n) => told(bounds.length[u], n, OPEN.length)} />
      ))}
      <span>推定</span>
      <Both less={spent.hcp} text={(n) => (guess ? span(guess.hcp, n) : "—")} />
      {SUITS.map((u) => (
        <Both
          key={u}
          less={spent.of(u)}
          text={(n) => (guess ? span(guess.length[u].range, n) : "—")}
        />
      ))}
    </span>
  );
}

/** A claim with where it comes from. */
export function ClaimLine({
  claim: c,
  gone,
  cited = false,
  children,
}: {
  claim: Claim;
  /** The cards the hand cannot have held (goneAt). */
  gone: Array<string>;
  /** The review's reasoning rests on it. */
  cited?: boolean;
  /** In front of what it says. */
  children?: ReactNode;
}) {
  return (
    <div>
      <Text fz="sm">
        {children}
        <Prose text={describe(c.shows, gone)} />
      </Text>
      <Text fz="xs" c="dimmed">
        {c.id}・{CERTAINTY[c.certainty]}・<Prose text={c.note} />
        {cited && "（この判断の根拠）"}
      </Text>
    </div>
  );
}

const RANKS = "AKQJT98765432".split("");
/** Of the bars, in px. */
const TALLEST = 28;
const countOf = (hand: Hand) => SUITS.reduce((n, u) => n + hand[u].length, 0);

/** Every card by suit; those the user has seen, in a hand or played, are grey. */
export function Unseen({
  replay,
  moment,
  chance,
}: {
  replay: Replay;
  moment: Moment;
  /** How often the hand looked at holds a card, in percent; null where it is not counted. */
  chance?: (card: string) => number | null;
}) {
  const hand = unseenAt(replay, moment);
  return (
    <div>
      <Text fz="sm" fw={600}>
        まだ見えていないカード（{countOf(hand)}枚）
      </Text>
      <Text fz="xs" c="dimmed" mb={6}>
        灰色は、もう見えているカードです。
      </Text>
      <div className={classes.unseen}>
        {SUITS.map((u) => (
          <div key={u}>
            <SuitIcon suit={u} />
            <span
              className={classes.ranks}
              role="img"
              aria-label={hand[u].split("").join(" ") || "なし"}
            >
              {RANKS.map((rank) => (
                <span key={rank} data-seen={!hand[u].includes(rank) || undefined}>
                  {rank}
                  {chance && <small>{hand[u].includes(rank) && chance(u + rank)}</small>}
                </span>
              ))}
            </span>
            <small>{hand[u].length}枚</small>
          </div>
        ))}
      </div>
    </div>
  );
}

/** What the bars of the four suits have in common, so that they compare. */
function scaleOf(guess: HandGuess, spent: { of: (u: Suit) => number }) {
  const all = SUITS.flatMap((u) =>
    guess.length[u].each.map(([n, percent]) => ({ n: n - spent.of(u), percent })),
  );
  const from = Math.min(...all.map((x) => x.n));
  const to = Math.max(...all.map((x) => x.n));
  return {
    lengths: Array.from({ length: to - from + 1 }, (_, i) => from + i),
    most: Math.max(...all.map((x) => x.percent)),
  };
}

/** How often a suit has each length: the percentage over its bar, the length under it, left and dealt. */
function Bars({
  each,
  less,
  scale,
}: {
  each: HandGuess["length"][Suit]["each"];
  less: number;
  scale: ReturnType<typeof scaleOf>;
}) {
  const percents = new Map(each.map(([n, percent]) => [n - less, percent]));
  return (
    <span
      className={classes.bars}
      role="img"
      aria-label={[...percents].map(([n, percent]) => `${n}枚 ${percent}%`).join("、")}
    >
      {scale.lengths.map((n) => {
        const percent = percents.get(n);
        return (
          <span key={n}>
            {percent}
            {percent !== undefined && <i style={{ height: (percent / scale.most) * TALLEST }} />}
            <small>{n}</small>
            {less > 0 && <small>{n + less}</small>}
          </span>
        );
      })}
    </span>
  );
}

/** What was known of all the hidden hands at a moment. */
export function Known({
  replay: r,
  moment: m,
  claims,
  cited,
}: {
  replay: Replay;
  moment: Moment;
  /** Those known at the moment. */
  claims: Array<Claim>;
  /** The claims the review's reasoning rests on. */
  cited: Array<string>;
}) {
  return (
    <Stack gap="sm">
      {claims.length === 0 && (
        <Text fz="sm" c="dimmed">
          見えない手について、確かめられる情報はまだありません。
        </Text>
      )}
      {claims.map((c) => (
        <Group key={c.id} gap="xs" wrap="nowrap" align="flex-start">
          <Text fz="sm" fw={650}>
            {c.seat}
          </Text>
          <ClaimLine claim={c} gone={goneAt(r, m, c.seat)} cited={cited.includes(c.id)} />
        </Group>
      ))}
      <Unseen replay={r} moment={m} />
    </Stack>
  );
}

/** Everything there is to know of one hidden hand at a moment. */
export function SeatSheet({
  opened,
  onClose,
  title,
  replay: r,
  moment: m,
  seat,
  bounds,
  claims,
  guesses,
  uncomputed,
}: {
  opened: boolean;
  onClose: () => void;
  title: string;
  replay: Replay;
  moment: Moment;
  seat: Seat;
  bounds: Bounds;
  /** Those known at the moment, of every hand. */
  claims: Array<Claim>;
  guesses: Guesses | null;
  /** The server has not got to the guesses yet. */
  uncomputed: boolean;
}) {
  const look = useMatches({
    base: { position: "bottom", size: "85%" } as const,
    md: { position: "right", size: 440 } as const,
  });
  const spent = spentBy(m, seat);
  const own = claims.filter((c) => c.seat === seat);
  const played = m.kind === "card" ? m.before.played[seat] : [];
  const out = m.kind === "card" ? m.before.out[seat] : [];
  const gone = goneAt(r, m, seat);
  const guess = guessOf(guesses, m, seat);
  const scale = guess && scaleOf(guess, spent);
  const chances = new Map(guess?.honors);
  return (
    <Drawer
      opened={opened}
      onClose={onClose}
      {...look}
      title={title}
      styles={{
        content: look.position === "bottom" ? { borderRadius: "16px 16px 0 0" } : {},
        body: { paddingBottom: "calc(16px + env(safe-area-inset-bottom))" },
      }}
    >
      <Stack gap="md">
        {spent.any && (
          <Text fz="sm">太字はいまの残り、その下の小さい数字は最初に配られたときの値です。</Text>
        )}
        <div>
          <Table fz="sm" horizontalSpacing={6} verticalSpacing={6}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th pl={0} />
                <Table.Th>情報</Table.Th>
                <Table.Th>推定</Table.Th>
                <Table.Th pr={0}>枚数ごとの見込み（%）</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              <Table.Tr>
                <Table.Td pl={0}>HCP</Table.Td>
                <Table.Td>
                  <Both less={spent.hcp} text={(n) => told(bounds.hcp, n, OPEN.hcp)} />
                </Table.Td>
                <Table.Td>
                  <Both less={spent.hcp} text={(n) => (guess ? span(guess.hcp, n) : "—")} />
                </Table.Td>
                <Table.Td pr={0} />
              </Table.Tr>
              {SUITS.map((u) => (
                <Table.Tr key={u}>
                  <Table.Td pl={0}>
                    <SuitIcon suit={u} />
                  </Table.Td>
                  <Table.Td>
                    <Both less={spent.of(u)} text={(n) => told(bounds.length[u], n, OPEN.length)} />
                  </Table.Td>
                  <Table.Td>
                    <Both
                      less={spent.of(u)}
                      text={(n) => (guess ? span(guess.length[u].range, n) : "—")}
                    />
                  </Table.Td>
                  <Table.Td pr={0}>
                    {guess && scale ? (
                      <Bars each={guess.length[u].each} less={spent.of(u)} scale={scale} />
                    ) : (
                      "—"
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          {uncomputed && (
            <Text fz="sm" mt={6}>
              推定はまだ計算していません。計算が終わると、ここに出ます。
            </Text>
          )}
          <Text fz="xs" c="dimmed" mt={6}>
            情報は、ビッドやリードの意味と、見えたカードの枚数から言える範囲です。推定は、情報に合うディールをたくさん作って数えたもので、10回のうち8回が入る範囲です。約束は1割、推測は3割ほど外れるものとして作るので、情報の範囲から出ることもあります。
          </Text>
        </div>
        {played.length > 0 && (
          <div>
            <Text fz="sm" fw={600} mb={2}>
              出したカード
            </Text>
            <Text component="div" fz="sm">
              <CardList cards={played} />
              {out.length > 0 && (
                <>
                  {" "}
                  {out.map((u) => (
                    <SuitIcon key={u} suit={u} />
                  ))}{" "}
                  はもうない
                </>
              )}
            </Text>
          </div>
        )}
        <Stack gap="xs">
          <Text fz="sm" fw={600}>
            ビッドとリードから
          </Text>
          {own.length === 0 && (
            <Text fz="sm" c="dimmed">
              この手についての情報はまだありません。
            </Text>
          )}
          {own.map((c) => (
            <ClaimLine key={c.id} claim={c} gone={gone} />
          ))}
        </Stack>
        <Unseen replay={r} moment={m} chance={(card) => chances.get(card) ?? null} />
        {guess && (
          <Text fz="xs" c="dimmed" mt={-8}>
            カードの下の数字は、{seat}がそのオナーを持っている見込み（%）です。
          </Text>
        )}
      </Stack>
    </Drawer>
  );
}
