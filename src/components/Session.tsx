import { Anchor } from "@mantine/core";
import {
  IconCalendar,
  IconCards,
  IconClock,
  IconCoin,
  IconPlayerSkipForward,
  IconProgress,
  IconTournament,
  IconTrophy,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import { Link } from "@void/react";
import { routeUrl } from "void/routes";
import type { EventOf } from "../lib/events";
import { partNames } from "../lib/events";
import { scoreText, shortDay, toScoring, tournamentName } from "../lib/format";
import type { BoardMark } from "../lib/review/journal";
import type { TournamentRow } from "../lib/tournament-list";
import { BoardStrip } from "./BoardStrip";
import { Fact, Sign } from "./Fact";
import { KindSign } from "./KindSign";
import classes from "./Session.module.css";
import { TagMarks } from "./tags";

export type SessionRow = TournamentRow & { boards: Array<BoardMark> };

/** How a round of a knockout ended. */
export function MatchEnd({
  match: m,
}: {
  match: { bye: boolean; won: boolean | null; ourScore: number | null; theirScore: number | null };
}) {
  if (m.bye) {
    return <Fact icon={IconPlayerSkipForward}>不戦勝</Fact>;
  }
  const [icon, label] =
    m.won === null
      ? ([IconClock, "対戦中"] as const)
      : m.won
        ? ([IconTrophy, "勝ち"] as const)
        : ([IconX, "負け"] as const);
  return (
    <Fact icon={icon} label={label}>
      {m.ourScore ?? 0}–{m.theirScore ?? 0}
    </Fact>
  );
}

/** Funbridge's own signs of the two stages; the part's name beside it says the same. */
function StageSign({ stage }: { stage: string | null }) {
  const I = stage === "FINAL" ? IconTrophy : IconCards;
  return <I size={16} stroke={1.8} color="var(--mantine-color-dimmed)" aria-hidden />;
}

/** A tournament with its boards; the whole row opens it. */
function Session({
  row: t,
  part = null,
  current = false,
}: {
  row: SessionRow;
  /** What it is called among the parts of its event, which has its name above them. */
  part?: string | null;
  /** The one on screen. */
  current?: boolean;
}) {
  const played = t.boards.filter((b) => b.played).length;
  const idle = played === 0;
  return (
    <li
      className={classes.session}
      data-idle={idle || undefined}
      data-stage={part !== null || undefined}
      aria-current={current ? "page" : undefined}
    >
      <span className={classes.kind}>
        {part === null ? (
          <KindSign family={t.family} kind={t.kind} coefficient={t.coefficient} level={t.level} />
        ) : (
          <StageSign stage={t.stage} />
        )}
      </span>
      <Anchor
        component={Link}
        href={routeUrl("/tournaments/[id]", { params: { id: String(t.id) } })}
        className={classes.name}
        c={idle ? "dimmed" : undefined}
        underline="hover"
      >
        {part ?? tournamentName(t)}
        {part === null && t.stage && <span className={classes.alone}>{partNames([t])[0]}</span>}
      </Anchor>
      <span className={classes.meta}>
        <span className={classes.date}>
          <Fact icon={IconCalendar} label="日付">
            {shortDay(t.date)}
          </Fact>
        </span>
        <span className={classes.extra}>
          <TagMarks on={{ tournament: t.id }} size={16} />
          {t.kind === "KNOCKOUT" && <Sign icon={IconTournament} label="ノックアウト" size={14} />}
          {played < t.boardCount && (
            <Fact icon={IconProgress} label="プレイしたボード">
              {played}/{t.boardCount}
            </Fact>
          )}
          {!idle && (
            <span className={classes.boards}>
              <BoardStrip
                boards={t.boards}
                scoring={t.kind === "KNOCKOUT" ? "IMP" : toScoring(t.scoring)}
              />
            </span>
          )}
        </span>
      </span>
      {!idle && (
        <>
          <span className={classes.score}>
            {t.lastMatch ? `${t.lastMatch.round}回戦` : scoreText(toScoring(t.scoring), t.score)}
          </span>
          <span className={classes.rank}>
            {t.lastMatch ? (
              <MatchEnd match={t.lastMatch} />
            ) : (
              t.rank !== null && (
                <Fact icon={IconUsers} label="順位">
                  {t.rank.toLocaleString("en-US")}
                  {t.participantCount !== null && `/${t.participantCount.toLocaleString("en-US")}`}
                </Fact>
              )
            )}
          </span>
        </>
      )}
    </li>
  );
}

/** The parts of an event, in the order they were played. */
export function Stages({ parts, current }: { parts: Array<SessionRow>; current?: number }) {
  const names = partNames(parts);
  return (
    <ul className={classes.sessions}>
      {parts.map((t, i) => (
        <Session key={t.id} row={t} part={names[i]} current={t.id === current} />
      ))}
    </ul>
  );
}

// Parts listed under an event; one with more shows its latest, and the rest on their page.
const LISTED = 4;

/** An event played in several parts: its name over them. */
function Event({ parts }: { parts: EventOf<SessionRow> }) {
  const [first] = parts;
  const last = parts.at(-1) ?? first;
  const names = partNames(parts);
  const shown = parts.length > LISTED ? LISTED - 1 : parts.length;
  const awarded = parts.reduce((n, t) => n + (t.awarded ?? 0), 0);
  return (
    <li className={classes.event}>
      <div className={classes.head}>
        <span className={classes.kind}>
          <KindSign
            family={first.family}
            kind={first.kind}
            coefficient={first.coefficient}
            level={first.level}
          />
        </span>
        <span className={classes.title}>{tournamentName(first)}</span>
        <span className={classes.span}>
          <Fact icon={IconCalendar} label="日付">
            {first.date === last.date
              ? shortDay(first.date)
              : `${shortDay(first.date)}–${shortDay(last.date)}`}
          </Fact>
          {awarded > 0 && (
            <Fact icon={IconCoin} label="獲得ポイント">
              {awarded}
            </Fact>
          )}
        </span>
      </div>
      <ul className={classes.sessions}>
        {parts.slice(-shown).map((t, i) => (
          <Session key={t.id} row={t} part={names[parts.length - shown + i]} />
        ))}
      </ul>
      {shown < parts.length && (
        <Anchor
          component={Link}
          href={routeUrl("/tournaments/[id]", { params: { id: String(last.id) } })}
          className={classes.more}
          c="dimmed"
          fz="xs"
        >
          ほか{parts.length - shown}戦も見る
        </Anchor>
      )}
    </li>
  );
}

/** Tournaments under one another, the parts of an event together. */
export function Sessions({ events }: { events: Array<EventOf<SessionRow>> }) {
  return (
    <ul className={classes.sessions}>
      {events.map((parts) =>
        parts.length > 1 ? (
          <Event key={parts[0].id} parts={parts} />
        ) : (
          <Session key={parts[0].id} row={parts[0]} />
        ),
      )}
    </ul>
  );
}
