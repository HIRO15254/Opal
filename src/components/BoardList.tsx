import { Button, Group, Loader, Popover, Text } from "@mantine/core";
import {
  IconArrowBigRightLines,
  IconCircleDashed,
  IconClock,
  IconCoins,
  IconGavel,
  IconMessagePlus,
  IconShield,
  IconSword,
  IconTarget,
  IconUser,
  IconZoomQuestion,
} from "@tabler/icons-react";
import { Link } from "@void/react";
import type { Seat } from "../lib/bridge";
import { parseCard, parseContract, resultText, sameSide, toSeatOrNull } from "../lib/bridge";
import type { ModelId } from "../lib/claude-models";
import { modelLabel, reviewUsd, usdText } from "../lib/claude-models";
import type { ScoringKind } from "../lib/format";
import { rawText, scoreText } from "../lib/format";
import type { View } from "../lib/replay";
import type { Tally } from "../lib/review/grade";
import { DOUBTFUL_GRADES } from "../lib/review/grade";
import type { BoardMark } from "../lib/review/journal";
import classes from "./BoardList.module.css";
import { boardHref } from "./BoardStrip";
import { CardText, ContractText } from "./cards";
import { Fact, Sign } from "./Fact";
import { GradeMark } from "./grade";
import { TagMarks } from "./tags";
import type { Reviewable, Reviews } from "./useReviews";

/** A board with what its row tells. */
export interface BoardRow extends BoardMark {
  declarer: string | null;
  contract: string | null;
  tricks: number | null;
  rawScore: number | null;
  lead: string | null;
  /** Its number within the match, at knockouts. */
  matchBoardNumber: number | null;
  opponentContract: string | null;
  opponentRawScore: number | null;
}

/** What lets a list have its boards reviewed. */
interface ReviewIn extends Reviews {
  /** The boards Claude can write about and has not yet. */
  pending: Array<Reviewable>;
  model: ModelId;
}

/** Stands where Claude has not written about a board, and has it do so when pressed twice: it costs. */
function AskReview({ item, review: r }: { item: Reviewable; review: ReviewIn }) {
  const no = item.boardNo;
  if (r.running?.id === item.id) {
    return <Loader size={16} aria-label="レビュー中" />;
  }
  if (r.waiting.some((w) => w.id === item.id)) {
    return <Sign icon={IconClock} label="順番待ち" />;
  }
  return (
    <Popover position="top" withArrow shadow="md">
      <Popover.Target>
        <button type="button" className={classes.ask} aria-label={`ボード${no}をレビュー`}>
          <IconMessagePlus size={17} stroke={1.8} aria-hidden />
        </button>
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <Button size="xs" onClick={() => r.add([item], r.model)}>
          {modelLabel(r.model)}にレビューしてもらう（約 {usdText(reviewUsd(r.model))}）
        </Button>
      </Popover.Dropdown>
    </Popover>
  );
}

/** What was found in the board, worst first, with how many of each. */
function Found({ review }: { review: Tally | null }) {
  if (!review) {
    return <Sign icon={IconCircleDashed} label="未計算" />;
  }
  const found = DOUBTFUL_GRADES.flatMap((g) =>
    (g === "blunder" || g === "mistake" || g === "questionable") && review[g] > 0
      ? [{ g, n: review[g] }]
      : [],
  );
  return found.length > 0 ? (
    found.map(({ g, n }) => (
      <span key={g}>
        <GradeMark grade={g} size={17} />
        {n > 1 && n}
      </span>
    ))
  ) : (
    <GradeMark grade="best" size={17} />
  );
}

