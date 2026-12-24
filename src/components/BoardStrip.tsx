import { Group } from "@mantine/core";
import { Link } from "@void/react";
import type { CSSProperties } from "react";
import { routeUrl } from "void/routes";
import type { ScoringKind } from "../lib/format";
import { scoreText } from "../lib/format";
import type { View } from "../lib/replay";
import type { Grade, Tally } from "../lib/review/grade";
import type { BoardMark } from "../lib/review/journal";
import { GRADE_LABEL } from "../lib/review/words";
import classes from "./BoardStrip.module.css";
import { gradeColor } from "./grade";

/** The worst that was found; "best" when it found nothing to doubt. */
const worstOf = (t: Tally): Grade =>
  t.blunder > 0
    ? "blunder"
    : t.mistake > 0
      ? "mistake"
      : t.questionable > 0
        ? "questionable"
        : "best";

/** A board opens to its review, unless told otherwise. */
export const boardHref = (id: number, at: string | null = null, view: View = "review") =>
  routeUrl("/boards/[id]", {
    params: { id: String(id) },
    query: { at, view: view === "replay" ? view : null },
  });

/** Sets the colours of a board: --at in full, --at-light with --at-text on it. */
const tint = (grade: Grade | null): CSSProperties & Record<`--${string}`, string> =>
  grade
    ? {
        "--at": gradeColor(grade),
        "--at-light": gradeColor(grade, "light"),
        "--at-text": gradeColor(grade, "light-color"),
      }
    : {};

/** The boards of a session side by side, each leading to its replay. */
export function BoardStrip({
  boards,
  scoring,
  current,
  view,
}: {
  boards: Array<BoardMark>;
  scoring: ScoringKind;
  /** The board on screen. */
  current?: number;
  /** What the others are opened for. */
  view?: View;
}) {
  return (
    <Group gap={3}>
      {boards.map((b, i) => {
        const worst = b.review && worstOf(b.review);
        const text = [
          `ボード${b.boardNo}`,
          b.played ? scoreText(scoring, b.score) : "未プレイ",
          worst ? `最も悪い判断: ${GRADE_LABEL[worst]}` : b.played && "未計算",
        ]
          .filter(Boolean)
          .join("、");
        return (
          <Link
            key={b.id}
            href={boardHref(b.id, null, view)}
            className={classes.cell}
            data-played={b.played}
            data-round={(i > 0 && b.round !== boards[i - 1].round) || undefined}
            data-graded={worst ? true : undefined}
            aria-current={b.id === current ? "page" : undefined}
            aria-label={text}
            title={text}
            style={tint(worst)}
          >
            {b.boardNo}
          </Link>
        );
      })}
    </Group>
  );
}
