// The board as a whole: what the review concluded, where the board turned, and, folded below, how
// the result compares with the field and with double dummy.
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Group,
  Loader,
  NavLink,
  Progress,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { useState } from "react";
import type { DdsResponse } from "../../lib/dds.worker";
import type { FieldRow } from "../../lib/bridge";
import { fieldContracts, fieldTricks, mergeField, SEATS, STRAINS } from "../../lib/bridge";
import { modelLabel, usdText } from "../../lib/claude-models";
import type { ScoringKind } from "../../lib/format";
import { rankText, rawText } from "../../lib/format";
import type { Replay } from "../../lib/replay";
import type { Grade } from "../../lib/review/grade";
import {
  DOUBTFUL_GRADES,
  GRADES,
  gradeOfCall,
  gradeOfCard,
  gradesOf,
} from "../../lib/review/grade";
import type { Step } from "../../lib/review/pipeline";
import type { DecisionKey, Review } from "../../lib/review/prompt";
import { costOfCard, percent, SEVERITY_LABEL } from "../../lib/review/words";
import type { Unit } from "../../lib/score";
import { CallText, CardText, ContractText, PlayedText, SuitIcon } from "../cards";
import { GradeBadge, GradeMark } from "../grade";
import { Flow, levelsOf } from "./Flow";
import { Folds } from "./Folds";
import { More } from "./More";
import { Lessons, SummaryText } from "./Texts";
import type { ReviewRun } from "./useReviewRun";

export const stepText = (step: Step) =>
  step.at === "reading"
    ? "ビッドを読んでいます"
    : step.at === "solving"
      ? `確率を計算しています（${step.done + 1} / ${step.of}）`
      : "レビューを書いています";

function Turning({ review, onGo }: { review: Review; onGo: (key: DecisionKey) => void }) {
  const items = [
    ...review.bidding.map((b) => ({
      key: `call:${b.call}` as const,
      grade: gradeOfCall(b),
      chosen: <CallText text={b.text} />,
      better: b.indicated[0] && <CallText text={b.indicated[0]} />,
      where: `ビッド ${b.call}手目`,
      cost: b.stake && b.stake.level !== "none" ? `損失 ${SEVERITY_LABEL[b.stake.level]}` : "",
    })),
    ...review.play.map((p) => ({
      key: `card:${p.card}` as const,
      grade: gradeOfCard(p),
      chosen: <CardText card={p.played} />,
      better: p.indicated[0] && <CardText card={p.indicated[0]} />,
      where: `${p.trick}トリック目`,
      cost: costOfCard(p),
    })),
  ];
  const worstFirst = DOUBTFUL_GRADES.flatMap((g) => items.filter((x) => x.grade === g));
  return (
    <Stack gap={2}>
      {worstFirst.map((x) => (
        <NavLink
          key={x.key}
          component="button"
          type="button"
          onClick={() => onGo(x.key)}
          leftSection={<GradeMark grade={x.grade} size={26} />}
          label={
            <Text span fw={600}>
              {x.chosen}
              <Text span c="dimmed" mx={6}>
                →
              </Text>
              {x.better}
            </Text>
          }
          description={x.where}
          rightSection={<Text fz="sm">{x.cost}</Text>}
          styles={{ root: { borderRadius: 8 } }}
        />
      ))}
    </Stack>
  );
}

/** The user's own result on the board, to find it in the field. */
export interface Mine {
  contract: string | null;
  declarer: string | null;
  tricks: number | null;
  rawScore: number | null;
  rank: number | null;
  participantCount: number | null;
}

// Shares of the field that make a contract the common one, or a rare one.
const COMMON = 0.5;
const RARE = 0.2;
const LISTED = 5;

const doubted = (grades: Array<Grade>) => grades.some((g) => DOUBTFUL_GRADES.includes(g));

/** Where the review and the field disagree, in a sentence each. */
function disagreements(a: {
  replay: Replay;
  rows: Array<FieldRow>;
  mine: Mine;
  share: number;
  review: Review;
}): Array<string> {
  const { replay: r, mine, review } = a;
  const notes: Array<string> = [];
  const bids = doubted(review.bidding.map(gradeOfCall));
  if (bids && a.share >= COMMON) {
    notes.push(
      `レビューはビッドに疑問を付けましたが、${percent(a.share)}の人が同じコントラクトでした。途中のコールは違うかもしれません。`,
    );
  } else if (!bids && review.bidding.length > 0 && a.share < RARE) {
    notes.push(
      `レビューはビッドを妥当としましたが、同じコントラクトは${percent(a.share)}だけでした。相手のコールが卓によって違うこともあります。`,
    );
  }
  if (r.declarer && mine.contract && mine.tricks !== null) {
    const same = fieldTricks(a.rows, mine.contract, r.declarer, mine.tricks);
    const better = r.declaring ? same.more : same.fewer;
    const cards = doubted(review.play.map(gradeOfCard));
    if (same.players > 1 && !cards && review.play.length > 0 && better / same.players >= COMMON) {
      notes.push(
        `レビューはプレイを妥当としましたが、同じコントラクトの${percent(better / same.players)}があなたより良い結果でした。`,
      );
    } else if (same.players > 1 && cards && better === 0) {
      notes.push(
        "レビューはプレイに疑問を付けましたが、同じコントラクトであなたより良い結果の人はいませんでした。",
      );
    }
  }
  return notes;
}