function Row({
  board: b,
  hero,
  scoring,
  versus,
  current,
  view,
  review,
}: {
  board: BoardRow;
  hero: Seat;
  scoring: ScoringKind;
  versus: boolean;
  current: boolean;
  view: View | undefined;
  review: ReviewIn | null;
}) {
  const askable = b.written ? undefined : review?.pending.find((p) => p.id === b.id);
  const declarer = toSeatOrNull(b.declarer);
  const lead = parseCard(b.lead ?? "");
  return (
    <li className={classes.row} aria-current={current ? "page" : undefined}>
      <Link
        href={boardHref(b.id, null, view)}
        className={classes.no}
        aria-label={`ボード${b.matchBoardNumber ?? b.boardNo}`}
      >
        {b.matchBoardNumber ?? b.boardNo}
      </Link>
      <span className={classes.side}>
        {b.played &&
          declarer &&
          (sameSide(declarer, hero) ? (
            <Sign
              icon={IconSword}
              label="自分たちがディクレアラー"
              color="var(--mantine-color-grape-text)"
            />
          ) : (
            <Sign icon={IconShield} label="ディフェンス" color="var(--mantine-color-cyan-text)" />
          ))}
      </span>
      <span className={classes.contract}>
        {b.played ? (
          <ContractText contract={b.contract} />
        ) : (
          <span className={classes.dim}>未プレイ</span>
        )}
      </span>
      <span className={classes.declarer}>{b.played && b.declarer}</span>
      <span className={classes.landing}>
        {b.played && resultText(parseContract(b.contract), b.tricks)}
      </span>
      {versus && (
        <span className={`${classes.dim} ${classes.other}`}>
          <ContractText contract={b.opponentContract} />{" "}
          <span className={classes.wide}>{rawText(b.opponentRawScore)}</span>
        </span>
      )}
      <span className={classes.found}>
        {b.played && <Found review={b.review} />}
        {review && askable && <AskReview item={askable} review={review} />}
        <TagMarks on={{ board: b.id }} size={16} />
      </span>
      {!versus && (
        <span className={`${classes.dim} ${classes.lead}`}>
          {b.played && lead && <CardText card={lead.suit + lead.rank} />}
        </span>
      )}
      {scoring !== "RAW" && (
        <span className={`${classes.dim} ${classes.raw} ${versus ? classes.wide : ""}`}>
          {b.played && rawText(b.rawScore)}
        </span>
      )}
      <span className={classes.result}>
        {b.played && (scoring === "RAW" ? rawText(b.rawScore) : scoreText(scoring, b.score, false))}
      </span>
    </li>
  );
}

/** The boards of a session, a line each: whose contract, how it went and what the review found. */
export function BoardList({
  boards,
  hero,
  scoring,
  versus = false,
  current,
  view,
  review = null,
}: {
  boards: Array<BoardRow>;
  hero: Seat;
  scoring: ScoringKind;
  /** Beside the other table's contract, at knockouts. */
  versus?: boolean;
  /** The board on screen. */
  current?: number;
  /** What the boards are opened for. */
  view?: View;
  /** Given where boards can be reviewed from the list. */
  review?: ReviewIn | null;
}) {
  // Knockouts come without the tricks taken.
  const landed = boards.some((b) => b.tricks !== null);
  return (
    <ul className={classes.list}>
      {/* The rows name themselves; this is for the eye. */}
      <li className={`${classes.row} ${classes.head}`} aria-hidden>
        <span className={classes.contract}>
          <Sign icon={IconGavel} label="コントラクト" />
        </span>
        <span className={classes.declarer}>
          <Sign icon={IconUser} label="ディクレアラー" />
        </span>
        {landed && (
          <span className={classes.landing}>
            <Sign icon={IconTarget} label="着地" />
          </span>
        )}
        {versus && <span className={classes.other}>相手の卓</span>}
        <span className={classes.found}>
          <Sign icon={IconZoomQuestion} label="見直したい判断" />
        </span>
        {!versus && (
          <span className={classes.lead}>
            <Sign icon={IconArrowBigRightLines} label="オープニングリード" />
          </span>
        )}
        {scoring !== "RAW" && (
          <span className={`${classes.raw} ${versus ? classes.wide : ""}`}>
            <Sign icon={IconCoins} label="得点" />
          </span>
        )}
        <span className={classes.result}>
          {scoring === "RAW" ? <Sign icon={IconCoins} label="得点" /> : scoring}
        </span>
      </li>
      {boards.map((b) => (
        <Row
          key={b.id}
          board={b}
          hero={hero}
          scoring={scoring}
          versus={versus}
          current={b.id === current}
          view={view}
          review={review}
        />
      ))}
    </ul>
  );
}

/** What the signs of the list mean: a phone has no hover to tell. */
export const BoardListKey = () => (
  <Text component="div" fz="xs" c="dimmed">
    <Group gap="sm">
      <Fact icon={IconSword} color="var(--mantine-color-grape-text)">
        自分たちがディクレアラー
      </Fact>
      <Fact icon={IconShield} color="var(--mantine-color-cyan-text)">
        ディフェンス
      </Fact>
      <Fact icon={IconCircleDashed}>未計算</Fact>
      <Fact icon={IconMessagePlus}>Claudeのレビューを付ける</Fact>
    </Group>
  </Text>
);
