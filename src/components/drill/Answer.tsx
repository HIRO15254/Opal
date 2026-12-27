// What is said of an answer: its grade, what it gives up, why, and how the others do.
import { Box, Button, Group, Loader, Stack, Table, Text } from "@mantine/core";
import { Link } from "@void/react";
import { routeUrl } from "void/routes";
import type { BidQuestion, LeadQuestion, Question } from "../../lib/drill/question";
import type { Spec } from "../../lib/drill/spec";
import { lessonFor } from "../../lib/lessons/lessons";
import { DOUBTFUL_GRADES } from "../../lib/review/grade";
import { lossFigure, lossText, percent, UNIT_NOTE } from "../../lib/review/words";
import type { Counted, Scored, Unit } from "../../lib/score";
import { Arrow, CallText, CardList, CardText, ContractText } from "../cards";
import { gradeColor, GradeBadge, GradeMark } from "../grade";
import { Prose } from "../Prose";
import { Options } from "../replay/Options";
import { LosesWhere } from "../replay/Why";

const Loss = ({ loss, sure, unit }: { loss: number; sure: number; unit: Unit }) =>
  loss > 0 ? (
    <Text fw={600}>
      {lossText(loss, unit)}
      {sure === 0 && (
        <Text span fz="sm" fw={400} c="dimmed">
          （誤差の範囲）
        </Text>
      )}
    </Text>
  ) : null;

const CALL_NOTE: Record<Counted | Scored, string> = {
  imp: "損失は、いちばん良いコールと比べた平均IMPです。",
  pct: "損失は、いちばん良いコールより得点率が平均でどれだけ下がるかです。ほかの卓は、比べたコールで着くコントラクトに均等に分かれるとみなします。",
  mp: "損失は、いちばん良いコールより悪い結果になるディールの割合から、良い結果になる割合を引いたものです。",
};

