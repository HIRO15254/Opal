import { Group, Text } from "@mantine/core";
import { Link } from "@void/react";
import type { ScoringKind } from "../lib/format";
import { scoreText, standing } from "../lib/format";
import type { Grade } from "../lib/review/grade";
import type { BoardMark } from "../lib/review/journal";
import { GRADE_LABEL } from "../lib/review/words";
import { boardHref, tint, worstOf } from "./BoardStrip";
import classes from "./Luck.module.css";

const LANES: Array<Grade> = ["best", "questionable", "mistake", "blunder"];
// A board is 34px across; this share of the narrowest lane keeps two from covering each other.
const APART = 0.18;
const LINE = 40;

/** Puts boards with much the same result on lines under one another. */
function stack(boards: Array<{ board: BoardMark; x: number }>) {
  const lines: Array<number> = [];
  return [...boards]
    .sort((a, b) => a.x - b.x)
    .map(({ board, x }) => {
      const free = lines.findIndex((last) => x - last >= APART);
      const line = free < 0 ? lines.length : free;
      lines[line] = x;
      return { board, x, line };
    });
}

/**
 * Every board reviewed, set out by what the review thought of the decisions and by the result:
 * a good result low down was luck, a poor one at the top was not the user's doing.
 */
export function Luck({ boards, scoring }: { boards: Array<BoardMark>; scoring: ScoringKind }) {
  const placed = boards.flatMap((board) => {
    const x = standing(scoring, board.score);
    return board.review && x !== null ? [{ board, x, lane: worstOf(board.review) }] : [];
  });
  return (
    <div>
      <Group justify="space-between" pl={92} pb={6} fz="xs" c="dimmed">
        <span>結果が悪い</span>
        <span>平均</span>
        <span>結果が良い</span>
      </Group>
      {LANES.map((lane) => {
        const row = stack(placed.filter((p) => p.lane === lane));
        const lines = Math.max(1, ...row.map((p) => p.line + 1));
        return (
          <div key={lane} className={classes.lane}>
            <Text fz="sm" c="dimmed">
              {lane === "best" ? "疑問なし" : GRADE_LABEL[lane]}
            </Text>
            <div className={classes.field} style={{ height: lines * LINE + 6 }}>
              {row.map(({ board: b, x, line }) => (
                <Link
                  key={b.id}
                  href={boardHref(b.id)}
                  className={classes.board}
                  data-graded
                  style={{
                    ...tint(lane),
                    left: `calc(18px + (100% - 36px) * ${x.toFixed(4)})`,
                    top: line * LINE + LINE / 2 + 3,
                  }}
                  aria-label={`ボード${b.boardNo}、${scoreText(scoring, b.score)}`}
                  title={`ボード${b.boardNo}: ${scoreText(scoring, b.score)}`}
                >
                  {b.boardNo}
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
