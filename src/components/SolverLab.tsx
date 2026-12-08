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
import { fetch } from "void/client";
import type { Seat, Suit } from "../lib/bridge";
import { isSuit, SEATS, SUIT_SYMBOL, SUITS, toSeatOrNull } from "../lib/bridge";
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
import type { Lab, LabResult, LabSettings, SavedLab } from "../lib/review/lab";
import { startLab } from "../lib/review/lab";
import { ORDER } from "../lib/review/leads";
import type { Odds } from "../lib/review/odds";
import { BANDS, judge, levelOf } from "../lib/review/odds";
import { CardList, Mono, PlayingCard, SuitIcon } from "./bridge";
import { Section } from "./ui";
import { VERDICT_COLOR, VERDICT_LABEL, VerdictBadge } from "./verdict";

/** A claim of the ledger as the lab holds it: switched on or off, from the board or by hand. */
interface LabClaim extends Claim {
  on: boolean;
  manual: boolean;
}

/** Everything the lab holds for the board; saved as a SavedLab after each change. */
interface LabState {
  claims: Array<LabClaim>;
  settings: LabSettings;
  results: Array<LabResult>;
}

type Solve = (
  info: Info,
  deals: number,
  confidence: Record<Certainty, number>,
) => Promise<{ odds: Odds; ms: number }>;

/** Saves the lab's state; false when the board has been read or reviewed again since. */
type Persist = (lab: SavedLab) => Promise<boolean>;

/** A NumberInput value: empty while nothing is typed. */
type Field = number | string;

const DEFAULTS: LabSettings = {
  deals: 200,
  agreed: CONFIDENCE.agreed,
  inferred: CONFIDENCE.inferred,
  fine: BANDS.fine,
  mistake: BANDS.mistake,
};
const DECK = SUITS.flatMap((u) => ORDER.split("").map((r) => u + r));
const LEVELS = ["fine", "questionable", "mistake"] as const;
const CERTAINTY_LABEL: Record<Claim["certainty"], string> = { agreed: "約束", inferred: "推測" };
const CERTAINTIES = [
  { value: "agreed", label: CERTAINTY_LABEL.agreed },
  { value: "inferred", label: CERTAINTY_LABEL.inferred },
];
const MANUAL_NOTE = "手で追加";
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
  return `${isSuit(suit) ? SUIT_SYMBOL[suit] : ""}${card.slice(1)}`;
}

