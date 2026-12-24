// One board, moment by moment. Everything on screen follows the moment picked: the table as the
// user saw it, the review of that decision, the odds of the other cards and what they rest on.
import {
  ActionIcon,
  Anchor,
  Button,
  Drawer,
  Group,
  Paper,
  SegmentedControl,
  Text,
  Title,
} from "@mantine/core";
import { useDisclosure, useHotkeys } from "@mantine/hooks";
import { IconCalendar, IconChevronLeft, IconLayoutGrid } from "@tabler/icons-react";
import { Link } from "@void/react";
import { useEffect, useRef, useState } from "react";
import { routeUrl } from "void/routes";
import type { Props } from "../../../pages/boards/[id].server";
import { parseContractGroups, toSeat } from "../../lib/bridge";
import { dayText, scoreText, toScoring, tournamentName } from "../../lib/format";
import type { Moment, Replay as Game, View } from "../../lib/replay";
import type { Grade } from "../../lib/review/grade";
import { DOUBTFUL_GRADES, gradeOfCall, gradeOfCard } from "../../lib/review/grade";
import type { DecisionKey } from "../../lib/review/prompt";
import { unitOf } from "../../lib/score";
import { BoardList } from "../BoardList";
import { BoardStrip, boardHref } from "../BoardStrip";
import { PlayedText } from "../cards";
import { useChecks } from "../Checks";
import { Fact, Facts } from "../Fact";
import { ProseOf } from "../Prose";
import { TagButton, TagsOf } from "../tags";
import { CardTable } from "./CardTable";
import { Coach } from "./Coach";
import { gradesOfOptions } from "./Options";
import { Overview } from "./Overview";
import { Rail, Steps } from "./Rail";
import classes from "./Replay.module.css";
import { useReviewRun } from "./useReviewRun";

const VULNERABLE = new Map([
  ["None", "バルなし"],
  ["NS", "NSがバル"],
  ["EW", "EWがバル"],
  ["All", "両方バル"],
  ["Both", "両方バル"],
]);

const VIEWS: Array<{ value: View; label: string }> = [
  { value: "review", label: "レビュー" },
  { value: "replay", label: "リプレイ" },
];