function Field({
  replay,
  rows,
  mine,
  scoring,
  review,
}: {
  replay: Replay;
  rows: Array<FieldRow>;
  mine: Mine;
  scoring: ScoringKind;
  review: Review | null;
}) {
  const contracts = fieldContracts(rows);
  const isMine = (c: { contract: string; declarer: string | null }) =>
    c.contract === mine.contract && c.declarer === mine.declarer;
  const own = contracts.find(isMine);
  const top = contracts.slice(0, LISTED);
  const listed = own && !top.includes(own) ? [...top, own] : top;
  const notes = review ? disagreements({ replay, rows, mine, share: own?.share ?? 0, review }) : [];
  return (
    <Stack gap="sm">
      {listed.map((c) => (
        <Group key={`${c.contract}|${c.declarer}`} gap="sm" wrap="nowrap" fz="sm">
          <Box w={58} fw={isMine(c) ? 650 : undefined}>
            <PlayedText contract={c.contract} declarer={c.declarer} />
          </Box>
          <Progress
            flex={1}
            size="sm"
            value={c.share * 100}
            color={isMine(c) ? "var(--mantine-color-text)" : "gray"}
            aria-label={`${percent(c.share)}の人`}
          />
          <Text fz="sm" w={82} ta="right" fw={isMine(c) ? 650 : undefined}>
            {isMine(c) && "あなた "}
            {percent(c.share)}
          </Text>
        </Group>
      ))}
      {notes.map((n) => (
        <Text key={n} fz="sm" c="dimmed">
          {n}
        </Text>
      ))}
      <More label="結果をすべて見る">
        <Table fz="sm" verticalSpacing={5} horizontalSpacing={6}>
          <Table.Tbody>
            {mergeField(rows).map((f) => {
              const me =
                isMine(f) &&
                f.tricks === mine.tricks &&
                (mine.rawScore === null || f.score === mine.rawScore);
              return (
                <Table.Tr
                  key={`${f.contract}|${f.declarer}|${f.tricks}|${f.score}`}
                  fw={me ? 650 : undefined}
                >
                  <Table.Td pl={0}>
                    <PlayedText contract={f.contract} declarer={f.declarer} tricks={f.tricks} />
                  </Table.Td>
                  <Table.Td ta="right">{rawText(f.score)}</Table.Td>
                  <Table.Td ta="right">
                    {scoring === "MP"
                      ? `${f.result.toFixed(2)}%`
                      : `${rawText(f.result)}${scoring === "IMP" ? " IMP" : ""}`}
                  </Table.Td>
                  <Table.Td ta="right" c="dimmed" pr={0}>
                    {f.count}人
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </More>
    </Stack>
  );
}

export type DdState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | ({ status: "ready" } & DdsResponse);

/** The solver's "4S-EW", "3N-NS+1", "5C*-NS-2". */
function Par({ text }: { text: string }) {
  const m = /^([1-7])(N|[SHDC])([*x]*)-(\w+)([+-]\d+)?$/.exec(text);
  return m ? (
    <>
      <ContractText contract={`${m[1]}${m[2]}${m[3] ? "X" : ""}`} /> {m[4]} {m[5] ?? ""}
    </>
  ) : (
    text
  );
}

function DoubleDummy({ dd }: { dd: DdState }) {
  if (dd.status === "loading") {
    return <Loader size="sm" aria-label="計算しています" />;
  }
  if (dd.status === "error") {
    return <Alert color="red">計算できませんでした: {dd.message}</Alert>;
  }
  return (
    <Stack gap="xs">
      <Table fz="sm" verticalSpacing={5}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th aria-label="席" />
            {STRAINS.map((s) => (
              <Table.Th key={s} ta="center">
                {s === "NT" ? "NT" : <SuitIcon suit={s} />}
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {SEATS.map((seat) => (
            <Table.Tr key={seat}>
              <Table.Td fw={600}>{seat}</Table.Td>
              {STRAINS.map((s) => (
                <Table.Td key={s} ta="center">
                  {dd.table[s]?.[seat] ?? ""}
                </Table.Td>
              ))}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text fz="xs" c="dimmed">
        その席がディクレアラーで取れるトリック数です。パーは
        {dd.par.contracts.map((c) => (
          <span key={c} style={{ whiteSpace: "nowrap" }}>
            <Par text={c} />、
          </span>
        ))}
        {rawText(dd.par.score)}。
      </Text>
    </Stack>
  );
}

/** The button that has the board reviewed, and how far the review is. */
function RunReview({
  run,
  again,
  reviewable,
  allowed,
}: {
  run: ReviewRun;
  /** There is a review already. */
  again: boolean;
  reviewable: boolean;
  allowed: boolean;
}) {
  const [reread, setReread] = useState(false);
  if (run.step) {
    return (
      <Group gap="sm" wrap="nowrap" aria-live="polite">
        <Loader size="sm" />
        <div>
          <Text fz="sm" fw={600}>
            {stepText(run.step)}
          </Text>
          <Text fz="xs" c="dimmed">
            1分ほどかかります。この画面を開いたままにしてください。
          </Text>
        </div>
      </Group>
    );
  }
  if (!reviewable || !allowed) {
    return again ? null : (
      <Text fz="sm" c="dimmed">
        {reviewable
          ? "レビューは、今のところ管理者だけが使えます。"
          : "ビッドかコントラクトの記録がないため、レビューできません。"}
      </Text>
    );
  }
  return (
    <Stack gap="sm" align="flex-start">
      <Group>
        <Button
          size={again ? "xs" : "sm"}
          variant={again ? "default" : "filled"}
          onClick={() => void run.start(reread)}
        >
          {again ? "もう一度レビュー" : "このボードをレビュー"}
        </Button>
        {again && (
          <Checkbox
            size="xs"
            label="ビッドも読み直す"
            checked={reread}
            onChange={(e) => setReread(e.currentTarget.checked)}
          />
        )}
      </Group>
      {run.error && <Alert color="red">{run.error}</Alert>}
    </Stack>
  );
}

export function Overview({
  replay,
  saved,
  run,
  reviewable,
  allowed,
  field,
  mine,
  scoring,
  unit,
  dd,
  hideGrades,
  onGo,
}: {
  replay: Replay;
  saved: { review: Review; model: string; costUsd: number; updatedAt: string } | null;
  run: ReviewRun;
  reviewable: boolean;
  allowed: boolean;
  field: Array<FieldRow>;
  mine: Mine;
  scoring: ScoringKind;
  /** What the board is judged in. */
  unit: Unit;
  dd: DdState;
  /** The user wants to answer first: do not give the decisions away. */
  hideGrades: boolean;
  onGo: (key: DecisionKey) => void;
}) {
  const review = saved?.review ?? null;
  const [open, setOpen] = useState<Array<string>>(review ? [] : ["field"]);
  const first = replay.moments.find((m) => m.own);
  if (review && hideGrades) {
    return (
      <Stack align="flex-start">
        <Title order={2} fz="xl">
          もう一度、最初から考えます
        </Title>
        <Text fz="sm" c="dimmed">
          あなたの番でカードを選ぶと、評価とレビューが出ます。
        </Text>
        {first && <Button onClick={() => onGo(first.key)}>はじめる</Button>}
      </Stack>
    );
  }
  const grades = review ? gradesOf(review) : [];
  // The rules the review cites: a word such as D2 in its summary may be one of them.
  const cites = new Set(
    review
      ? [...review.bidding, ...review.play].flatMap((x) => [
          ...x.knowledge,
          ...("rule" in x && x.rule ? [x.rule.id] : []),
        ])
      : [],
  );
  const levels = review && levelsOf(review.play, replay.declaring, unit);
  return (
    <Stack gap="md">
      {review ? (
        <>
          <Group gap={6}>
            {[...GRADES].reverse().flatMap((g) => {
              const n = grades.filter((x) => x === g).length;
              return n > 0 ? [<GradeBadge key={g} grade={g} count={n} size="md" />] : [];
            })}
          </Group>
          <Turning review={review} onGo={onGo} />
          <SummaryText of={review.summary} rules={cites} />
          {review.lessons.length > 0 && (
            <div>
              <Title order={3} fz="sm" mb={6}>
                次に活かすこと
              </Title>
              <Lessons of={review.lessons} rules={cites} />
            </div>
          )}
        </>
      ) : (
        <>
          <Title order={2} fz="xl">
            まだレビューしていません
          </Title>
          <RunReview run={run} again={false} reviewable={reviewable} allowed={allowed} />
        </>
      )}
      <Folds
        open={open}
        onChange={setOpen}
        items={[
          levels && {
            value: "flow",
            title: `プレイの流れ（${levels.what}）`,
            body: <Flow levels={levels} onGo={onGo} />,
          },
          field.length > 0 && {
            value: "field",
            title: `ほかの人の結果${mine.rank === null ? "" : `（${rankText(mine.rank, mine.participantCount)}）`}`,
            body: (
              <Field replay={replay} rows={field} mine={mine} scoring={scoring} review={review} />
            ),
          },
          { value: "dd", title: "ダブルダミー", body: <DoubleDummy dd={dd} /> },
          saved && {
            value: "again",
            title: "レビューし直す",
            body: (
              <Stack gap="xs">
                <Text fz="xs" c="dimmed">
                  {modelLabel(saved.model)}・{usdText(saved.costUsd)}・
                  {saved.updatedAt.slice(0, 16)} UTC
                </Text>
                <RunReview run={run} again reviewable={reviewable} allowed={allowed} />
              </Stack>
            ),
          },
        ]}
      />
    </Stack>
  );
}