function role(info: Info, seat: Seat) {
  if (seat === info.hero) {
    return "あなた";
  }
  if (seat === info.dummy) {
    return "ダミー";
  }
  if (seat === info.declarer) {
    return "ディクレアラー";
  }
  return info.declaring ? "ディフェンダー" : "パートナー";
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

/**
 * The lab as it was left: the board's claims switched and weighed as saved, the claims added by
 * hand, and the odds last solved. Without a saved state, every claim is on and the odds are the
 * review's, solved with the defaults.
 */
function startState(info: Info, initial: Array<Odds> | null, saved: SavedLab | null): LabState {
  const switched = new Map(saved?.switched.map((s) => [s.id, s]));
  const claims = [
    ...info.claims.map((c) => {
      const s = switched.get(c.id);
      return { ...c, on: s?.on ?? true, certainty: s?.certainty ?? c.certainty, manual: false };
    }),
    ...(saved?.added ?? []).map((a) => ({
      ...a,
      phase: "auction" as const,
      n: 0,
      note: MANUAL_NOTE,
      manual: true,
    })),
  ];
  if (saved) {
    const decisions = new Set(info.views.map((v) => v.n));
    return {
      claims,
      settings: saved.settings,
      results: saved.results.filter((r) => decisions.has(r.n)),
    };
  }
  return {
    claims,
    settings: DEFAULTS,
    results:
      initial?.length === info.views.length
        ? info.views.map((v, i) => ({ n: v.n, odds: initial[i], ms: null }))
        : [],
  };
}

function toSaved(s: LabState): SavedLab {
  return {
    switched: s.claims
      .filter((c) => !c.manual)
      .map((c) => ({ id: c.id, on: c.on, certainty: c.certainty })),
    added: s.claims
      .filter((c) => c.manual)
      .map((c) => ({ id: c.id, seat: c.seat, shows: c.shows, certainty: c.certainty, on: c.on })),
    settings: s.settings,
    results: s.results,
  };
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
            見えない · 残り{hidden.left}枚
          </Text>
          <Text fz="xs" component="div">
            出したカード {hidden.played.length > 0 ? <CardList cards={hidden.played} /> : "なし"}
          </Text>
          {hidden.out.length > 0 && (
            <Text fz="xs" component="div">
              ショウアウト{" "}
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
            {info.contract.strain}（ディクレアラー {info.declarer}）
          </Text>
          <Text fz="xs" c="dimmed" ta="center">
            ディクレアラー {view.won.declarer} · ディフェンス {view.won.defence}
          </Text>
          <Text fz="xs" component="div" ta="center">
            {view.sofar.length > 0
              ? view.sofar.map((p) => (
                  <Box key={p.seat} component="span" mx={3}>
                    {p.seat} <PlayingCard card={p.card} />
                  </Box>
                ))
              : `${view.seat} のリード`}
          </Text>
        </Stack>
        <Box style={{ justifySelf: "end" }}>{e}</Box>
        <div />
        {s}
        <div />
      </Box>
      <Stack gap={2} mt="sm">
        <Text fz="sm" component="div">
          {view.seat} の番。出せるカード: <CardList cards={played.legal} />
        </Text>
        <Text fz="sm" component="div">
          実際に出したカード: <PlayingCard card={played.card} />
        </Text>
        {view.systemic.length > 0 && (
          <Text fz="xs" c="dimmed" component="div">
            リードの約束で各スーツから出すカード: <CardList cards={view.systemic} />
          </Text>
        )}
        {view.hidden.length === 2 && (
          <Text fz="xs" c="dimmed">
            {view.hidden.map((h) => h.seat).join("と")}のHCPは合計{info.unseenHcp}です。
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
    const hidden = view.hidden.map((h) => h.seat).join("と");
    return (
      <Text fz="sm" c="dimmed">
        {claims.some((c) => !c.manual && c.phase === "auction")
          ? `オークションで分かったことに、ここで見えない${hidden}についての情報はありません。`
          : "オークションからは確かめられる情報がありません。"}
        {"見えているカードだけでディールを作ります。ビッドで分かったことは下で手で追加できます。"}
      </Text>
    );
  }
  return (
    <Table.ScrollContainer minWidth={420}>
      <Table verticalSpacing={6} fz="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th />
            <Table.Th>ID</Table.Th>
            <Table.Th>席</Table.Th>
            <Table.Th>確度</Table.Th>
            <Table.Th>内容</Table.Th>
            <Table.Th>根拠</Table.Th>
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
                    aria-label={`${c.id} を使う`}
                    onChange={(e) => onChange(c.id, { on: e.currentTarget.checked })}
                  />
                </Table.Td>
                <Table.Td>{c.id}</Table.Td>
                <Table.Td>{c.seat}</Table.Td>
                <Table.Td>
                  <NativeSelect
                    size="xs"
                    w={96}
                    aria-label={`${c.id} の確度`}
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
        placeholder="最小"
        aria-label="最小"
        value={value[0]}
        onChange={(v) => onChange([v, value[1]])}
      />
      <NumberInput
        size="xs"
        w={64}
        min={0}
        max={max}
        allowDecimal={false}
        placeholder="最大"
        aria-label="最大"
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
          label="席"
          data={seats}
          value={chosen}
          onChange={(e) => setSeat(toSeatOrNull(e.currentTarget.value))}
        />
        <NativeSelect
          size="xs"
          w={96}
          label="確度"
          data={CERTAINTIES}
          value={certainty}
          onChange={(e) => setCertainty(toCertainty(e.currentTarget.value))}
        />
        <Checkbox
          label="バランス型"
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
          情報に追加
        </Button>
        <Text fz="xs" c="dimmed">
          空欄は制限なしです。
        </Text>
      </Group>
    </Stack>
  );
}

function SettingsFields({
  settings,
  onChange,
}: {
  settings: LabSettings;
  onChange: (settings: LabSettings) => void;
}) {
  const field = (key: keyof LabSettings) => ({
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
        <NumberInput
          {...field("deals")}
          label="ディール数"
          max={2000}
          step={50}
          allowDecimal={false}
        />
        <NumberInput {...field("agreed")} label="約束の信頼度" max={1} step={0.05} />
        <NumberInput {...field("inferred")} label="推測の信頼度" max={1} step={0.05} />
        <NumberInput {...field("fine")} label="妥当の上限" max={3} step={0.01} />
        <NumberInput {...field("mistake")} label="ミスの下限" max={3} step={0.01} />
      </Group>
      <Text fz="xs" c="dimmed">
        {
          "「信頼度」は、ディールを作るときにその種類の情報が正しいとみなす確率です。「妥当の上限」と「ミスの下限」は、サンプリング誤差を除いた期待トリックの損失で判定を分けるしきい値で、変えても計算し直さずに判定だけが変わります。ダミーが見える前は1ディールの計算にずっと時間がかかるため、ディール数の4分の1で計算します。"
        }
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
  result: LabResult;
  bands: typeof BANDS;
  reveal: boolean;
}) {
  const played = info.cards[view.n - 1];
  const { odds } = result;
  const judged = judge(odds, played.card, view.systemic, bands);
  const high = odds.options[0]?.tricks ?? 0;
  const low = Math.min(...odds.options.map((o) => o.tricks));
  const best = played.options.filter((x) => x.tricks === played.options[0]?.tricks);
  return (
    <Stack gap="sm">
      <Card withBorder padding="sm">
        <Group gap="xs">
          <PlayingCard card={played.card} />
          <VerdictBadge verdict={judged.verdict} />
          <Text fz="sm">
            期待トリックの損失 {judged.loss.toFixed(2)}（サンプリング誤差を除いて{" "}
            {judged.sure.toFixed(2)}）
          </Text>
        </Group>
        <Text fz="sm" component="div" mt={4}>
          推奨: <CardList cards={judged.indicated} />
        </Text>
        {judged.verdict === "questionable" && levelOf(judged.sure, bands) === 0 && (
          <Text fz="xs" c="dimmed" mt={4}>
            損はほぼありませんが、リードの約束で出すカードではありません。
          </Text>
        )}
      </Card>
      <Text fz="xs" c="dimmed">
        {`${odds.deals}ディール${result.ms === null ? "（レビュー時の計算）" : `、${(result.ms / 1000).toFixed(1)}秒`}${odds.loose > 0 ? `。うち${odds.loose}ディールは、情報を同時に満たせなかったため見えているカードだけから作りました` : ""}。トリック数は${info.declaring ? "自分たち" : "ディフェンス"}がこのボード全体で取る数で、ここから先は全員がダブルダミーで最善にプレイするとしています。`}
      </Text>
      <Table.ScrollContainer minWidth={420}>
        <Table verticalSpacing={4} fz="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>カード</Table.Th>
              <Table.Th ta="right">トリック</Table.Th>
              <Table.Th w="26%" />
              <Table.Th ta="right">{info.declaring ? "メイク率" : "ダウン率"}</Table.Th>
              <Table.Th ta="right">損失</Table.Th>
              <Table.Th ta="right">誤差を除く</Table.Th>
              <Table.Th>判定</Table.Th>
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
                  <Table.Td c={VERDICT_COLOR[level]}>{VERDICT_LABEL[level]}</Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      <Section title="見えないハンド（配られた時点）">
        <Table verticalSpacing={4} fz="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>席</Table.Th>
              <Table.Th>HCP（中央の80%）</Table.Th>
              {SUITS.map((u) => (
                <Table.Th key={u}>
                  <SuitIcon suit={u} size={13} /> 最も多い枚数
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
        <Section title="見えないオナー">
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
          実際のディールでは <PlayingCard card={played.card} /> は
          {played.cost > 0 ? (
            <>
              ダブルダミーで{played.cost}トリックの損でした。損のないカード:{" "}
              <CardList cards={best.map((x) => x.card)} />
            </>
          ) : (
            "ダブルダミーでも損はありませんでした。"
          )}{" "}
          <Text span fz="xs" c="dimmed">
            （実際の結果で、判定には使っていません）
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
  results: Array<LabResult>;
  bands: typeof BANDS;
  reveal: boolean;
  onPick: (index: number) => void;
}) {
  return (
    <Table.ScrollContainer minWidth={420}>
      <Table verticalSpacing={4} fz="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>判断</Table.Th>
            <Table.Th>カード</Table.Th>
            <Table.Th>判定</Table.Th>
            <Table.Th ta="right">損失</Table.Th>
            <Table.Th ta="right">誤差を除く</Table.Th>
            <Table.Th>推奨</Table.Th>
            {reveal && <Table.Th ta="right">実際</Table.Th>}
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
                    #{v.n} · {played.trick}トリック目
                  </Anchor>
                </Table.Td>
                <Table.Td>
                  <PlayingCard card={played.card} />
                </Table.Td>
                {judged ? (
                  <>
                    <Table.Td c={VERDICT_COLOR[judged.verdict]}>
                      {VERDICT_LABEL[judged.verdict]}
                    </Table.Td>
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
                    未計算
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
  saved,
  solve,
  persist,
}: {
  info: Info;
  initial: Array<Odds> | null;
  saved: SavedLab | null;
  solve: Solve;
  persist: Persist;
}) {
  const [at, setAt] = useState(0);
  const [lab, setLab] = useState(() => startState(info, initial, saved));
  // The state as of the last change, for handlers that outlive a render (a run of computations).
  const latest = useRef(lab);
  // A save is on its way; `dirty`: the state changed meanwhile, so it is saved again once back.
  const inFlight = useRef(false);
  const dirty = useRef(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reveal, setReveal] = useState(false);
  const view = info.views[at];
  const result = lab.results.find((r) => r.n === view.n);
  const bands = { fine: lab.settings.fine, mistake: lab.settings.mistake };

  const flush = async () => {
    inFlight.current = true;
    try {
      do {
        dirty.current = false;
        const ok = await persist(toSaved(latest.current));
        setSaveError(
          ok
            ? null
            : "このボードはその後オークションが読み直されたかレビューし直されたため、保存しませんでした。ページを再読み込みしてください。",
        );
      } while (dirty.current);
    } catch (error_) {
      setSaveError(`保存できませんでした: ${message(error_)}`);
    } finally {
      inFlight.current = false;
    }
  };

  const update = (change: (s: LabState) => LabState) => {
    latest.current = change(latest.current);
    setLab(latest.current);
    if (inFlight.current) {
      dirty.current = true;
    } else {
      void flush();
    }
  };

  const compute = async (views: Array<View>) => {
    setBusy(true);
    setError(null);
    // The claims and settings as they are when the button is pressed.
    const { claims, settings } = latest.current;
    const confidence = { seen: 1, agreed: settings.agreed, inferred: settings.inferred };
    const one = async (v: View) => {
      const used = knownAt(claims, v).filter((c) => c.on);
      const solved = await solve(
        { ...info, claims: used, views: [{ ...v, claims: used.map((c) => c.id) }] },
        settings.deals,
        confidence,
      );
      update((s) => ({
        ...s,
        results: [...s.results.filter((r) => r.n !== v.n), { n: v.n, ...solved }],
      }));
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
        <Section title="そのときに見えていた局面">
          <NativeSelect
            size="xs"
            aria-label="判断"
            value={String(at)}
            onChange={(e) => setAt(Number(e.currentTarget.value))}
            data={info.views.map((v, i) => {
              const c = info.cards[v.n - 1];
              return {
                value: String(i),
                label: `#${v.n} · ${c.trick}トリック目 · ${v.seat} ${cardLabel(c.card)}${v.sofar.length === 0 ? "（リード）" : ""}`,
              };
            })}
          />
          <Position info={info} view={view} />
        </Section>

        <Section title="情報: 見えないハンドについて分かっていたこと">
          <Card withBorder padding="sm">
            <Stack gap="sm">
              <Text fz="xs" c="dimmed">
                チェックを外した情報は使わずにディールを作ります。見えたカードとショウアウトは常に使います。
              </Text>
              <Ledger
                view={view}
                claims={lab.claims}
                onChange={(id, patch) =>
                  update((s) => ({
                    ...s,
                    claims: s.claims.map((c) => (c.id === id ? { ...c, ...patch } : c)),
                  }))
                }
              />
              <AddClaim
                seats={view.hidden.map((h) => h.seat)}
                onAdd={(seat, shows, certainty) =>
                  update((s) => ({
                    ...s,
                    claims: [
                      ...s.claims,
                      {
                        id: `U${s.claims.filter((c) => c.manual).length + 1}`,
                        seat,
                        shows,
                        certainty,
                        phase: "auction",
                        n: 0,
                        note: MANUAL_NOTE,
                        on: true,
                        manual: true,
                      },
                    ],
                  }))
                }
              />
            </Stack>
          </Card>
        </Section>

        <Section title="設定">
          <Card withBorder padding="sm">
            <Stack gap="sm">
              <SettingsFields
                settings={lab.settings}
                onChange={(settings) => update((s) => ({ ...s, settings }))}
              />
              <Group gap="sm">
                <Button size="xs" loading={busy} onClick={() => void compute([view])}>
                  この判断を計算
                </Button>
                <Button
                  size="xs"
                  variant="default"
                  disabled={busy}
                  onClick={() => void compute(info.views)}
                >
                  全{info.views.length}件を計算
                </Button>
              </Group>
              {error && (
                <Text fz="sm" c="red">
                  ソルバーのエラー: {error}
                </Text>
              )}
              {saveError && (
                <Text fz="sm" c="red">
                  {saveError}
                </Text>
              )}
            </Stack>
          </Card>
        </Section>
      </Stack>

      <Stack gap="sm">
        <Section title="確率">
          {result ? (
            <OddsResult info={info} view={view} result={result} bands={bands} reveal={reveal} />
          ) : (
            <Text fz="sm" c="dimmed">
              まだ計算していません。情報に合うディールを作り、それぞれで出せるカードをすべてダブルダミーで最後までプレイします。
            </Text>
          )}
        </Section>
        <Section title="すべての判断">
          <Card withBorder padding="sm">
            <Stack gap="sm">
              <Decisions
                info={info}
                results={lab.results}
                bands={bands}
                reveal={reveal}
                onPick={setAt}
              />
              <Switch
                size="xs"
                label="実際のディールでの結果も表示"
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
 * `read` is the review's reading of the auction; `initial` the odds the review was written from;
 * `saved` what the lab held when it was last used, kept on the row the reading made (`since` is
 * that row's updatedAt). Every change is saved. The solver runs in a Web Worker after hydration;
 * the server renders "loading".
 */
export function SolverLab({
  id,
  board,
  hero,
  read,
  initial,
  saved,
  since,
}: {
  id: number;
  board: ReviewBoard;
  hero: Seat;
  read: Array<ReadCard>;
  initial: Array<Odds> | null;
  saved: SavedLab | null;
  since: string;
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
          プレイをダブルダミーで解析しています…
        </Text>
      </Group>
    );
  }
  if (state.status === "error") {
    return (
      <Text fz="sm" c="red">
        ソルバーのエラー: {state.message}
      </Text>
    );
  }
  if (!state.info || state.info.views.length === 0) {
    return (
      <Text fz="sm" c="dimmed">
        {state.info
          ? "プレイの記録がないか、あなたが選ぶカードがありません。"
          : "このボードにはコントラクトかオークションがありません。"}
      </Text>
    );
  }
  return (
    <LabBody
      info={state.info}
      initial={initial}
      saved={saved}
      solve={(info, deals, confidence) =>
        lab.current
          ? lab.current.odds(info, deals, confidence)
          : Promise.reject(new Error("ソルバーが停止しています"))
      }
      persist={async (next) => {
        const { saved: done } = await fetch("/api/boards/[id]/lab", {
          method: "PUT",
          params: { id: String(id) },
          body: { since, lab: next },
        });
        return done;
      }}
    />
  );
}
