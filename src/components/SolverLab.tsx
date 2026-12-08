import {
  Anchor,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Group,
  Loader,
  NativeSelect,
  NumberInput,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
} from "@mantine/core";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import type { Seat, Suit } from "../lib/bridge";
import { isSuit, SEATS, SUITS, toSeatOrNull } from "../lib/bridge";
import type {
  Certainty,
  Claim,
  Info,
  ReadCard,
  ReviewBoard,
  Shows,
  View,
} from "../lib/review/info";
import { CONFIDENCE, describe } from "../lib/review/info";
import type { Lab } from "../lib/review/lab";
import { startLab } from "../lib/review/lab";
import { ORDER } from "../lib/review/leads";
import type { Odds } from "../lib/review/odds";
import { BANDS, judge, levelOf } from "../lib/review/odds";
import { CardList, Mono, PlayingCard, SuitIcon } from "./bridge";
import { Section } from "./ui";
import { VERDICT_COLOR, VerdictBadge } from "./verdict";

/** A claim of the ledger as the lab holds it: switched on or off, from the board or by hand. */
interface LabClaim extends Claim {
  on: boolean;
  manual: boolean;
}

interface Settings {
  deals: number;
  agreed: number;
  inferred: number;
  fine: number;
  mistake: number;
}

interface Result {
  /** The card number of the decision. */
  n: number;
  odds: Odds;
  /** Solving time; null for the odds the review was written from. */
  ms: number | null;
}

type Solve = (
  info: Info,
  deals: number,
  confidence: Record<Certainty, number>,
) => Promise<{ odds: Odds; ms: number }>;

/** A NumberInput value: empty while nothing is typed. */
type Field = number | string;

const DEFAULTS: Settings = {
  deals: 200,
  agreed: CONFIDENCE.agreed,
  inferred: CONFIDENCE.inferred,
  fine: BANDS.fine,
  mistake: BANDS.mistake,
};
// U+FE0E asks for the text glyph; without it Windows draws ♦ and ♥ as emoji. <option> holds text only, so SuitIcon can't be used here.
const SYMBOL: Record<Suit, string> = { S: "♠\uFE0E", H: "♥\uFE0E", D: "♦\uFE0E", C: "♣\uFE0E" };
const DECK = SUITS.flatMap((u) => ORDER.split("").map((r) => u + r));
const LEVELS = ["fine", "questionable", "mistake"] as const;
const CERTAINTIES = [
  { value: "agreed", label: "agreed" },
  { value: "inferred", label: "inferred" },
];
const EMPTY_LENGTHS: Record<Suit, [Field, Field]> = {
  S: ["", ""],
  H: ["", ""],
  D: ["", ""],
  C: ["", ""],
};

const percent = (x: number) => `${Math.round(x * 100)}%`;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const toCertainty = (v: string): Claim["certainty"] => (v === "inferred" ? "inferred" : "agreed");

function cardLabel(card: string) {
  const suit = card[0];
  return `${isSuit(suit) ? SYMBOL[suit] : ""}${card.slice(1)}`;
}

function role(info: Info, seat: Seat) {
  if (seat === info.hero) {
    return "You";
  }
  if (seat === info.dummy) {
    return "Dummy";
  }
  if (seat === info.declarer) {
    return "Declarer";
  }
  return info.declaring ? "Defender" : "Partner";
}

/** The claims that are known at a decision and are about a hand still hidden then. */
const knownAt = (claims: Array<LabClaim>, view: View) =>
  claims.filter(
    (c) => (c.manual || view.claims.includes(c.id)) && view.hidden.some((h) => h.seat === c.seat),
  );

/** A range typed as two fields; null when both are empty. */
function toRange([lo, hi]: [Field, Field], max: number): [number, number] | null {
  return lo === "" && hi === "" ? null : [lo === "" ? 0 : Number(lo), hi === "" ? max : Number(hi)];
}

