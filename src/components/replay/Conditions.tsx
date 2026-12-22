// What was known about the hidden hands at a moment, and, for the user's cards, the odds again
// under conditions of their own.
import {
  Alert,
  Button,
  Checkbox,
  Divider,
  Group,
  Loader,
  NativeSelect,
  NumberInput,
  Stack,
  Table,
  Text,
} from "@mantine/core";
import { useState } from "react";
import type { ReactNode } from "react";
import type { Seat, Suit } from "../../lib/bridge";
import { SEATS, SUITS, toSeatOrNull } from "../../lib/bridge";
import type { CardMoment, Moment, Replay } from "../../lib/replay";
import { goneAt, knownAt, seen } from "../../lib/replay";
import type { Grade } from "../../lib/review/grade";
import { gradeOfCard } from "../../lib/review/grade";
import type { Claim, Shows } from "../../lib/review/info";
import { describe } from "../../lib/review/info";
import type { LabSettings } from "../../lib/review/lab";
import { BANDS } from "../../lib/review/odds";
import type { DecisionKey } from "../../lib/review/prompt";
import { GRADE_LABEL, lossText, percent, UNIT_NOTE } from "../../lib/review/words";
import { CardList, CardText, SuitIcon } from "../cards";
import { GradeBadge } from "../grade";
import { Prose } from "../Prose";
import { Folds } from "./Folds";
import { More } from "./More";
import { gradesOfOptions, Options } from "./Options";
import type { LabApi, LabClaim } from "./useLab";
import { LosesWhere } from "./Why";

const CERTAINTY: Record<Claim["certainty"], string> = { agreed: "約束", inferred: "推測" };
const CERTAINTIES = [
  { value: "agreed", label: CERTAINTY.agreed },
  { value: "inferred", label: CERTAINTY.inferred },
];
const toCertainty = (v: string): Claim["certainty"] => (v === "inferred" ? "inferred" : "agreed");

/** A number field: empty while nothing is typed. */
type Field = number | string;
type Range = [Field, Field];
const EMPTY: Range = ["", ""];
const EMPTY_LENGTHS: Record<Suit, Range> = { S: EMPTY, H: EMPTY, D: EMPTY, C: EMPTY };

/** Null when both ends are empty. */
const toRange = ([lo, hi]: Range, max: number): [number, number] | null =>
  lo === "" && hi === "" ? null : [lo === "" ? 0 : Number(lo), hi === "" ? max : Number(hi)];

function RangeFields({
  label,
  name,
  value,
  max,
  onChange,
}: {
  label: ReactNode;
  name: string;
  value: Range;
  max: number;
  onChange: (value: Range) => void;
}) {
  const field = (end: 0 | 1) => (
    <NumberInput
      size="xs"
      w={58}
      min={0}
      max={max}
      allowDecimal={false}
      hideControls
      placeholder={end === 0 ? "最小" : "最大"}
      aria-label={`${name}の${end === 0 ? "最小" : "最大"}`}
      value={value[end]}
      onChange={(v) => onChange(end === 0 ? [v, value[1]] : [value[0], v])}
    />
  );
  return (
    <Group gap={4} wrap="nowrap" fz="sm">
      <Text span fz="sm" w={30}>
        {label}
      </Text>
      {field(0)}〜{field(1)}
    </Group>
  );
}

function AddClaim({
  seats,
  onAdd,
}: {
  seats: Array<Seat>;
  onAdd: (seat: Seat, shows: Shows, certainty: Claim["certainty"]) => void;
}) {
  const [seat, setSeat] = useState<Seat | null>(null);
  const [points, setPoints] = useState(EMPTY);
  const [lengths, setLengths] = useState(EMPTY_LENGTHS);
  const [balanced, setBalanced] = useState(false);
  const [certainty, setCertainty] = useState<Claim["certainty"]>("agreed");
  // The seat chosen may be in view at another card.
  const chosen = seat && seats.includes(seat) ? seat : seats[0];

  const add = () => {
    const hcp = toRange(points, 37);
    const length: NonNullable<Shows["length"]> = {};
    for (const u of SUITS) {
      const r = toRange(lengths[u], 13);
      if (r) {
        length[u] = r;
      }
    }
    const shows: Shows = {
      ...(hcp && { hcp }),
      ...(Object.keys(length).length > 0 && { length }),
      ...(balanced && { balanced: true }),
    };
    if (chosen && Object.keys(shows).length > 0) {
      onAdd(chosen, shows, certainty);
      setPoints(EMPTY);
      setLengths(EMPTY_LENGTHS);
      setBalanced(false);
    }
  };

  return (
    <Stack gap="xs">
      <Group gap="xs" align="flex-end">
        <NativeSelect
          size="xs"
          label="席"
          data={seats}
          value={chosen}
          onChange={(e) => setSeat(toSeatOrNull(e.currentTarget.value))}
        />
        <NativeSelect
          size="xs"
          label="確度"
          data={CERTAINTIES}
          value={certainty}
          onChange={(e) => setCertainty(toCertainty(e.currentTarget.value))}
        />
        <Checkbox
          size="xs"
          label="バランス型"
          checked={balanced}
          onChange={(e) => setBalanced(e.currentTarget.checked)}
        />
      </Group>
      <Group gap="xs" align="flex-end">
        <RangeFields label="HCP" name="HCP" value={points} max={37} onChange={setPoints} />
        {SUITS.map((u) => (
          <RangeFields
            key={u}
            label={<SuitIcon suit={u} />}
            name={`${u}の枚数`}
            value={lengths[u]}
            max={13}
            onChange={(v) => setLengths({ ...lengths, [u]: v })}
          />
        ))}
      </Group>
      <Group>
        <Button size="xs" variant="default" onClick={add}>
          この情報を足す
        </Button>
      </Group>
    </Stack>
  );
}

