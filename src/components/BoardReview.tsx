import {
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  Group,
  List,
  Loader,
  Stack,
  Text,
} from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";
import { useRouter } from "@void/react";
import type { ReactNode } from "react";
import { useState } from "react";
import { fetch } from "void/client";
import type { Seat } from "../lib/bridge";
import { modelLabel, usdText } from "../lib/claude-models";
import type { Claim, ReviewBoard } from "../lib/review/info";
import { CONFIDENCE, describe } from "../lib/review/info";
import { FRAMEWORK } from "../lib/review/knowledge";
import { startLab } from "../lib/review/lab";
import type { Odds } from "../lib/review/odds";
import type { Review } from "../lib/review/prompt";
import { CallText, CardList, PlayingCard } from "./bridge";
import { Section } from "./ui";
import { VerdictBadge } from "./verdict";

export interface SavedReview {
  review: Review;
  /** The ledger the review cites by id. */
  claims: Array<Claim>;
  model: string;
  costUsd: number;
  /** UTC "YYYY-MM-DD HH:MM:SS". */
  updatedAt: string;
}

type Step = { at: "reading" } | { at: "solving"; done: number; of: number } | { at: "writing" };

const STEPS = ["reading", "solving", "writing"] as const;
/** Deals drawn for each decision (a quarter of it before dummy is seen). */
const DEALS = 200;
const CERTAINTY_LABEL: Record<Claim["certainty"], string> = { agreed: "約束", inferred: "推測" };

function Steps({ step }: { step: Step }) {
  const at = STEPS.indexOf(step.at);
  const labels = [
    "オークションを読んでいます",
    step.at === "solving"
      ? `確率を計算しています（判断 ${step.done + 1} / ${step.of}）`
      : "確率を計算します",
    "レビューを書いています",
  ];
  return (
    <Stack gap={4}>
      {STEPS.map((s, i) => (
        <Group key={s} gap="xs">
          <Box w={14} h={14} style={{ display: "flex", alignItems: "center" }}>
            {i < at ? <IconCheck size={14} /> : i === at ? <Loader size={14} /> : null}
          </Box>
          <Text fz="sm" c={i > at ? "dimmed" : undefined}>
            {labels[i]}
          </Text>
        </Group>
      ))}
      <Text fz="xs" c="dimmed">
        1分ほどかかります。このページを開いたままにしてください。
      </Text>
    </Stack>
  );
}

/** One claim of the ledger in words: id, seat, certainty and what it shows. */
const claimText = (c: Claim) =>
  `${c.id} · ${c.seat}（${CERTAINTY_LABEL[c.certainty]}）: ${describe(c.shows)}`;

/** What a judgement rests on: the claims of the ledger and the knowledge entries it cites. */
function Basis({
  because,
  knowledge,
  claims,
}: {
  because: Array<string>;
  knowledge: Array<string>;
  claims: Array<Claim>;
}) {
  const cited = claims.filter((c) => because.includes(c.id));
  const entries = FRAMEWORK.filter((e) => knowledge.includes(e.id));
  if (cited.length === 0 && entries.length === 0) {
    return null;
  }
  return (
    <Stack gap={1}>
      {cited.map((c) => (
        <Text key={c.id} fz="xs" c="dimmed">
          {claimText(c)}
        </Text>
      ))}
      {entries.map((e) => (
        <Text key={e.id} fz="xs" c="dimmed">
          {e.id} · {e.title}
        </Text>
      ))}
    </Stack>
  );
}

function Judgement({
  head,
  reasoning,
  children,
}: {
  head: ReactNode;
  reasoning: string;
  children: ReactNode;
}) {
  return (
    <Card withBorder padding="sm">
      <Stack gap={6}>
        <Group gap="xs">{head}</Group>
        <Text fz="sm" style={{ whiteSpace: "pre-wrap" }}>
          {reasoning}
        </Text>
        {children}
      </Stack>
    </Card>
  );
}

