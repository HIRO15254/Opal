// A drill being worked through: one question after another, answered from what came with it. More
// are fetched while there still are some, and the auction after the user's call is bid on while
// they read what was said of it.
import { ActionIcon, Alert, Button, Group, Loader, Paper, Stack, Text } from "@mantine/core";
import { IconX } from "@tabler/icons-react";
import { Link } from "@void/react";
import { useEffect, useRef, useState } from "react";
import { fetch } from "void/client";
import { routeUrl } from "void/routes";
import { isLegalCall, nextSeat, parseDeal, SUITS } from "../../lib/bridge";
import type { Ending, Question } from "../../lib/drill/question";
import { answerOf } from "../../lib/drill/question";
import type { Spec } from "../../lib/drill/spec";
import { HERO, nameOf, VULNERABLE, VULNERABLE_LABEL } from "../../lib/drill/spec";
import { errorText } from "../../lib/fetch-error";
import { lessonFor } from "../../lib/lessons/lessons";
import type { Grade } from "../../lib/review/grade";
import { ActionButton } from "../ActionButton";
import { CardText, PlayedText } from "../cards";
import { GradeMark } from "../grade";
import { Fan } from "../replay/CardTable";
import { BidAnswer, LeadAnswer } from "./Answer";
import { BiddingBox } from "./BiddingBox";
import classes from "./Drill.module.css";
import { AuctionSoFar, OtherHands, SeatName } from "./Spot";

export interface Item {
  id: number;
  question: Question;
}
type Followed = { next: Item } | { ending: Ending };

/** Questions kept at hand, this one included. */
const AT_HAND = 3;
/** Ids sent along so that none comes twice; older ones have been answered long since. */
const RECENT = 50;
/** When to look again while they are still being made, and how often at most. */
const AGAIN_MS = 4000;
const LOOKS = 15;
const MARKS = 8;

const scoreText = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

function End({ ending: e }: { ending: Ending }) {
  return (
    <Stack gap={4}>
      <Text component="h2" fz="xl" fw={700}>
        {e.contract ? (
          <PlayedText contract={e.contract} declarer={e.declarer} tricks={e.tricks} />
        ) : (
          "パスアウト"
        )}
      </Text>
      {e.contract && (
        <Text fz="sm" c="dimmed">
          全員が最善を尽くすと{e.tricks}トリックで、{scoreText(e.score)}点です。
        </Text>
      )}
    </Stack>
  );
}