function SeatBox({ info, view, seat }: { info: Info; view: View; seat: Seat }) {
  const visible = view.visible.find((x) => x.seat === seat);
  const hidden = view.hidden.find((x) => x.seat === seat);
  return (
    <Stack gap={1}>
      <Text fz={11} fw={600} c={seat === info.hero ? undefined : "dimmed"}>
        {seat} · {role(info, seat)}
      </Text>
      {visible &&
        SUITS.map((s) => (
          <Group key={s} gap={4} wrap="nowrap">
            <SuitIcon suit={s} size={13} />
            <Mono fz={13}>{visible.hand[s] || "—"}</Mono>
          </Group>
        ))}
      {hidden && (
        <>
          <Text fz="xs" c="dimmed">
            hidden · {hidden.left} cards left
          </Text>
          <Text fz="xs" component="div">
            played {hidden.played.length > 0 ? <CardList cards={hidden.played} /> : "nothing"}
          </Text>
          {hidden.out.length > 0 && (
            <Text fz="xs" component="div">
              out of{" "}
              {hidden.out.map((u) => (
                <SuitIcon key={u} suit={u} size={12} />
              ))}
            </Text>
          )}
        </>
      )}
    </Stack>
  );
}

/** The table as the user saw it at a decision. */
function Position({ info, view }: { info: Info; view: View }) {
  const played = info.cards[view.n - 1];
  const [n, e, s, w] = SEATS.map((seat) => (
    <SeatBox key={seat} info={info} view={view} seat={seat} />
  ));
  return (
    <Card withBorder padding="sm">
      <Box
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr",
          gap: 8,
          alignItems: "center",
        }}
      >
        <div />
        {n}
        <div />
        {w}
        <Stack gap={2} align="center">
          <Text fz="sm" fw={600}>
            {info.contract.level}
            {info.contract.strain} by {info.declarer}
          </Text>
          <Text fz="xs" c="dimmed" ta="center">
            declarer {view.won.declarer} · defence {view.won.defence}
          </Text>
          <Text fz="xs" component="div" ta="center">
            {view.sofar.length > 0
              ? view.sofar.map((p) => (
                  <Box key={p.seat} component="span" mx={3}>
                    {p.seat} <PlayingCard card={p.card} />
                  </Box>
                ))
              : `${view.seat} leads`}
          </Text>
        </Stack>
        <Box style={{ justifySelf: "end" }}>{e}</Box>
        <div />
        {s}
        <div />
      </Box>
      <Stack gap={2} mt="sm">
        <Text fz="sm" component="div">
          {view.seat} to play: <CardList cards={played.legal} />
        </Text>
        <Text fz="sm" component="div">
          Played: <PlayingCard card={played.card} />
        </Text>
        {view.systemic.length > 0 && (
          <Text fz="xs" c="dimmed" component="div">
            The lead agreements pick, by suit: <CardList cards={view.systemic} />
          </Text>
        )}
        {view.hidden.length === 2 && (
          <Text fz="xs" c="dimmed">
            {view.hidden.map((h) => h.seat).join(" and ")} hold {info.unseenHcp} HCP between them.
          </Text>
        )}
      </Stack>
    </Card>
  );
}