function Settings({
  settings,
  onChange,
}: {
  settings: LabSettings;
  onChange: (settings: LabSettings) => void;
}) {
  const field = (
    key: Exclude<keyof LabSettings, "unit">,
    label: string,
    max: number,
    step: number,
  ) => (
    <NumberInput
      size="xs"
      w={112}
      min={0}
      max={max}
      step={step}
      allowDecimal={step < 1}
      label={label}
      value={settings[key]}
      onChange={(v) => {
        if (typeof v === "number") {
          onChange({ ...settings, [key]: v });
        }
      }}
    />
  );
  const mp = settings.unit === "mp";
  return (
    <Stack gap="xs">
      <Group gap="xs" align="flex-end">
        {field("deals", "ディール数", 2000, 50)}
        {field("agreed", "約束の信頼度", 1, 0.05)}
        {field("inferred", "推測の信頼度", 1, 0.05)}
        {field("fine", "疑問になる損失", 24, 0.05)}
        {field("mistake", "ミスになる損失", 24, 0.05)}
      </Group>
      <Text fz="xs" c="dimmed">
        {`信頼度は、ディールを作るときにその情報を正しいとみなす確率です。損失は${mp ? "負けるディールの割合 − 勝つディールの割合（0.25 は 25%）" : "平均IMP"}で、${BANDS[settings.unit ?? "imp"].large}以上のミスは大ミスになります。判定が誤差で決まらない間は、ディール数を最大4倍まで増やします。`}
      </Text>
    </Stack>
  );
}

