// How a decision was graded. The one place colour is used besides the suits.
import type { CSSProperties } from "react";
import { Badge, Progress } from "@mantine/core";
import type { Icon } from "@tabler/icons-react";
import {
  IconCheck,
  IconExclamationMark,
  IconQuestionMark,
  IconStarFilled,
  IconTilde,
  IconX,
} from "@tabler/icons-react";
import type { Grade } from "../lib/review/grade";
import { GRADES } from "../lib/review/grade";
import { GRADE_LABEL } from "../lib/review/words";
import classes from "./grade.module.css";

/** One palette a grade, from green to red by way of gray. */
const PALETTE: Record<Grade, string> = {
  good: "teal",
  best: "green",
  fine: "lime",
  close: "gray",
  questionable: "yellow",
  mistake: "orange",
  blunder: "red",
};

/** A grade's colour in one of Mantine's roles (styles.css). */
export const gradeColor = (grade: Grade, role: "filled" | "light" | "light-color" = "filled") =>
  `var(--mantine-color-${PALETTE[grade]}-${role})`;

const vars = (v: Record<`--${string}`, string>): CSSProperties => v;

/** The icon of each grade, its size on a disc 24 wide, and where it stands twice, how far apart. */
const MARK: Record<Grade, [icon: Icon, size: number, apart?: number]> = {
  good: [IconExclamationMark, 17],
  best: [IconStarFilled, 14],
  fine: [IconCheck, 16],
  close: [IconTilde, 17],
  questionable: [IconQuestionMark, 17],
  mistake: [IconX, 17],
  blunder: [IconQuestionMark, 15, 7.2],
};

export function GradeMark({ grade, size = 20 }: { grade: Grade; size?: number }) {
  const [Mark, width, apart] = MARK[grade];
  const at = 12 - width / 2;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={classes.mark}
      role="img"
      aria-label={GRADE_LABEL[grade]}
      style={vars({ "--mark": gradeColor(grade) })}
    >
      <title>{GRADE_LABEL[grade]}</title>
      <circle cx={12} cy={12} r={12} />
      {(apart ? [-apart / 2, apart / 2] : [0]).map((dx) => (
        <Mark key={dx} x={at + dx} y={at} size={width} stroke={2.8} />
      ))}
    </svg>
  );
}

export function GradeBadge({
  grade,
  count,
  size = "lg",
}: {
  grade: Grade;
  count?: number;
  size?: "md" | "lg";
}) {
  return (
    <Badge color={PALETTE[grade]} variant="light" size={size} fz={12} tt="none" fw={600}>
      {GRADE_LABEL[grade]}
      {count === undefined ? "" : ` ${count}`}
    </Badge>
  );
}

/** The share of each grade, worst first. */
export function GradeBar({
  grades,
  label,
}: {
  grades: Partial<Record<Grade, number>>;
  label: string;
}) {
  const total = GRADES.reduce((n, g) => n + (grades[g] ?? 0), 0);
  return (
    <Progress.Root size={6} aria-label={label}>
      {[...GRADES].reverse().flatMap((g) => {
        const n = grades[g] ?? 0;
        return n > 0
          ? [
              <Progress.Section
                key={g}
                value={(n / total) * 100}
                color={gradeColor(g)}
                aria-label={`${GRADE_LABEL[g]} ${n}`}
              />,
            ]
          : [];
      })}
    </Progress.Root>
  );
}
