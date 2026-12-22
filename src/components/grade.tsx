// How a decision was graded. The one place colour is used besides the suits.
import type { CSSProperties } from "react";
import { Badge, Progress } from "@mantine/core";
import type { Grade } from "../lib/review/grade";
import { GRADES } from "../lib/review/grade";
import { GRADE_LABEL, GRADE_MARK } from "../lib/review/words";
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
export const gradeColor = (
  grade: Grade,
  role: "filled" | "contrast" | "light" | "light-color" = "filled",
) => `var(--mantine-color-${PALETTE[grade]}-${role})`;

const vars = (v: Record<`--${string}`, string>): CSSProperties => v;

export function GradeMark({ grade, size = 20 }: { grade: Grade; size?: number }) {
  return (
    <span
      className={classes.mark}
      role="img"
      aria-label={GRADE_LABEL[grade]}
      title={GRADE_LABEL[grade]}
      style={vars({
        "--size": `${size}px`,
        "--mark": gradeColor(grade),
        "--on": gradeColor(grade, "contrast"),
      })}
    >
      {GRADE_MARK[grade]}
    </span>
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