/** The odds of a card under the user's own conditions. */
function OwnOdds({
  lab,
  moment: m,
  replay: r,
  gradeOf,
}: {
  lab: LabApi;
  moment: CardMoment;
  replay: Replay;
  gradeOf: (key: DecisionKey) => Grade | null;
}) {
  const result = lab.resultOf(m.n);
  const judged = lab.judgedOf(m.n);
  if (!result || !judged) {
    return null;
  }
  const { odds } = result;
  const own = gradeOfCard(judged);
  const bands = lab.bandsOf(odds);
  const others = lab.decisions.flatMap((n) => {
    const j = lab.judgedOf(n);
    const before = gradeOf(`card:${n}`);
    const card = r.moments.find((x) => x.key === `card:${n}`);
    return j && card?.kind === "card" ? [{ n, card: card.card, before, now: gradeOfCard(j) }] : [];
  });
  return (
    <>
      <Divider />
      <Group gap="xs">
        <Text fz="sm" fw={600}>
          この条件では
        </Text>
        <GradeBadge grade={own} />
        <Text fz="sm">
          推奨 <CardList cards={judged.indicated} />
        </Text>
      </Group>
      <Options
        odds={odds}
        bands={bands}
        marks={gradesOfOptions(odds, bands).set(m.card, own)}
        chosen={m.card}
        declaring={r.declaring}
      />
      {judged.why && <LosesWhere why={judged.why} unit={judged.unit} played={m.card} />}
      {odds.honors.length > 0 && (
        <Group gap="md" fz="sm">
          {odds.honors.map((h) => (
            <span key={h.card}>
              <CardText card={h.card} /> {h.seat} {percent(h.chance)}
            </span>
          ))}
        </Group>
      )}
      <Text fz="xs" c="dimmed">
        {`${odds.deals}ディール${result.ms === null ? "（レビュー時の計算）" : `・${(result.ms / 1000).toFixed(1)}秒`}。${lossText(judged.loss, judged.unit)}、うち誤差を除くと${lossText(judged.sure, judged.unit)}。${odds.loose > 0 ? `${odds.loose}ディールは情報を同時に満たせず、見えているカードだけから作りました。` : ""}${UNIT_NOTE[judged.unit]}`}
      </Text>
      {others.length > 1 && (
        <More label={`ほかの判断への影響（${others.length}件）`}>
          <Table fz="sm" verticalSpacing={5} horizontalSpacing={6}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th pl={0}>判断</Table.Th>
                <Table.Th>レビュー</Table.Th>
                <Table.Th>この条件</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {others.map((o) => (
                <Table.Tr key={o.n} fw={o.n === m.n ? 650 : undefined}>
                  <Table.Td pl={0}>
                    <CardText card={o.card} />
                  </Table.Td>
                  <Table.Td>{o.before ? GRADE_LABEL[o.before] : "—"}</Table.Td>
                  <Table.Td>{GRADE_LABEL[o.now]}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </More>
      )}
    </>
  );
}

export function Conditions({
  replay: r,
  moment: m,
  claims,
  cited,
  lab,
  gradeOf,
}: {
  replay: Replay;
  moment: Moment;
  claims: Array<Claim>;
  /** The claims the review's reasoning rests on. */
  cited: Array<string>;
  lab: LabApi | null;
  gradeOf: (key: DecisionKey) => Grade | null;
}) {
  const [editing, setEditing] = useState(false);
  const [extra, setExtra] = useState<Array<string>>([]);
  const can = lab !== null && m.kind === "card" && m.own;
  const open = can && editing;
  const hidden = SEATS.filter((s) => !seen(r, m).includes(s));
  const ready = open && lab.status.at === "ready";
  const list: Array<LabClaim> = ready
    ? knownAt(lab.claims, r, m)
    : knownAt(claims, r, m).map((c) => ({ ...c, on: true, manual: false }));

  return (
    <Stack gap="sm">
      {list.length === 0 && (
        <Text fz="sm" c="dimmed">
          見えない手について、確かめられる情報はまだありません。
        </Text>
      )}
      {list.map((c) => {
        const text = describe(c.shows, goneAt(r, m, c.seat));
        return ready ? (
          <Group key={c.id} gap="xs" wrap="nowrap" justify="space-between" align="flex-start">
            <Checkbox
              size="xs"
              label={
                <>
                  {c.seat}: <Prose text={text} plain />
                </>
              }
              checked={c.on}
              onChange={(e) => lab.setClaim(c.id, { on: e.currentTarget.checked })}
            />
            <NativeSelect
              size="xs"
              w={84}
              aria-label={`${c.id} の確度`}
              data={CERTAINTIES}
              value={c.certainty}
              onChange={(e) =>
                lab.setClaim(c.id, { certainty: toCertainty(e.currentTarget.value) })
              }
            />
          </Group>
        ) : (
          <Group key={c.id} gap="xs" wrap="nowrap" align="flex-start">
            <Text fz="sm" fw={650}>
              {c.seat}
            </Text>
            <div>
              <Text fz="sm">
                <Prose text={text} />
              </Text>
              <Text fz="xs" c="dimmed">
                {c.id}・{CERTAINTY[c.certainty]}・<Prose text={c.note} />
                {cited.includes(c.id) && "（この判断の根拠）"}
              </Text>
            </div>
          </Group>
        );
      })}

      {open && lab.status.at === "loading" && <Loader size="sm" aria-label="準備しています" />}
      {open && (lab.status.at === "error" || lab.status.at === "empty") && (
        <Alert color="red">{lab.status.message}</Alert>
      )}
      {ready && (
        <>
          <Folds
            open={extra}
            onChange={setExtra}
            items={[
              {
                value: "add",
                title: "情報を足す",
                body: <AddClaim seats={hidden} onAdd={lab.addClaim} />,
              },
              {
                value: "settings",
                title: "計算の設定",
                body: <Settings settings={lab.settings} onChange={lab.setSettings} />,
              },
            ]}
          />
          <Group gap="xs">
            <Button size="xs" loading={lab.busy} onClick={() => void lab.compute([m.n])}>
              この判断を計算
            </Button>
            <Button
              size="xs"
              variant="default"
              disabled={lab.busy}
              onClick={() => void lab.compute(lab.decisions)}
            >
              全{lab.decisions.length}件を計算
            </Button>
          </Group>
          {lab.error && <Alert color="red">{lab.error}</Alert>}
          <OwnOdds lab={lab} moment={m} replay={r} gradeOf={gradeOf} />
        </>
      )}
      {can && (
        <Group>
          <Button
            size="xs"
            variant={editing ? "subtle" : "default"}
            onClick={() => {
              setEditing(!editing);
              lab.start();
            }}
          >
            {editing ? "レビューの内容に戻す" : "条件を変えて計算する"}
          </Button>
        </Group>
      )}
    </Stack>
  );
}
