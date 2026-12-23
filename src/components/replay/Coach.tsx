// What there is to say about one moment. The grade, the better choice and the reason come first;
// everything they rest on is folded below.
import { Accordion, Button, Group, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { IconArrowRight } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { isLegalCall } from "../../lib/bridge";
import { rawText } from "../../lib/format";
import type { CallMoment, CardMoment, Replay } from "../../lib/replay";
import { knownAt } from "../../lib/replay";
import type { Grade } from "../../lib/review/grade";
import { DOUBTFUL_GRADES } from "../../lib/review/grade";
import type { Claim } from "../../lib/review/info";
import type { KnowledgeEntry } from "../../lib/review/knowledge";
import { FRAMEWORK, ruleById, SAYC } from "../../lib/review/knowledge";
import type { Odds } from "../../lib/review/odds";
import type { DecisionKey, Review, Thread } from "../../lib/review/prompt";
import type { Sim } from "../../lib/review/sim";
import {
  costOfCard,
  GRADE_LABEL,
  lossFigure,
  percent,
  SEVERITY_LABEL,
  UNIT_NOTE,
} from "../../lib/review/words";
import { amountText } from "../../lib/score";
import { CallText, CardList, CardText, PlayedText } from "../cards";
import { GradeBadge } from "../grade";
import { Prose } from "../Prose";
import { Ask } from "./Ask";
import { roleOf } from "./CardTable";
import { Conditions } from "./Conditions";
import { Folds } from "./Folds";
import { Options } from "./Options";
import { ReasoningText } from "./Texts";
import type { LabApi } from "./useLab";
import { LosesWhere } from "./Why";

type Call = Review["bidding"][number];
type Play = Review["play"][number];

function SimRow({
  call,
  line,
  diff,
  mine = false,
}: {
  call: string;
  line: Sim["played"];
  /** Against the user's call. */
  diff: ReactNode;
  mine?: boolean;
}) {
  return (
    <Table.Tr fw={mine ? 650 : undefined}>
      <Table.Td pl={0}>
        <CallText text={call} />
      </Table.Td>
      <Table.Td>
        <PlayedText
          contract={line.contract}
          declarer={line.contract === "Pass" ? null : line.declarer}
        />
        {line.share !== undefined && line.share < 0.995 && (
          <Text span fz="xs" c="dimmed" ml={6}>
            {percent(line.share)}
          </Text>
        )}
      </Table.Td>
      <Table.Td ta="right">{line.contract === "Pass" ? "—" : percent(line.make)}</Table.Td>
      <Table.Td ta="right">{rawText(Math.round(line.score))}</Table.Td>
      <Table.Td ta="right" pr={0}>
        {diff}
      </Table.Td>
    </Table.Tr>
  );
}

function SimTable({ sim, options, bid }: { sim: Sim; options: Sim["options"]; bid: string }) {
  return (
    <Stack gap="xs">
      <Table fz="sm" horizontalSpacing={6} verticalSpacing={6}>
        <Table.Thead style={{ whiteSpace: "nowrap" }}>
          <Table.Tr>
            <Table.Th pl={0}>コール</Table.Th>
            <Table.Th>最終</Table.Th>
            <Table.Th ta="right">メイク</Table.Th>
            <Table.Th ta="right">平均点</Table.Th>
            <Table.Th ta="right" pr={0}>
              差
            </Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          <SimRow call={bid} line={sim.played} diff="あなた" mine />
          {options.map((o) => (
            <SimRow
              key={o.bid + o.contract + o.declarer}
              call={o.bid}
              line={o}
              diff={
                <>
                  {o.gain > 0 ? "+" : o.gain < 0 ? "−" : "±"}
                  {amountText(Math.abs(o.gain), sim.unit)}
                  {o.sure === 0 && (
                    <Text fz="xs" c="dimmed">
                      誤差の範囲
                    </Text>
                  )}
                </>
              }
            />
          ))}
        </Table.Tbody>
      </Table>
      <Text fz="xs" c="dimmed">
        {`この時点の情報に合う${sim.deals}ディールで、${sim.played.share === undefined ? "最終コントラクトを" : "それぞれのコールのあとを最後までビッドさせ、着いたコントラクトを"}ダブルダミーで比べました。差がプラスなら別のコールのほうが良かったことを示します。${sim.loose > 0 ? `${sim.loose}ディールは自分の手だけから作りました。` : ""}`}
      </Text>
    </Stack>
  );
}

function Rules({ entries, rule }: { entries: Array<KnowledgeEntry>; rule: Play["rule"] }) {
  return (
    <Accordion multiple styles={{ control: { paddingInline: 0 }, label: { paddingBlock: 8 } }}>
      {entries.map((e) => (
        <Accordion.Item key={e.id} value={e.id}>
          <Accordion.Control>
            <Text fz="sm">
              <Text span fw={650}>
                {e.id}
              </Text>{" "}
              <Prose text={e.title} plain />
              {rule?.id === e.id && !rule.kept && (
                <Text span c="dimmed">
                  （守っていない）
                </Text>
              )}
            </Text>
          </Accordion.Control>
          <Accordion.Panel>
            <Text fz="sm" c="dimmed" lh={1.75}>
              <Prose text={e.body} />
            </Text>
          </Accordion.Panel>
        </Accordion.Item>
      ))}
    </Accordion>
  );
}

/** The chance of the contract, or at matchpoints the tricks, from the best card to the one played. */
function beside(p: Play, declaring: boolean): string {
  if ((p.unit ?? "tricks") === "mp" && p.tricks) {
    return `期待トリック ${p.tricks.best.toFixed(2)} → ${p.tricks.played.toFixed(2)}`;
  }
  return p.chance && percent(p.chance.best) !== percent(p.chance.played)
    ? `${declaring ? "メイク率" : "ダウン率"} ${percent(p.chance.best)} → ${percent(p.chance.played)}`
    : "";
}

const turn = (r: Replay, m: CallMoment | CardMoment) =>
  m.kind === "call"
    ? `ビッド ${m.n}手目`
    : `${m.trick}トリック目・${m.seat}（${roleOf(r, m.seat)}）${m.before.trick.length === 0 ? "のリード" : ""}`;

export function Coach({
  replay: r,
  moment: m,
  call,
  play,
  grade,
  gradeOf,
  odds,
  marks,
  claims,
  lab,
  pending,
  onReveal,
  onPick,
  picked,
  reviewed,
  asking,
  dd,
  folds,
}: {
  replay: Replay;
  moment: CallMoment | CardMoment;
  /** The review of the moment, when it is one of the user's decisions. */
  call: Call | null;
  play: Play | null;
  grade: Grade | null;
  gradeOf: (key: DecisionKey) => Grade | null;
  odds: Odds | null;
  marks: Map<string, Grade> | null;
  claims: Array<Claim>;
  lab: LabApi | null;
  /** The user is to answer first. */
  pending: boolean;
  onReveal: () => void;
  onPick: (card: string) => void;
  /** The card the user picked when asked. */
  picked: string | null;
  reviewed: boolean;
  /** Null when no questions can be asked about this review. */
  asking: { boardId: number; threads: Array<Thread> } | null;
  /** Tricks the card gave away on the real deal, for the side that played it; null if unknown. */
  dd: number | null;
  /** Which details are open. */
  folds: { open: Array<string>; onChange: (open: Array<string>) => void };
}) {
  const item = pending ? null : (call ?? play);
  const doubtful = grade !== null && DOUBTFUL_GRADES.includes(grade);
  const unit = play?.unit ?? "tricks";
  const better = call
    ? doubtful && call.indicated.map((c) => <CallText key={c} text={c} />)
    : play &&
      !play.indicated.includes(play.played) &&
      play.indicated.map((c) => <CardText key={c} card={c} />);
  const cost =
    call?.stake && call.stake.level !== "none"
      ? `損失 ${SEVERITY_LABEL[call.stake.level]}・${call.stake.text}`
      : play && play.sure > 0
        ? [costOfCard(play), beside(play, r.declaring)].filter(Boolean).join("・")
        : play && doubtful && "損失はありませんが、カードの約束に反しています。";
  const shows = claims.filter(
    (c) => c.n === m.n && c.phase === (m.kind === "call" ? "auction" : "play"),
  );

  // Reviews from before the calls were checked compare some that could not be made.
  const before = r.moments.flatMap((x) => (x.kind === "call" && x.n < m.n ? [x] : []));
  const others = call?.sim?.options.filter((o) => isLegalCall(before, m.seat, o.bid)) ?? [];
  const rule = play?.rule ?? null;
  const cited = item?.knowledge ?? [];
  const entries = (item && rule && !cited.includes(rule.id) ? [rule.id, ...cited] : cited).flatMap(
    (id) => FRAMEWORK.find((e) => e.id === id) ?? ruleById(SAYC, id) ?? [],
  );
  // Words such as D2 that are rules here, not cards.
  const cites = new Set(entries.map((e) => e.id));
  const thread = asking?.threads.find((t) => t.decision === m.key)?.turns.length ?? 0;

  return (
    <Stack gap="sm">
      <div>
        <Text fz="xs" c="dimmed">
          {turn(r, m)}
        </Text>
        {!pending && (
          <Group justify="space-between" wrap="nowrap">
            <Group gap="sm" fz={24} fw={650} lh={1.35}>
              {m.kind === "call" ? <CallText text={m.text} /> : <CardText card={m.card} />}
              {better && (
                <>
                  <IconArrowRight
                    size={18}
                    aria-label="推奨は"
                    color="var(--mantine-color-dimmed)"
                  />
                  {better}
                </>
              )}
            </Group>
            {item && grade && <GradeBadge grade={grade} />}
          </Group>
        )}
        {!pending && cost && (
          <Text fz="sm" fw={600} mt={2}>
            <Prose text={cost} rules={cites} />
          </Text>
        )}
      </div>

      {pending ? (
        <>
          <Title order={2} fz="xl">
            {m.kind === "card" ? "どのカードを出しますか？" : "何をコールしますか？"}
          </Title>
          <Text fz="sm" c="dimmed">
            {m.kind === "card"
              ? "カードを選ぶと、評価と理由が出ます。"
              : "決めてから答えを開いてください。"}
          </Text>
          {/* The cards of the hand lie too close together for a finger. */}
          {m.kind === "card" && (
            <SimpleGrid cols={5} spacing={6} verticalSpacing={6} hiddenFrom="md">
              {m.legal.map((card) => (
                <Button key={card} variant="default" px={0} fz="lg" onClick={() => onPick(card)}>
                  <CardText card={card} />
                </Button>
              ))}
            </SimpleGrid>
          )}
          <Button variant="default" onClick={onReveal}>
            答えを見る
          </Button>
        </>
      ) : item && grade ? (
        <>
          {picked && play && picked !== play.played && marks?.has(picked) && (
            <Text fz="sm">
              今回選んだ <CardText card={picked} /> は{GRADE_LABEL[marks.get(picked) ?? "close"]}。
            </Text>
          )}
          <ReasoningText of={item.reasoning} rules={cites} />
        </>
      ) : (
        <>
          {shows.map((c) => (
            <Text key={c.id} fz="sm">
              <Prose text={c.note} />
            </Text>
          ))}
          {call?.unread && (
            <Text fz="sm" c="dimmed">
              評価の根拠になる規則も計算もないコールなので、評価していません。
            </Text>
          )}
          {m.own && !reviewed && (
            <Text fz="sm" c="dimmed">
              計算が終わると、この判断の評価が出ます。
            </Text>
          )}
        </>
      )}

      <Folds
        {...folds}
        items={[
          !pending &&
            call?.sim !== undefined &&
            !call.unread &&
            others.length > 0 && {
              value: "options",
              title: "別のコールなら",
              body: <SimTable sim={call.sim} options={others} bid={call.text} />,
            },
          !pending &&
            play !== null &&
            m.kind === "card" &&
            odds !== null &&
            marks !== null && {
              value: "options",
              title: "ほかのカードなら",
              body: (
                <Stack gap="xs">
                  <Options odds={odds} marks={marks} chosen={m.card} declaring={r.declaring} />
                  <Text fz="xs" c="dimmed">
                    {`この時点の情報に合う${odds.deals}ディールの平均です。${play.unsettled ? "あなたのカードは平均では損ですが、誤差の範囲です。" : play.sure > 0 ? `評価は、誤差を除いた ${lossFigure(play.sure, unit)} で決めています。` : ""}${UNIT_NOTE[unit]}`}
                  </Text>
                </Stack>
              ),
            },
          !pending &&
            play?.why && {
              value: "why",
              title: "どの配置で負けるか",
              body: <LosesWhere why={play.why} unit={unit} played={play.played} />,
            },
          entries.length > 0 && {
            value: "rules",
            title: `よりどころの規則 ${entries.map((e) => e.id).join(", ")}`,
            body: <Rules entries={entries} rule={rule} />,
          },
          {
            value: "known",
            title: `この時点で分かっていたこと（${knownAt(claims, r, m).length}）`,
            body: (
              <Conditions
                replay={r}
                moment={m}
                claims={claims}
                cited={item?.because ?? []}
                lab={pending ? null : lab}
                gradeOf={gradeOf}
              />
            ),
          },
          !pending &&
            asking !== null &&
            item !== null && {
              value: "ask",
              title: thread > 0 ? `質問（${thread}）` : "質問する",
              body: (
                <Ask
                  key={m.key}
                  boardId={asking.boardId}
                  decision={m.key}
                  threads={asking.threads}
                />
              ),
            },
          !pending &&
            dd !== null && {
              value: "real",
              title: "実際の配置では",
              body: (
                <Text fz="sm" lh={1.75}>
                  {dd > 0
                    ? `ダブルダミーで${dd}トリックの損でした。`
                    : "ダブルダミーでも損はありませんでした。"}
                  {dd > 0 && play && play.dd.kept.length > 0 && (
                    <>
                      損のないカードは <CardList cards={play.dd.kept} />。
                    </>
                  )}
                  評価には使っていません。
                </Text>
              ),
            },
        ]}
      />
    </Stack>
  );
}
