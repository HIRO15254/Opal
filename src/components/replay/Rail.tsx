// The moments of the board to go to: from the first call to the last card, or the user's decisions
// with their grades.
import { Button } from "@mantine/core";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { Link } from "@void/react";
import { useEffect, useRef } from "react";
import type { Moment } from "../../lib/replay";
import type { Grade } from "../../lib/review/grade";
import { DOUBTFUL_GRADES } from "../../lib/review/grade";
import type { DecisionKey } from "../../lib/review/prompt";
import type { boardHref } from "../BoardStrip";
import { CallText, CardText } from "../cards";
import { GradeMark } from "../grade";
import classes from "./Rail.module.css";

// Sound decisions are left unmarked, so that the others are seen.
const STANDS_OUT: ReadonlySet<Grade> = new Set(["good", ...DOUBTFUL_GRADES]);

function Item({
  moment: m,
  current,
  grade,
  pending,
  onGo,
}: {
  moment: Moment;
  current: boolean;
  grade: Grade | null;
  /** A decision whose grade is held back until the user has answered. */
  pending: boolean;
  onGo: (key: DecisionKey) => void;
}) {
  return (
    <button
      type="button"
      className={classes.item}
      data-own={m.own || undefined}
      data-text={(!m.own && m.kind === "call") || undefined}
      data-key={m.key}
      data-quiet={(!m.own && !current) || undefined}
      aria-current={current ? "step" : undefined}
      aria-label={
        pending
          ? `${m.kind === "card" ? "カード" : "コール"}${m.n}（未回答）`
          : !m.own && m.kind === "card"
            ? `カード${m.n} ${m.seat}`
            : undefined
      }
      onClick={() => onGo(m.key)}
    >
      {pending ? (
        <span className={classes.blank} />
      ) : (
        grade && STANDS_OUT.has(grade) && <GradeMark grade={grade} />
      )}
      {m.kind === "call" && pending ? null : m.kind === "call" ? (
        m.text === "Pass" ? (
          "P"
        ) : m.text === "X" || m.text === "XX" ? (
          m.text
        ) : (
          <CallText text={m.text} />
        )
      ) : m.own || current ? (
        !pending && <CardText card={m.card} />
      ) : (
        <span className={classes.tick} />
      )}
    </button>
  );
}

export function Rail({
  moments,
  whole,
  at,
  gradeOf,
  isPending,
  unanswered,
  onGo,
}: {
  moments: Array<Moment>;
  /** The board as a whole can be gone to as well. */
  whole: boolean;
  at: DecisionKey | null;
  gradeOf: (key: DecisionKey) => Grade | null;
  isPending: (m: Moment) => boolean;
  /** The next call the user is to find first: those after it stay out of sight. */
  unanswered: number | null;
  /** Null for the board as a whole. */
  onGo: (key: DecisionKey | null) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = track.current;
    const item = at && box?.querySelector<HTMLElement>(`[data-key="${at}"]`);
    if (box) {
      const by = item
        ? item.getBoundingClientRect().left -
          box.getBoundingClientRect().left -
          (box.clientWidth - item.offsetWidth) / 2
        : -box.scrollLeft;
      box.scrollBy({ left: by, behavior: "smooth" });
    }
  }, [at]);

  const calls = moments.filter(
    (m) => m.kind === "call" && (unanswered === null || m.n <= unanswered),
  );
  const cards = moments.flatMap((m) => (m.kind === "card" ? [m] : []));
  const tricks = [...new Set(cards.map((c) => c.trick))].map((t) =>
    cards.filter((c) => c.trick === t),
  );
  return (
    <div className={classes.rail}>
      {whole && (
        <button
          type="button"
          className={classes.item}
          data-own
          aria-current={at === null ? "step" : undefined}
          onClick={() => onGo(null)}
        >
          全体
        </button>
      )}
      <div className={classes.track} ref={track}>
        {[calls, ...tricks].map(
          (group) =>
            group.length > 0 && (
              <div key={group[0].key} className={classes.group}>
                {group.map((m) => (
                  <Item
                    key={m.key}
                    moment={m}
                    current={m.key === at}
                    grade={gradeOf(m.key)}
                    pending={isPending(m)}
                    onGo={onGo}
                  />
                ))}
              </div>
            ),
        )}
      </div>
    </div>
  );
}

/** One back or on, and further at once or to the next board. */
export function Steps({
  by,
  first,
  last,
  onStep,
  next,
}: {
  /** What one step is. */
  by: "判断" | "手";
  /** Nothing before, nothing after. */
  first: boolean;
  last: boolean;
  onStep: (by: 1 | -1) => void;
  /** Null at the end of the last board. */
  next: { label: string; go: (() => void) | ReturnType<typeof boardHref> } | null;
}) {
  return (
    <div className={classes.steps}>
      <Button
        variant="default"
        px="sm"
        aria-label={by === "手" ? "1手戻る" : "前の判断"}
        disabled={first}
        onClick={() => onStep(-1)}
      >
        <IconChevronLeft size={20} />
      </Button>
      <Button
        variant="default"
        px="sm"
        aria-label={by === "手" ? "1手進む" : "次の判断"}
        disabled={last}
        onClick={() => onStep(1)}
      >
        <IconChevronRight size={20} />
      </Button>
      {typeof next?.go === "string" ? (
        <Button component={Link} href={next.go}>
          {next.label}
        </Button>
      ) : (
        <Button disabled={!next} onClick={next?.go}>
          {next?.label ?? "最後です"}
        </Button>
      )}
    </div>
  );
}