function BidAnswer({ question: q, choice }: { question: BidQuestion; choice: string }) {
  // Undefined while a call nobody thought of is still being compared.
  const mine = q.options.find((o) => o.call === choice);
  const best = q.options.find((o) => o.call === q.want);
  const unit = q.counted ?? q.unit;
  const doubtful = !mine || DOUBTFUL_GRADES.includes(mine.grade);
  const { conflict, follows } = mine ?? { conflict: "", follows: best?.follows ?? "" };
  const most = Math.max(...q.options.map((o) => o.loss), 0);
  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="nowrap">
        <Text component="h2" fz="xl" fw={700}>
          <CallText text={choice} />
          {doubtful && choice !== q.want && (
            <>
              <Arrow />
              <CallText text={q.want} />
            </>
          )}
        </Text>
        {mine && <GradeBadge grade={mine.grade} />}
      </Group>
      {mine ? (
        <Loss loss={mine.loss} sure={mine.sure} unit={unit} />
      ) : (
        <Text component="div" fz="sm" c="dimmed" role="status">
          <Loader size={12} mr={7} aria-hidden />
          候補になかったコールです。損失を計算しています
        </Text>
      )}
      <Text lh={1.8}>
        <Prose text={[q.known, conflict, follows].join("")} />
      </Text>
      <Table fz="sm" horizontalSpacing={6} verticalSpacing={7}>
        <Table.Thead style={{ whiteSpace: "nowrap" }}>
          <Table.Tr>
            <Table.Th pl={0}>コール</Table.Th>
            <Table.Th w="30%">損失</Table.Th>
            <Table.Th>多い行き先</Table.Th>
            <Table.Th ta="right" pr={0}>
              メイク
            </Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {q.options.map((o) => (
            <Table.Tr key={o.call} fw={o.call === choice ? 650 : undefined}>
              <Table.Td pl={0}>
                <Group gap={6} wrap="nowrap">
                  <GradeMark grade={o.grade} size={16} />
                  <CallText text={o.call} />
                </Group>
              </Table.Td>
              <Table.Td style={{ whiteSpace: "nowrap" }}>
                {lossFigure(o.loss, unit)}
                <Box
                  h={4}
                  miw={2}
                  w={`${most > 0 ? (Math.max(0, o.loss) / most) * 100 : 0}%`}
                  bg={gradeColor(o.grade)}
                  bdrs="xl"
                />
              </Table.Td>
              <Table.Td style={{ whiteSpace: "nowrap" }}>
                <ContractText contract={o.end.contract} />{" "}
                {o.end.contract !== "Pass" && o.end.declarer}{" "}
                <Text span fz="xs" c="dimmed">
                  {percent(o.end.share)}
                </Text>
              </Table.Td>
              <Table.Td ta="right" pr={0}>
                {o.end.contract === "Pass" ? "—" : percent(o.end.make)}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text fz="xs" c="dimmed">
        あなたに見えていた情報に合う{q.deals}
        ディールで、それぞれのコールのあとを規則どおりに最後までビッドして比べました。
        {CALL_NOTE[unit]}
      </Text>
    </Stack>
  );
}

function LeadAnswer({ question: q, choice }: { question: LeadQuestion; choice: string }) {
  const mine = q.options.find((o) => o.card === choice);
  const odds = q.odds.options.find((o) => o.card === choice);
  if (!mine || !odds) {
    return null;
  }
  const doubtful = DOUBTFUL_GRADES.includes(mine.grade);
  const unit = q.odds.unit ?? q.unit;
  const why = q.odds.whys?.[choice];
  // Cards that do equally well share a row, marked by its first: one that keeps the agreements.
  const marks = new Map(q.options.map((o) => [o.card, o.grade]));
  const badly = (card: string) => DOUBTFUL_GRADES.includes(marks.get(card) ?? "best");
  const options = [...q.odds.options].sort(
    (a, b) => a.loss - b.loss || Number(badly(a.card)) - Number(badly(b.card)),
  );
  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="nowrap">
        <Text component="h2" fz="xl" fw={700}>
          <CardText card={choice} />
          {doubtful && (
            <>
              <Arrow />
              <CardList cards={q.indicated} />
            </>
          )}
        </Text>
        <GradeBadge grade={mine.grade} />
      </Group>
      <Loss loss={odds.loss} sure={odds.sure} unit={unit} />
      {mine.rule && !mine.rule.kept && (
        <Text lh={1.8}>
          <Prose text={`このスートから出すカードの約束と違います [${mine.rule.id}]。`} />
        </Text>
      )}
      {why && <LosesWhere why={why} unit={unit} played={choice} />}
      <Options odds={{ ...q.odds, options }} marks={marks} chosen={choice} />
      <Text fz="xs" c="dimmed">
        オークションに合う{q.deals}ディールで、全員が最善を尽くした場合を比べました。
        {UNIT_NOTE[unit]}
      </Text>
    </Stack>
  );
}

/** All of it, with the ways on to the other hands and the lesson. */
export function Answered({
  question: q,
  choice,
  spec,
  open,
  onOpen,
}: {
  question: Question;
  choice: string;
  /** The drill it was asked in. */
  spec: Spec;
  /** Whether the other hands are shown. */
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  const lesson = lessonFor(spec);
  return (
    <>
      {q.kind === "bid" ? (
        <BidAnswer question={q} choice={choice} />
      ) : (
        <LeadAnswer question={q} choice={choice} />
      )}
      <Group gap="xs" mt="sm" ml={-8}>
        <Button
          variant="subtle"
          size="compact-sm"
          aria-expanded={open}
          onClick={() => onOpen(!open)}
        >
          {open ? "ほかの手を隠す" : "全員の手を見る"}
        </Button>
        {lesson && (
          <Button
            component={Link}
            href={routeUrl("/lessons/[id]", { params: { id: lesson.id } })}
            variant="subtle"
            size="compact-sm"
          >
            教材を読む
          </Button>
        )}
      </Group>
    </>
  );
}