export function Replay({ game: r, ...props }: Props & { game: Game }) {
  const { board: b, tournament: t, saved, figures, siblings, allowed, reviewable } = props;
  const scoring = toScoring(t.scoring);
  const hero = toSeat(t.heroSeat, "S");
  const review = saved?.review ?? null;

  const [view, setView] = useState<View>(r.moments.length > 0 ? props.view : "review");
  // Null for the board as a whole, which only the review has.
  const [at, setAt] = useState<DecisionKey | null>(() =>
    r.moments.some((m) => m.key === props.at)
      ? props.at
      : view === "replay"
        ? r.moments[0].key
        : null,
  );
  const [open, setOpen] = useState(false);
  // Answer first: grades are held back until the user has picked a card or asked for them.
  const [quiz, setQuiz] = useState(false);
  const thinking = view === "replay" && quiz;
  const [answers, setAnswers] = useState<Partial<Record<DecisionKey, string>>>({});

  // The boards of the session, on a narrow screen.
  const [picking, { open: pick, close: closePick }] = useDisclosure(false);
  // The details open beside a moment: what one looks at first.
  const [folds, setFolds] = useState({ review: ["options"], replay: ["options", "known"] });

  const run = useReviewRun(b.id);
  const left = useChecks();
  const cards = r.moments.flatMap((m) => (m.kind === "card" ? [m] : []));

  const grades = new Map<DecisionKey, Grade>([
    ...(review?.bidding ?? []).flatMap((x) =>
      x.unread ? [] : [[`call:${x.call}`, gradeOfCall(x)] as const],
    ),
    ...(review?.play ?? []).map((x) => [`card:${x.card}`, gradeOfCard(x)] as const),
  ]);
  // A replay says nothing of the decisions, but for those the user has answered.
  const isShown = (key: DecisionKey) =>
    view === "review" || (thinking && answers[key] !== undefined);
  const gradeOf = (key: DecisionKey) => (isShown(key) && grades.get(key)) || null;
  // Every call of the user's is asked for, also one without a grade: it shows how the auction went on.
  const isPending = (x: Moment) =>
    thinking && (grades.has(x.key) || (x.kind === "call" && x.own)) && answers[x.key] === undefined;

  const index = r.moments.findIndex((m) => m.key === at);
  const moment = index < 0 ? null : r.moments[index];
  const pending = moment !== null && isPending(moment);
  const shown = at !== null && isShown(at);

  // Of the calls, those from the next one still to be answered on would give it away.
  const unanswered =
    moment?.kind === "call"
      ? (r.moments.find((m) => m.kind === "call" && m.n >= moment.n && isPending(m))?.n ?? null)
      : null;

  // The review's odds are kept in the order of the user's cards.
  const chosen = cards.filter((c) => c.own);
  const kept = saved?.odds;
  const odds =
    kept?.length === chosen.length && moment?.kind === "card" && moment.own && shown
      ? kept[chosen.indexOf(moment)]
      : null;
  const call =
    shown && moment?.kind === "call" ? review?.bidding.find((x) => x.call === moment.n) : undefined;
  const play =
    shown && moment?.kind === "card" ? review?.play.find((x) => x.card === moment.n) : undefined;
  const grade = at && gradeOf(at);

  // How every card in hand would have been graded; without the odds, what the review names.
  const marks =
    moment?.kind === "card" && play && grade
      ? (odds
          ? gradesOfOptions(odds)
          : new Map<string, Grade>(play.indicated.map((c) => [c, "best"]))
        ).set(moment.card, grade)
      : null;

  const table = useRef<HTMLDivElement>(null);
  const reading = useRef<HTMLDivElement>(null);
  useEffect(() => {
    reading.current?.scrollTo({ top: 0 });
    if (at) {
      // On a narrow screen the page itself scrolls: to the table, with what is said below it.
      table.current?.scrollIntoView({ block: "start" });
    }
  }, [at]);

  const show = (key: DecisionKey | null, on: View) => {
    setAt(key);
    setView(on);
    // A link to the moment, without loading the page again.
    window.history.replaceState(window.history.state, "", boardHref(b.id, key, on));
    if (!key) {
      window.scrollTo({ top: 0 });
    }
  };
  const go = (key: DecisionKey | null) => show(key, view);

  const own = r.moments.filter((m) => m.own);
  const decisions = grades.size > 0 ? r.moments.filter((m) => grades.has(m.key)) : own;
  const turnTo = (on: View) =>
    show(
      on === "replay" ? (at ?? r.moments[0].key) : moment && decisions.includes(moment) ? at : null,
      on,
    );

  const after = (list: Array<Moment>) => list.find((m) => r.moments.indexOf(m) > index);
  const prior = (list: Array<Moment>) => list.filter((m) => r.moments.indexOf(m) < index).at(-1);
  // One by one: the decisions of a review, every call and card of a replay.
  const track = view === "review" ? decisions : r.moments;
  const step = (by: 1 | -1) => {
    const next = by > 0 ? after(track) : prior(track);
    if (next) {
      go(next.key);
    } else if (by < 0 && view === "review") {
      go(null);
    }
  };
  // Further at once: to the doubtful decisions, to what is asked, or to the next trick.
  const doubtful = decisions.filter((m) => DOUBTFUL_GRADES.includes(gradeOf(m.key) ?? "best"));
  const leap: { stops: Array<Moment>; label: string } =
    view === "review"
      ? doubtful.length > 0
        ? { stops: doubtful, label: "次の見直し点" }
        : { stops: decisions, label: "次の判断" }
      : thinking
        ? { stops: own, label: "次の判断" }
        : {
            stops: cards.filter((c) => c.before.trick.length === 0),
            label: moment?.kind === "call" ? "プレイへ" : "次のトリック",
          };
  const ahead = after(leap.stops);
  const behind = prior(leap.stops);
  const reveal = (key: DecisionKey, answer: string) => setAnswers({ ...answers, [key]: answer });

  useHotkeys([
    ["ArrowRight", () => step(1)],
    ["ArrowLeft", () => step(-1)],
    ["ArrowDown", () => ahead && go(ahead.key)],
    ["ArrowUp", () => behind && go(behind.key)],
    ["Home", () => go(view === "review" ? null : (r.moments[0]?.key ?? null))],
  ]);

  // Tricks the card gave away double dummy, for the side that played it.
  const trace = figures?.double.playTricks;
  const [had, has] =
    shown && moment?.kind === "card" ? [trace?.[moment.n - 1], trace?.[moment.n]] : [];
  const drop =
    had === undefined || has === undefined || had < 0 || has < 0 ? null : Math.abs(had - has);

  const mark = siblings.find((s) => s.id === b.id);
  const nextBoard = siblings
    .slice(siblings.findIndex((s) => s.id === b.id) + 1)
    .find((s) => s.played);
  const where = (
    <Facts>
      {tournamentName(t)}
      <Fact icon={IconCalendar} label="日付">
        {dayText(t.date)}
      </Fact>
    </Facts>
  );
  const session = routeUrl("/tournaments/[id]", { params: { id: String(t.id) } });
  const deal = `ディーラー ${b.dealer}・${VULNERABLE.get(b.vulnerable) ?? b.vulnerable}`;
  // The contract, too, says how the auction went on.
  const result =
    unanswered !== null ? null : mark?.played ? (
      <>
        <PlayedText contract={b.contract} declarer={b.declarer} tricks={b.tricks} />
        {"\u2002"}
        {scoreText(scoring, mark.score)}
      </>
    ) : (
      "未プレイ"
    );
  const views = r.moments.length > 0 && (
    <SegmentedControl
      data={VIEWS}
      value={view}
      onChange={turnTo}
      aria-label="このボードの見かた"
      className={classes.views}
    />
  );
  return (
    <TagsOf value={props.tagging}>
      <ProseOf value={{ claims: saved?.claims ?? [], cards, onGo: go }}>
        <div className={classes.replay} data-whole={!moment || undefined}>
          <header className={classes.bar}>
            <ActionIcon
              component={Link}
              href={session}
              variant="subtle"
              aria-label="セッションに戻る"
            >
              <IconChevronLeft size={24} />
            </ActionIcon>
            <div>
              <Text fw={650} truncate fz="clamp(13px, 4vw, 16px)">
                ボード{b.boardNo}
                {"\u2002"}
                {result}
              </Text>
              <Text fz="xs" c="dimmed" truncate>
                {deal}
              </Text>
            </div>
            <TagButton on={{ board: b.id }} name={`ボード${b.boardNo}`} compact />
            <ActionIcon variant="subtle" aria-label="ボードを選ぶ" onClick={pick}>
              <IconLayoutGrid size={22} />
            </ActionIcon>
            {views}
          </header>
          <Drawer
            opened={picking}
            onClose={closePick}
            position="bottom"
            size="auto"
            title={where}
            styles={{
              content: { borderRadius: "16px 16px 0 0" },
              body: { paddingBottom: "calc(16px + env(safe-area-inset-bottom))" },
            }}
          >
            <BoardList
              boards={siblings}
              hero={hero}
              scoring={t.kind === "KNOCKOUT" ? "IMP" : scoring}
              current={b.id}
              view={view}
            />
          </Drawer>

          <Group className={classes.head} justify="space-between" gap="xs">
            <div>
              <Anchor component={Link} href={session} fz="sm" c="dimmed">
                {where}
              </Anchor>
              <Group gap="sm" align="baseline">
                <Title order={1} fz={22}>
                  ボード{b.boardNo}
                </Title>
                <Text fw={600}>{result}</Text>
                <Text fz="sm" c="dimmed">
                  {deal}
                </Text>
              </Group>
            </div>
            {views}
            <nav aria-label="このセッションのボード">
              <BoardStrip boards={siblings} scoring={scoring} current={b.id} view={view} />
            </nav>
          </Group>

          <Paper className={classes.table} p={{ base: "xs", md: "md" }} ref={table}>
            {view === "replay" && (
              <div className={classes.tools}>
                {review && (
                  <Button
                    size="xs"
                    variant={thinking ? "filled" : "default"}
                    aria-pressed={thinking}
                    onClick={() => {
                      setQuiz(!thinking);
                      setAnswers({});
                    }}
                  >
                    先に考える
                  </Button>
                )}
                <Button
                  size="xs"
                  className={classes.all}
                  variant={open ? "filled" : "default"}
                  aria-pressed={open}
                  // The other hands would give the answer away.
                  disabled={pending}
                  onClick={() => setOpen(!open)}
                >
                  全員の手
                </Button>
              </div>
            )}
            <CardTable
              replay={r}
              moment={moment}
              open={view === "replay" && open && !pending}
              guesses={pending || !figures ? null : figures.guesses}
              uncomputed={!figures}
              claims={saved?.claims ?? []}
              marks={marks}
              hideChoice={pending}
              unanswered={unanswered}
              onPick={pending && at ? (card) => reveal(at, card) : null}
              onGo={go}
            />
          </Paper>

          <Paper
            className={classes.panel}
            px={{ base: "md", md: "lg" }}
            py={{ base: "sm", md: "lg" }}
            ref={reading}
          >
            {moment && at ? (
              <Coach
                replay={r}
                moment={moment}
                call={call ?? null}
                play={play ?? null}
                grade={grade}
                odds={odds}
                marks={marks}
                claims={saved?.claims ?? []}
                pending={pending}
                onReveal={() => reveal(at, "")}
                onPick={(card) => reveal(at, card)}
                picked={answers[at] ?? null}
                reviewed={review !== null}
                asking={
                  saved?.askable && allowed ? { boardId: b.id, threads: saved.threads } : null
                }
                dd={drop}
                folds={{
                  open: folds[view],
                  onChange: (value) => setFolds({ ...folds, [view]: value }),
                }}
              />
            ) : (
              <Overview
                replay={r}
                saved={saved}
                run={run}
                reviewable={reviewable}
                allowed={allowed}
                field={parseContractGroups(b.contractGroups)}
                mine={b}
                scoring={scoring}
                unit={unitOf(t.scoring)}
                double={figures?.double ?? null}
                computing={left > 0}
                onGo={go}
              />
            )}
          </Paper>

          {r.moments.length > 0 && (
            <Paper className={classes.rail} px="sm" py={8}>
              <Rail
                // Another set of moments, to be scrolled to the present one anew.
                key={view}
                moments={
                  view === "review"
                    ? r.moments.filter((m) => m === moment || decisions.includes(m))
                    : r.moments
                }
                whole={view === "review"}
                at={at}
                gradeOf={gradeOf}
                isPending={isPending}
                unanswered={unanswered}
                onGo={go}
              />
              <Steps
                by={view === "review" ? "判断" : "手"}
                first={view === "review" ? index < 0 : index === 0}
                last={!after(track)}
                onStep={step}
                next={
                  ahead
                    ? { label: leap.label, go: () => go(ahead.key) }
                    : nextBoard
                      ? { label: "次のボード", go: boardHref(nextBoard.id, null, view) }
                      : null
                }
              />
            </Paper>
          )}
        </div>
      </ProseOf>
    </TagsOf>
  );
}