function Ledger({
  view,
  claims,
  onChange,
}: {
  view: View;
  claims: Array<LabClaim>;
  onChange: (id: string, patch: Partial<Pick<LabClaim, "on" | "certainty">>) => void;
}) {
  const known = knownAt(claims, view);
  if (known.length === 0) {
    const hidden = view.hidden.map((h) => h.seat).join(" and ");
    return (
      <Text fz="sm" c="dimmed">
        {claims.some((c) => !c.manual && c.phase === "auction")
          ? `Nothing the auction showed is about ${hidden}, the hands hidden here`
          : "The auction showed nothing checkable"}
        : deals are drawn from the cards seen alone. Add what the bidding showed by hand.
      </Text>
    );
  }
  return (
    <Table.ScrollContainer minWidth={420}>
      <Table verticalSpacing={6} fz="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th />
            <Table.Th>Id</Table.Th>
            <Table.Th>Seat</Table.Th>
            <Table.Th>Certainty</Table.Th>
            <Table.Th>Shows</Table.Th>
            <Table.Th>Why</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {known.map((c) => {
            // Cards seen since may have ruled out some of the holdings a claim names.
            const played = view.hidden.find((h) => h.seat === c.seat)?.played ?? [];
            const gone = DECK.filter((x) => !view.unseen.includes(x) && !played.includes(x));
            return (
              <Table.Tr key={c.id}>
                <Table.Td>
                  <Checkbox
                    checked={c.on}
                    aria-label={`Use ${c.id}`}
                    onChange={(e) => onChange(c.id, { on: e.currentTarget.checked })}
                  />
                </Table.Td>
                <Table.Td>{c.id}</Table.Td>
                <Table.Td>{c.seat}</Table.Td>
                <Table.Td>
                  <NativeSelect
                    size="xs"
                    w={96}
                    aria-label={`Certainty of ${c.id}`}
                    data={CERTAINTIES}
                    value={c.certainty}
                    onChange={(e) =>
                      onChange(c.id, { certainty: toCertainty(e.currentTarget.value) })
                    }
                  />
                </Table.Td>
                <Table.Td>{describe(c.shows, gone)}</Table.Td>
                <Table.Td c="dimmed" fz="xs">
                  {c.note}
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

function RangeFields({
  label,
  value,
  max,
  onChange,
}: {
  label: ReactNode;
  value: [Field, Field];
  max: number;
  onChange: (value: [Field, Field]) => void;
}) {
  return (
    <Group gap={4} wrap="nowrap">
      <Box w={28} fz="sm">
        {label}
      </Box>
      <NumberInput
        size="xs"
        w={64}
        min={0}
        max={max}
        allowDecimal={false}
        placeholder="min"
        aria-label="Minimum"
        value={value[0]}
        onChange={(v) => onChange([v, value[1]])}
      />
      <NumberInput
        size="xs"
        w={64}
        min={0}
        max={max}
        allowDecimal={false}
        placeholder="max"
        aria-label="Maximum"
        value={value[1]}
        onChange={(v) => onChange([value[0], v])}
      />
    </Group>
  );
}

/** A claim typed in by hand: what the bidding showed, or anything to try out. */
function AddClaim({
  seats,
  onAdd,
}: {
  seats: Array<Seat>;
  onAdd: (seat: Seat, shows: Shows, certainty: Claim["certainty"]) => void;
}) {
  const [seat, setSeat] = useState<Seat | null>(null);
  const [points, setPoints] = useState<[Field, Field]>(["", ""]);
  const [lengths, setLengths] = useState(EMPTY_LENGTHS);
  const [balanced, setBalanced] = useState(false);
  const [certainty, setCertainty] = useState<Claim["certainty"]>("agreed");
  // The seat chosen may have become visible at another decision.
  const chosen = seat && seats.includes(seat) ? seat : seats[0];

  const add = () => {
    const shows: Shows = {};
    const hcp = toRange(points, 37);
    if (hcp) {
      shows.hcp = hcp;
    }
    const length: NonNullable<Shows["length"]> = {};
    for (const u of SUITS) {
      const r = toRange(lengths[u], 13);
      if (r) {
        length[u] = r;
      }
    }
    if (Object.keys(length).length > 0) {
      shows.length = length;
    }
    if (balanced) {
      shows.balanced = true;
    }
    if (chosen && Object.keys(shows).length > 0) {
      onAdd(chosen, shows, certainty);
      setPoints(["", ""]);
      setLengths(EMPTY_LENGTHS);
      setBalanced(false);
    }
  };

  return (
    <Stack gap={6}>
      <Group gap="sm" align="flex-end">
        <NativeSelect
          size="xs"
          w={72}
          label="Seat"
          data={seats}
          value={chosen}
          onChange={(e) => setSeat(toSeatOrNull(e.currentTarget.value))}
        />
        <NativeSelect
          size="xs"
          w={96}
          label="Certainty"
          data={CERTAINTIES}
          value={certainty}
          onChange={(e) => setCertainty(toCertainty(e.currentTarget.value))}
        />
        <Checkbox
          label="Balanced"
          checked={balanced}
          onChange={(e) => setBalanced(e.currentTarget.checked)}
        />
      </Group>
      <Group gap="md">
        <RangeFields label="HCP" value={points} max={37} onChange={setPoints} />
        {SUITS.map((u) => (
          <RangeFields
            key={u}
            label={<SuitIcon suit={u} size={14} />}
            value={lengths[u]}
            max={13}
            onChange={(v) => setLengths({ ...lengths, [u]: v })}
          />
        ))}
      </Group>
      <Group gap="sm">
        <Button size="xs" variant="default" onClick={add}>
          Add to the ledger
        </Button>
        <Text fz="xs" c="dimmed">
          Empty fields put no limit.
        </Text>
      </Group>
    </Stack>
  );
}

function SettingsFields({
  settings,
  onChange,
}: {
  settings: Settings;
  onChange: (settings: Settings) => void;
}) {
  const field = (key: keyof Settings) => ({
    size: "xs",
    w: 120,
    min: 0,
    value: settings[key],
    onChange: (v: Field) => {
      if (typeof v === "number") {
        onChange({ ...settings, [key]: v });
      }
    },
  });
  return (
    <Stack gap={6}>
      <Group gap="sm" align="flex-end">
        <NumberInput {...field("deals")} label="Deals" max={2000} step={50} allowDecimal={false} />
        <NumberInput {...field("agreed")} label="Agreed holds" max={1} step={0.05} />
        <NumberInput {...field("inferred")} label="Inferred holds" max={1} step={0.05} />
        <NumberInput {...field("fine")} label="Fine below" max={3} step={0.01} />
        <NumberInput {...field("mistake")} label="Mistake from" max={3} step={0.01} />
      </Group>
      <Text fz="xs" c="dimmed">
        “Holds” is the chance that a claim of that kind is true when deals are drawn. “Fine below”
        and “Mistake from” are expected tricks lost, clear of the sampling error; changing them
        re-judges without computing again. Before dummy is seen a deal takes far longer to solve, so
        a quarter of the deals is drawn.
      </Text>
    </Stack>
  );
}

function OddsResult({
  info,
  view,
  result,
  bands,
  reveal,
}: {
  info: Info;
  view: View;
  result: Result;
  bands: typeof BANDS;
  reveal: boolean;
}) {
  const played = info.cards[view.n - 1];
  const { odds } = result;
  const judged = judge(odds, played.card, view.systemic, bands);
  const high = odds.options[0]?.tricks ?? 0;
  const low = Math.min(...odds.options.map((o) => o.tricks));
  return (
    <Stack gap="sm">
      <Card withBorder padding="sm">
        <Group gap="xs">
          <PlayingCard card={played.card} />
          <VerdictBadge verdict={judged.verdict} />
          <Text fz="sm">
            gives up {judged.loss.toFixed(2)} expected tricks ({judged.sure.toFixed(2)} clear of
            sampling error)
          </Text>
        </Group>
        <Text fz="sm" component="div" mt={4}>
          Indicated: <CardList cards={judged.indicated} />
        </Text>
        {judged.verdict === "questionable" && levelOf(judged.sure, bands) === 0 && (
          <Text fz="xs" c="dimmed" mt={4}>
            It gives up nothing that counts, but it is not the card the lead agreements pick.
          </Text>
        )}
      </Card>
      <Text fz="xs" c="dimmed">
        {odds.deals} deals{" "}
        {result.ms === null ? "from the review" : `in ${(result.ms / 1000).toFixed(1)} s`}
        {odds.loose > 0
          ? `; ${odds.loose} of them drawn from the cards seen alone, because the claims could not be met together`
          : ""}
        . Tricks are those of {info.declaring ? "your side" : "the defence"} on the whole deal, with
        everybody playing double dummy from here on.
      </Text>
      <Table.ScrollContainer minWidth={420}>
        <Table verticalSpacing={4} fz="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Card</Table.Th>
              <Table.Th ta="right">Tricks</Table.Th>
              <Table.Th w="26%" />
              <Table.Th ta="right">{info.declaring ? "Makes" : "Sets"}</Table.Th>
              <Table.Th ta="right">Loss</Table.Th>
              <Table.Th ta="right">Clear</Table.Th>
              <Table.Th>Verdict</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {odds.options.map((o) => {
              const level = LEVELS[levelOf(o.sure, bands)];
              return (
                <Table.Tr
                  key={o.card}
                  bg={o.card === played.card ? "var(--mantine-primary-color-light)" : undefined}
                >
                  <Table.Td>
                    <PlayingCard card={o.card} />
                    {o.card === played.card ? " ←" : ""}
                  </Table.Td>
                  <Table.Td ta="right">
                    <Mono>{o.tricks.toFixed(2)}</Mono>
                  </Table.Td>
                  <Table.Td>
                    <Box
                      h={8}
                      w={`${20 + 80 * (high > low ? (o.tricks - low) / (high - low) : 1)}%`}
                      bg="var(--mantine-primary-color-filled)"
                      style={{ borderRadius: 3, opacity: 0.55 }}
                    />
                  </Table.Td>
                  <Table.Td ta="right">
                    <Mono>{percent(o.goal)}</Mono>
                  </Table.Td>
                  <Table.Td ta="right">
                    <Mono>{o.loss.toFixed(2)}</Mono>
                  </Table.Td>
                  <Table.Td ta="right">
                    <Mono>{o.sure.toFixed(2)}</Mono>
                  </Table.Td>
                  <Table.Td c={VERDICT_COLOR[level]}>{level}</Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      <Section title="Hidden hands as dealt">
        <Table verticalSpacing={4} fz="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Seat</Table.Th>
              <Table.Th>HCP, middle 80%</Table.Th>
              {SUITS.map((u) => (
                <Table.Th key={u}>
                  <SuitIcon suit={u} size={13} /> likeliest
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {odds.seats.map((x) => (
              <Table.Tr key={x.seat}>
                <Table.Td>{x.seat}</Table.Td>
                <Table.Td>
                  {x.hcp[0]}–{x.hcp[1]}
                </Table.Td>
                {x.lengths.map((l) => (
                  <Table.Td key={l.suit}>
                    {l.length}{" "}
                    <Text span fz="xs" c="dimmed">
                      {percent(l.chance)}
                    </Text>
                  </Table.Td>
                ))}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Section>

      {odds.honors.length > 0 && (
        <Section title="Unseen honors">
          <Group gap={6}>
            {odds.honors.map((h) => (
              <Badge key={h.card} variant="default" size="lg" fw={400} tt="none">
                <PlayingCard card={h.card} /> {h.seat} {percent(h.chance)}
              </Badge>
            ))}
          </Group>
        </Section>
      )}

      {reveal && (
        <Text fz="sm" component="div">
          On the actual deal <PlayingCard card={played.card} />{" "}
          {played.cost > 0 ? (
            <>
              gave up {played.cost} {played.cost === 1 ? "trick" : "tricks"} double dummy. Cards
              that gave up nothing:{" "}
              <CardList
                cards={played.options
                  .filter((x) => x.tricks === played.options[0]?.tricks)
                  .map((x) => x.card)}
              />
              .
            </>
          ) : (
            "gave up nothing double dummy."
          )}{" "}
          <Text span fz="xs" c="dimmed">
            That is how it turned out; the verdict does not use it.
          </Text>
        </Text>
      )}
    </Stack>
  );
}

function Decisions({
  info,
  results,
  bands,
  reveal,
  onPick,
}: {
  info: Info;
  results: Array<Result>;
  bands: typeof BANDS;
  reveal: boolean;
  onPick: (index: number) => void;
}) {
  return (
    <Table.ScrollContainer minWidth={420}>
      <Table verticalSpacing={4} fz="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Decision</Table.Th>
            <Table.Th>Card</Table.Th>
            <Table.Th>Verdict</Table.Th>
            <Table.Th ta="right">Loss</Table.Th>
            <Table.Th ta="right">Clear</Table.Th>
            <Table.Th>Indicated</Table.Th>
            {reveal && <Table.Th ta="right">Actual</Table.Th>}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {info.views.map((v, i) => {
            const played = info.cards[v.n - 1];
            const result = results.find((r) => r.n === v.n);
            const judged = result && judge(result.odds, played.card, v.systemic, bands);
            return (
              <Table.Tr key={v.n}>
                <Table.Td>
                  <Anchor
                    component="button"
                    type="button"
                    fz="sm"
                    style={{ whiteSpace: "nowrap" }}
                    onClick={() => onPick(i)}
                  >
                    #{v.n} · trick {played.trick}
                  </Anchor>
                </Table.Td>
                <Table.Td>
                  <PlayingCard card={played.card} />
                </Table.Td>
                {judged ? (
                  <>
                    <Table.Td c={VERDICT_COLOR[judged.verdict]}>{judged.verdict}</Table.Td>
                    <Table.Td ta="right">
                      <Mono>{judged.loss.toFixed(2)}</Mono>
                    </Table.Td>
                    <Table.Td ta="right">
                      <Mono>{judged.sure.toFixed(2)}</Mono>
                    </Table.Td>
                    <Table.Td>
                      <CardList cards={judged.indicated} />
                    </Table.Td>
                  </>
                ) : (
                  <Table.Td colSpan={4} c="dimmed">
                    not computed
                  </Table.Td>
                )}
                {reveal && (
                  <Table.Td ta="right">
                    <Mono>{played.cost > 0 ? `−${played.cost}` : "0"}</Mono>
                  </Table.Td>
                )}
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

function LabBody({
  info,
  initial,
  solve,
}: {
  info: Info;
  initial: Array<Odds> | null;
  solve: Solve;
}) {
  const [at, setAt] = useState(0);
  const [claims, setClaims] = useState<Array<LabClaim>>(() =>
    info.claims.map((c) => ({ ...c, on: true, manual: false })),
  );
  const [settings, setSettings] = useState(DEFAULTS);
  // The review's odds were solved with the defaults and every claim on, as the lab starts.
  const [results, setResults] = useState<Array<Result>>(() =>
    initial?.length === info.views.length
      ? info.views.map((v, i) => ({ n: v.n, odds: initial[i], ms: null }))
      : [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reveal, setReveal] = useState(false);
  const view = info.views[at];
  const result = results.find((r) => r.n === view.n);
  const bands = { fine: settings.fine, mistake: settings.mistake };

  const compute = async (views: Array<View>) => {
    setBusy(true);
    setError(null);
    const confidence = { seen: 1, agreed: settings.agreed, inferred: settings.inferred };
    const one = async (v: View) => {
      const used = knownAt(claims, v).filter((c) => c.on);
      const solved = await solve(
        { ...info, claims: used, views: [{ ...v, claims: used.map((c) => c.id) }] },
        settings.deals,
        confidence,
      );
      setResults((old) => [...old.filter((r) => r.n !== v.n), { n: v.n, ...solved }]);
    };
    try {
      // One decision at a time, so that each result shows as soon as it is there.
      await views.reduce((before, v) => before.then(() => one(v)), Promise.resolve());
    } catch (error_) {
      setError(message(error_));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md" style={{ alignItems: "start" }}>
      <Stack gap="sm">
        <Section title="Position, as you saw it">
          <NativeSelect
            size="xs"
            aria-label="Decision"
            value={String(at)}
            onChange={(e) => setAt(Number(e.currentTarget.value))}
            data={info.views.map((v, i) => {
              const c = info.cards[v.n - 1];
              return {
                value: String(i),
                label: `#${v.n} · trick ${c.trick} · ${v.seat} ${cardLabel(c.card)}${v.sofar.length === 0 ? " (lead)" : ""}`,
              };
            })}
          />
          <Position info={info} view={view} />
        </Section>

        <Section title="Ledger: what was known about the hidden hands">
          <Card withBorder padding="sm">
            <Stack gap="sm">
              <Text fz="xs" c="dimmed">
                Untick a claim to draw deals without it. Cards seen and show-outs always hold.
              </Text>
              <Ledger
                view={view}
                claims={claims}
                onChange={(id, patch) =>
                  setClaims(claims.map((c) => (c.id === id ? { ...c, ...patch } : c)))
                }
              />
              <AddClaim
                seats={view.hidden.map((h) => h.seat)}
                onAdd={(seat, shows, certainty) =>
                  setClaims([
                    ...claims,
                    {
                      id: `U${claims.filter((c) => c.manual).length + 1}`,
                      seat,
                      shows,
                      certainty,
                      phase: "auction",
                      n: 0,
                      note: "added by hand",
                      on: true,
                      manual: true,
                    },
                  ])
                }
              />
            </Stack>
          </Card>
        </Section>

        <Section title="Settings">
          <Card withBorder padding="sm">
            <Stack gap="sm">
              <SettingsFields settings={settings} onChange={setSettings} />
              <Group gap="sm">
                <Button size="xs" loading={busy} onClick={() => void compute([view])}>
                  Compute this decision
                </Button>
                <Button
                  size="xs"
                  variant="default"
                  disabled={busy}
                  onClick={() => void compute(info.views)}
                >
                  Compute all {info.views.length}
                </Button>
              </Group>
              {error && (
                <Text fz="sm" c="red">
                  Solver failed: {error}
                </Text>
              )}
            </Stack>
          </Card>
        </Section>
      </Stack>

      <Stack gap="sm">
        <Section title="Odds">
          {result ? (
            <OddsResult info={info} view={view} result={result} bands={bands} reveal={reveal} />
          ) : (
            <Text fz="sm" c="dimmed">
              Not computed yet. Deals that agree with the ledger are drawn, and every legal card is
              played out double dummy on each of them.
            </Text>
          )}
        </Section>
        <Section title="All decisions">
          <Card withBorder padding="sm">
            <Stack gap="sm">
              <Decisions
                info={info}
                results={results}
                bands={bands}
                reveal={reveal}
                onPick={setAt}
              />
              <Switch
                size="xs"
                label="Show how each card turned out on the actual deal"
                checked={reveal}
                onChange={(e) => setReveal(e.currentTarget.checked)}
              />
            </Stack>
          </Card>
        </Section>
      </Stack>
    </SimpleGrid>
  );
}

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; info: Info | null };

/**
 * Tries the odds out on one board: at each decision of the user, what was known about the
 * hidden hands can be switched off, re-weighted or added to, and the odds computed again.
 * `read` is the review's reading of the auction; `initial` the odds the review was written from,
 * shown until a decision is computed again. The solver runs in a Web Worker after hydration;
 * the server renders "loading".
 */
export function SolverLab({
  board,
  hero,
  read,
  initial,
}: {
  board: ReviewBoard;
  hero: Seat;
  read: Array<ReadCard>;
  initial: Array<Odds> | null;
}) {
  const lab = useRef<Lab | null>(null);
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    const started = startLab();
    lab.current = started;
    let live = true;
    void started.open(board, hero, read).then(
      (info) => {
        if (live) {
          setState({ status: "ready", info });
        }
      },
      (error: unknown) => {
        if (live) {
          setState({ status: "error", message: message(error) });
        }
      },
    );
    return () => {
      live = false;
      started.close();
      lab.current = null;
    };
  }, [board, hero, read]);

  if (state.status === "loading") {
    return (
      <Group gap="xs">
        <Loader size="xs" />
        <Text fz="sm" c="dimmed">
          Solving the play double dummy…
        </Text>
      </Group>
    );
  }
  if (state.status === "error") {
    return (
      <Text fz="sm" c="red">
        Solver failed: {state.message}
      </Text>
    );
  }
  if (!state.info || state.info.views.length === 0) {
    return (
      <Text fz="sm" c="dimmed">
        {state.info
          ? "No recorded play, or no card of yours to choose in it."
          : "This board has no contract or no auction."}
      </Text>
    );
  }
  return (
    <LabBody
      info={state.info}
      initial={initial}
      solve={(info, deals, confidence) =>
        lab.current
          ? lab.current.odds(info, deals, confidence)
          : Promise.reject(new Error("The solver has stopped"))
      }
    />
  );
}
