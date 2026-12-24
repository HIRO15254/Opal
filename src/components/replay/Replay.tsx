// One board, moment by moment. Everything on screen follows the moment picked: the table as the
// user saw it, the review of that decision, the odds of the other cards and what they rest on.
import { ActionIcon, Anchor, Button, Drawer, Group, Paper, Text, Title } from "@mantine/core";
import { useDisclosure, useHotkeys } from "@mantine/hooks";
import { IconCalendar, IconChevronLeft, IconLayoutGrid } from "@tabler/icons-react";
import { Link } from "@void/react";
import { useEffect, useRef, useState } from "react";
import { routeUrl } from "void/routes";
import type { Props } from "../../../pages/boards/[id].server";
import { parseContractGroups, toSeat } from "../../lib/bridge";
import { dayText, scoreText, toScoring, tournamentName } from "../../lib/format";
import type { Moment, Replay as Game } from "../../lib/replay";
import type { Grade } from "../../lib/review/grade";
import { DOUBTFUL_GRADES, gradeOfCall, gradeOfCard } from "../../lib/review/grade";
import { BANDS } from "../../lib/review/odds";
import type { DecisionKey } from "../../lib/review/prompt";
import { unitOf } from "../../lib/score";
import { BoardList } from "../BoardList";
import { BoardStrip, boardHref } from "../BoardStrip";
import { PlayedText } from "../cards";
import { useChecks } from "../Checks";
import { Fact, Facts } from "../Fact";
import { ProseOf } from "../Prose";
import { TagButton, TagsOf } from "../tags";
import { useDds } from "../useDds";
import { CardTable } from "./CardTable";
import { Coach } from "./Coach";
import { HandChoice } from "./HiddenHand";
import { gradesOfOptions } from "./Options";
import { Overview } from "./Overview";
import { Rail, Steps } from "./Rail";
import classes from "./Replay.module.css";
import { useLab } from "./useLab";
import { useReviewRun } from "./useReviewRun";

const VULNERABLE = new Map([
  ["None", "バルなし"],
  ["NS", "NSがバル"],
  ["EW", "EWがバル"],
  ["All", "両方バル"],
  ["Both", "両方バル"],
]);