export function Play({ id, spec, ready }: { id: number; spec: Spec; ready: Array<Item> }) {
  const [items, setItems] = useState(ready);
  const [answer, setAnswer] = useState<{ choice: string; grade: Grade | null } | null>(null);
  const [ending, setEnding] = useState<Ending | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [grades, setGrades] = useState<Array<Grade>>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seen = useRef(ready.map((x) => x.id));
  const loading = useRef(false);
  const held = useRef(ready.length);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ahead = useRef<Promise<Followed> | null>(null);
  const params = { id: String(id) };
  const lesson = lessonFor(spec);

  /** Fills up the questions at hand; again in a while when there are not enough yet. */
  const load = async (looks = LOOKS) => {
    clearTimeout(timer.current);
    if (loading.current || held.current >= AT_HAND) {
      return;
    }
    loading.current = true;
    try {
      const { questions } = await fetch("/api/drills/[id]/questions", {
        method: "POST",
        params,
        body: { have: seen.current.slice(-RECENT), now: held.current === 0 },
      });
      const fresh = questions.filter((x) => !seen.current.includes(x.id));
      seen.current.push(...fresh.map((x) => x.id));
      held.current += fresh.length;
      setItems((had) => [...had, ...fresh]);
      setError(
        held.current === 0
          ? "この条件に合う問題を作れませんでした。条件をゆるめてみてください。"
          : null,
      );
    } catch (error_) {
      setError(errorText(error_));
    } finally {
      loading.current = false;
    }
    if (held.current > 0 && held.current < AT_HAND && looks > 0) {
      timer.current = setTimeout(() => void load(looks - 1), AGAIN_MS);
    }
  };
  useEffect(() => {
    void load();
    return () => clearTimeout(timer.current);
    // Once, when the page is opened: from then on they are fetched as they are used up.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const at = items.at(0);
  const q = at?.question;
  const hands = q && parseDeal(q.deal);
  const said = q?.calls.map((text, i) => ({ seat: nextSeat(q.dealer, i), text })) ?? [];

  const show = (rest: Array<Item>) => {
    setItems(rest);
    setAnswer(null);
    setEnding(null);
    setPicked(null);
    setOpen(false);
    ahead.current = null;
    window.scrollTo({ top: 0 });
  };
  const next = () => {
    held.current = items.length - 1;
    show(items.slice(1));
    void load();
  };

  const choose = async (choice: string) => {
    if (!at || answer) {
      return;
    }
    const known = answerOf(at.question, choice);
    setAnswer({ choice, grade: known?.grade ?? null });
    if (known) {
      setGrades([...grades, known.grade]);
    }
    try {
      const body = { question: at.id, choice };
      const saved = await fetch("/api/drills/[id]/answers", { method: "POST", params, body });
      if (!known) {
        const grown = saved.question;
        if (grown) {
          setItems((had) => had.map((x) => (x.id === at.id ? { ...x, question: grown } : x)));
        }
        setAnswer({ choice, grade: saved.grade });
        setGrades([...grades, saved.grade]);
      }
      if (at.question.kind === "bid") {
        const going = fetch("/api/drills/[id]/follow", { method: "POST", params, body });
        // Its failure is told when the user asks for it.
        going.catch(() => null);
        ahead.current = going;
      }
      setError(null);
    } catch (error_) {
      setError(errorText(error_));
    }
  };

  const goOn = async () => {
    try {
      const found =
        at && answer && ahead.current
          ? await ahead.current
          : await Promise.reject(new Error("続きを読み込めませんでした。次の手へ進んでください。"));
      if ("ending" in found) {
        setEnding(found.ending);
        setOpen(true);
      } else {
        seen.current.push(found.next.id);
        show([found.next, ...items.slice(1)]);
      }
    } catch (error_) {
      setError(errorText(error_));
    }
  };

  return (
    <div className={classes.drill}>
      <div className={classes.bar}>
        <ActionIcon
          component={Link}
          href="/drills"
          variant="subtle"
          color="gray"
          size={44}
          aria-label="練習をやめる"
        >
          <IconX size={20} />
        </ActionIcon>
        <Text component="h1" fz="sm" fw={650} truncate>
          {nameOf(spec)}
        </Text>
        <span className={classes.marks}>
          {grades.slice(-MARKS).map((g, i) => (
            <GradeMark key={i} grade={g} size={16} />
          ))}
        </span>
      </div>

      {!q || !hands ? (
        error ? null : (
          <Group justify="center" py={80} gap="sm" role="status">
            <Loader size="sm" aria-hidden />
            <Text c="dimmed">条件に合う手を配って、計算しています</Text>
          </Group>
        )
      ) : (
        <>
          <div className={classes.spot}>
            <Text fz="sm" c="dimmed">
              {q.unit === "mp" ? "MP" : "IMP"}・
              {VULNERABLE_LABEL[VULNERABLE.find((v) => v === q.vulnerable) ?? "any"]}
              {q.kind === "lead" && (
                <>
                  ・
                  <PlayedText contract={q.contract} declarer={q.declarer} />
                </>
              )}
            </Text>
            <AuctionSoFar
              dealer={q.dealer}
              calls={ending?.calls ?? q.calls}
              asking={q.kind === "bid" && !ending}
              chosen={q.kind === "bid" && !ending ? (answer?.choice ?? null) : null}
            />
            {open && <OtherHands hands={hands} />}
            <div className={classes.hand}>
              <Fan
                hand={hands[HERO]}
                legal={
                  q.kind === "lead"
                    ? SUITS.flatMap((u) => hands[HERO][u].split("").map((r) => u + r))
                    : null
                }
                chosen={q.kind === "lead" ? (answer?.choice ?? picked) : null}
                marks={
                  q.kind === "lead" && answer
                    ? new Map(q.options.map((o) => [o.card, o.grade]))
                    : null
                }
                onPick={q.kind === "lead" && !answer ? setPicked : null}
              />
            </div>
            <SeatName seat={HERO} hand={hands[HERO]} />
          </div>

          {!answer && q.kind === "bid" && (
            <BiddingBox
              can={(call) => isLegalCall(said, HERO, call)}
              onCall={(c) => void choose(c)}
            />
          )}
          {!answer && q.kind === "lead" && !picked && (
            <Text ta="center" c="dimmed">
              リードするカードを選んでください
            </Text>
          )}
          {answer && (
            <Paper>
              {ending ? (
                <End ending={ending} />
              ) : q.kind === "bid" ? (
                <BidAnswer question={q} choice={answer.choice} />
              ) : (
                <LeadAnswer question={q} choice={answer.choice} />
              )}
              {!ending && (
                <Group gap="xs" mt="sm" ml={-8}>
                  <Button
                    variant="subtle"
                    size="compact-sm"
                    aria-expanded={open}
                    onClick={() => setOpen(!open)}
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
              )}
            </Paper>
          )}
        </>
      )}
      {error && (
        <Alert color="red">
          {error}
          {!q && (
            <Button size="xs" variant="default" mt="sm" onClick={() => void load()}>
              もう一度試す
            </Button>
          )}
        </Alert>
      )}

      {q && (answer ?? (q.kind === "lead" && picked)) && (
        <div className={classes.foot}>
          <div>
            {answer ? (
              <>
                {q.kind === "bid" && !ending && (
                  <ActionButton
                    variant="default"
                    size="md"
                    disabled={answer.grade === null}
                    action={goOn}
                  >
                    続きを打つ
                  </ActionButton>
                )}
                <Button size="md" onClick={next}>
                  次の手
                </Button>
              </>
            ) : (
              picked && (
                <Button size="md" onClick={() => void choose(picked)}>
                  <CardText card={picked} />
                  <span style={{ marginLeft: 6 }}>を出す</span>
                </Button>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