function ReviewView({ saved }: { saved: SavedReview }) {
  const { review, claims } = saved;
  return (
    <Stack gap="sm">
      <Card withBorder padding="sm">
        <Text fz="sm" style={{ whiteSpace: "pre-wrap" }}>
          {review.summary}
        </Text>
      </Card>

      {review.bidding.length > 0 && (
        <Section title="ビッド">
          {review.bidding.map((b) => (
            <Judgement
              key={b.call}
              reasoning={b.reasoning}
              head={
                <>
                  <Text fz="xs" c="dimmed">
                    コール{b.call}
                  </Text>
                  <CallText text={b.text} />
                  <VerdictBadge verdict={b.verdict} />
                  <Text fz="sm" c="dimmed" component="div">
                    推奨{" "}
                    <Box component="span" style={{ display: "inline-flex", gap: 6 }}>
                      {[...new Set(b.indicated)].map((c) => (
                        <CallText key={c} text={c} />
                      ))}
                    </Box>
                  </Text>
                </>
              }
            >
              <Basis because={b.because} knowledge={b.knowledge} claims={claims} />
            </Judgement>
          ))}
        </Section>
      )}

      {review.play.length > 0 && (
        <Section title="プレイ">
          {review.play.map((p) => (
            <Judgement
              key={p.card}
              reasoning={p.reasoning}
              head={
                <>
                  <Text fz="xs" c="dimmed">
                    #{p.card} · {p.trick}トリック目
                  </Text>
                  <PlayingCard card={p.played} />
                  <VerdictBadge verdict={p.verdict} />
                  <Text fz="sm" c="dimmed" component="div">
                    推奨 <CardList cards={p.indicated} />
                  </Text>
                </>
              }
            >
              <Basis because={p.because} knowledge={p.knowledge} claims={claims} />
              <Text fz="xs" c="dimmed" component="div">
                {`分かっていたことに合うディールで、期待トリックの損失 ${p.loss.toFixed(2)}（サンプリング誤差を除いて ${p.sure.toFixed(2)}）。実際のディールでは`}
                {p.dd.cost > 0 ? (
                  <>
                    ダブルダミーで{p.dd.cost}トリックの損でした。損のないカード:{" "}
                    <CardList cards={p.dd.kept} />
                  </>
                ) : (
                  "ダブルダミーでも損はありませんでした。"
                )}
              </Text>
            </Judgement>
          ))}
        </Section>
      )}

      {review.lessons.length > 0 && (
        <Section title="教訓">
          <Card withBorder padding="sm">
            <List size="sm" spacing={4}>
              {review.lessons.map((l) => (
                <List.Item key={l}>{l}</List.Item>
              ))}
            </List>
          </Card>
        </Section>
      )}

      {claims.length > 0 && (
        <Section title="見えないハンドについて分かっていたこと">
          <Card withBorder padding="sm">
            <Stack gap={4}>
              {claims.map((c) => (
                <Text key={c.id} fz="xs">
                  {claimText(c)}{" "}
                  <Text span inherit c="dimmed">
                    （{c.note}）
                  </Text>
                </Text>
              ))}
            </Stack>
          </Card>
        </Section>
      )}

      <Text fz="xs" c="dimmed">
        {modelLabel(saved.model)} · {usdText(saved.costUsd)} · {saved.updatedAt.slice(0, 16)} UTC
      </Text>
    </Stack>
  );
}

/**
 * Claude's review of one board, and the button that makes it. The verdicts on the cards come
 * from odds computed here in a Web Worker; Claude reads the auction first and explains last.
 */
export function BoardReview({
  id,
  board,
  hero,
  reviewable,
  allowed,
  saved,
}: {
  id: number;
  board: ReviewBoard;
  hero: Seat;
  /** The board has a contract and an auction. */
  reviewable: boolean;
  /** The user may spend the Claude budget. */
  allowed: boolean;
  saved: SavedReview | null;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const params = { id: String(id) };

  const run = async () => {
    setError(null);
    setStep({ at: "reading" });
    const lab = startLab();
    try {
      const { reading } = await fetch("/api/boards/[id]/reading", {
        method: "POST",
        params,
        body: { again },
      });
      const info = await lab.open(board, hero, reading);
      if (!info) {
        throw new Error("このボードにはレビューできるコントラクトかオークションがありません。");
      }
      const odds: Array<Odds> = [];
      // One decision at a time, so that the progress shows.
      await info.views.reduce(
        (before, view, i) =>
          before.then(async () => {
            setStep({ at: "solving", done: i, of: info.views.length });
            const solved = await lab.odds({ ...info, views: [view] }, DEALS, CONFIDENCE);
            odds.push(solved.odds);
          }),
        Promise.resolve(),
      );
      setStep({ at: "writing" });
      await fetch("/api/boards/[id]/review", {
        method: "POST",
        params,
        body: { cards: info.cards, odds },
      });
      await router.refresh();
      setAgain(false);
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : String(error_));
    } finally {
      lab.close();
      setStep(null);
    }
  };

  return (
    <Stack gap="sm">
      {saved ? (
        <ReviewView saved={saved} />
      ) : (
        <Text fz="sm" c="dimmed">
          {
            "あなたが選んだコールとカードを、結果ではなくその時点で分かっていたこと（オークションで示されたこと、見えたカード、それに合うディールでの確率）から評価します。"
          }
        </Text>
      )}
      {step && (
        <Card withBorder padding="sm">
          <Steps step={step} />
        </Card>
      )}
      {error && (
        <Alert color="red" variant="light" style={{ whiteSpace: "pre-wrap" }}>
          {error}
        </Alert>
      )}
      {!step &&
        (!reviewable ? (
          <Text fz="sm" c="dimmed">
            このボードにはコントラクトかオークションがないため、レビューできません。
          </Text>
        ) : !allowed ? (
          <Text fz="sm" c="dimmed">
            レビューは今のところ管理者のみ使えます。
          </Text>
        ) : (
          <Group gap="sm">
            <Button size="xs" onClick={() => void run()}>
              {saved ? "もう一度レビュー" : "このボードをレビュー"}
            </Button>
            {saved && (
              <Checkbox
                size="xs"
                label="オークションも読み直す"
                checked={again}
                onChange={(e) => setAgain(e.currentTarget.checked)}
              />
            )}
          </Group>
        ))}
    </Stack>
  );
}