export function Replay({ game: r, ...props }: Props & { game: Game }) {
  const { board: b, tournament: t, saved, siblings, allowed, reviewable } = props;
  const scoring = toScoring(t.scoring);
  const hero = toSeat(t.heroSeat, "S");
  const review = saved?.review ?? null;

  const [at, setAt] = useState<DecisionKey | null>(() =>
    r.moments.some((m) => m.key === props.at) ? props.at : null,
  );
  const [open, setOpen] = useState(false);
  // Hidden hands as what is left of them, not as dealt.
  const [now, setNow] = useState(false);
  // Answer first: grades are held back until the user has picked a card or asked for them.
  const [thinking, setThinking] = useState(false);
  const [answers, setAnswers] = useState<Partial<Record<DecisionKey, string>>>({});

  // The boards of the session, on a narrow screen.
  const [picking, { open: pick, close: closePick }] = useDisclosure(false);
  // The details open beside a moment; the other cards are what one looks at first.
  const [folds, setFolds] = useState(["options"]);

  const run = useReviewRun(b.id);
  const left = useChecks();
  const lab = useLab({ id: b.id, board: b, hero, scoring: t.scoring, source: props.lab });
  const cards = r.moments.flatMap((m) => (m.kind === "card" ? [m] : []));
  const dds = useDds({
    deal: b.deal,
    dealer: toSeat(b.dealer, "N"),
    vulnerable: b.vulnerable,
    play:
      r.contract && cards.length > 0
        ? {
            trump: r.contract.strain,
            leader: cards[0].seat,
            cards: cards.map((c) => c.card).join(""),
          }
        : undefined,
  });

  const grades = new Map<DecisionKey, Grade>([
    ...(review?.bidding ?? []).flatMap((x) =>
      x.unread ? [] : [[`call:${x.call}`, gradeOfCall(x)] as const],
    ),
    ...(review?.play ?? []).map((x) => [`card:${x.card}`, gradeOfCard(x)] as const),
  ]);
  const gradeOf = (key: DecisionKey) => grades.get(key) ?? null;
  const isPending = (x: Moment) => thinking && grades.has(x.key) && answers[x.key] === undefined;

  const index = r.moments.findIndex((m) => m.key === at);
  const moment = index < 0 ? null : r.moments[index];
  const pending = moment !== null && isPending(moment);

  // The review's odds are kept in the order of the user's cards.
  const chosen = cards.filter((c) => c.own);
  const kept = props.lab?.odds;
  const odds =
    kept?.length === chosen.length && moment?.kind === "card" && moment.own && !pending
      ? kept[chosen.indexOf(moment)]
      : null;
  const call =
    moment?.kind === "call" ? review?.bidding.find((x) => x.call === moment.n) : undefined;
  const play = moment?.kind === "card" ? review?.play.find((x) => x.card === moment.n) : undefined;
  const grade = at && gradeOf(at);

  // How every card in hand would have been graded; without the odds, what the review names.
  const marks =
    moment?.kind === "card" && play && grade
      ? (odds
          ? gradesOfOptions(odds, BANDS[odds.unit ?? "tricks"])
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

  const go = (key: DecisionKey | null) => {
    setAt(key);
    // A link to the moment, without loading the page again.
    window.history.replaceState(window.history.state, "", boardHref(b.id, key ?? undefined));
    if (!key) {
      window.scrollTo({ top: 0 });
    }
  };
  const step = (by: 1 | -1) => {
    const next = r.moments[index + by];
    if (next) {
      go(next.key);
    } else if (by < 0) {
      go(null);
    }
  };
  // The decisions to jump between: the doubtful ones, or all while thinking or without any.
  const doubtful = r.moments.filter((m) => DOUBTFUL_GRADES.includes(gradeOf(m.key) ?? "best"));
  const stops = thinking || doubtful.length === 0 ? r.moments.filter((m) => m.own) : doubtful;
  const ahead = stops.find((m) => r.moments.indexOf(m) > index);
  const behind = stops.filter((m) => r.moments.indexOf(m) < index).at(-1);
  const reveal = (key: DecisionKey, answer: string) => setAnswers({ ...answers, [key]: answer });

  useHotkeys([
    ["ArrowRight", () => step(1)],
    ["ArrowLeft", () => step(-1)],
    ["ArrowDown", () => ahead && go(ahead.key)],
    ["ArrowUp", () => behind && go(behind.key)],
    ["Home", () => go(null)],
  ]);

  // Tricks the card gave away double dummy, for the side that played it.
  const trace = dds.status === "ready" ? dds.playTricks : null;
  const before = moment?.kind === "card" ? trace?.[moment.n - 1] : undefined;
  const after = moment?.kind === "card" ? trace?.[moment.n] : undefined;
  const drop =
    before === undefined || after === undefined || before < 0 || after < 0 || !moment
      ? null
      : Math.abs(before - after);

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
  const result = mark?.played ? (
    <>
      <PlayedText contract={b.contract} declarer={b.declarer} tricks={b.tricks} />
      {"\u2002"}
      {scoreText(scoring, mark.score)}
    </>
  ) : (
    "未プレイ"
  );
  return (
    <TagsOf value={props.tagging}>
      <ProseOf value={{ claims: saved?.claims ?? [], cards, onGo: go }}>
        <div className={classes.replay}>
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
            <nav aria-label="このセッションのボード">
              <BoardStrip boards={siblings} scoring={scoring} current={b.id} />
            </nav>
          </Group>

          <Paper className={classes.table} p={{ base: "xs", md: "md" }} ref={table}>
            {(review ?? moment) && (
              <div className={classes.tools}>
                {review && (
                  <Button
                    size="xs"
                    variant={thinking ? "filled" : "default"}
                    aria-pressed={thinking}
                    onClick={() => {
                      setThinking(!thinking);
                      setAnswers({});
                    }}
                  >
                    先に考える
                  </Button>
                )}
                {moment && (
                  <Group ml="auto" visibleFrom="md">
                    <HandChoice
                      now={now}
                      onChange={setNow}
                      disabled={moment.kind === "call" || (open && !pending)}
                    />
                  </Group>
                )}
                {moment && (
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
                )}
              </div>
            )}
            <CardTable
              replay={r}
              moment={moment}
              open={open && !pending}
              guesses={pending ? null : props.guesses}
              now={now && moment?.kind === "card"}
              onNow={setNow}
              claims={saved?.claims ?? []}
              marks={pending ? null : marks}
              hideChoice={pending}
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
                gradeOf={gradeOf}
                odds={odds}
                marks={marks}
                claims={saved?.claims ?? []}
                lab={lab}
                pending={pending}
                onReveal={() => reveal(at, "")}
                onPick={(card) => reveal(at, card)}
                picked={answers[at] ?? null}
                reviewed={review !== null}
                asking={
                  saved?.askable && allowed ? { boardId: b.id, threads: saved.threads } : null
                }
                dd={drop}
                folds={{ open: folds, onChange: setFolds }}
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
                dd={dds}
                hideGrades={thinking}
                computing={left > 0}
                onGo={go}
              />
            )}
          </Paper>

          {r.moments.length > 0 && (
            <Paper className={classes.rail} px="sm" py={8}>
              <Rail replay={r} at={at} gradeOf={gradeOf} isPending={isPending} onGo={go} />
              <Steps
                first={index < 0}
                last={index === r.moments.length - 1}
                onStep={step}
                next={
                  ahead
                    ? {
                        label: stops === doubtful ? "次の見直し点" : "次の判断",
                        go: () => go(ahead.key),
                      }
                    : nextBoard
                      ? { label: "次のボード", go: boardHref(nextBoard.id) }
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
