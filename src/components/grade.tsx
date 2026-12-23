// How a decision was graded. The one place colour is used besides the suits.
import type { CSSProperties, ReactNode } from "react";
import { Badge, Progress } from "@mantine/core";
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
export const gradeColor = (
  grade: Grade,
  role: "filled" | "contrast" | "light" | "light-color" = "filled",
) => `var(--mantine-color-${PALETTE[grade]}-${role})`;

const vars = (v: Record<`--${string}`, string>): CSSProperties => v;

// A question and an exclamation mark, each around (0, 0).
const ASKS = "M-2.8-2.7a2.8 2.8 0 1 1 4.4 2.3C.5.4 0 1 0 2.1M0 5.5V5.51";
const TELLS = "M0-5.5V1.9M0 5.5V5.51";
const pair = (left: [string, number], right: [string, number]) => (
  <>
    {[left, right].map(([d, x], i) => (
      <path key={i} d={d} transform={`translate(${12 + x} 12) scale(0.86)`} />
    ))}
  </>
);
const alone = (d: string) => <path d={d} transform="translate(12 12)" />;

/**
 * The annotation marks of bridge and chess columns: ! ★ ✓ ≈ ?! ? ??. Drawn around the middle of a
 * box of 24, for as text each font puts them elsewhere.
 */
const MARK: Record<Grade, ReactNode> = {
  good: alone(TELLS),
  best: (
    <path
      d="M12 5.5 14 9.55 18.47 10.2 15.23 13.35 16 17.8 12 15.7 8 17.8 8.77 13.35 5.53 10.2 10 9.55Z"
      fill="currentColor"
      strokeWidth={1.4}
    />
  ),
  fine: <path d="M6.6 12.2 10.2 15.8 17.4 8.2" />,
  close: (
    <path d="M6.5 9.6C8.3 7.8 10.2 7.8 12 9.6S15.7 11.4 17.5 9.6M6.5 14.4C8.3 12.6 10.2 12.6 12 14.4S15.7 16.2 17.5 14.4" />
  ),
  questionable: pair([ASKS, -1.75], [TELLS, 4]),
  mistake: alone(ASKS),
  blunder: pair([ASKS, -4], [ASKS, 4]),
};

export function GradeMark({ grade, size = 20 }: { grade: Grade; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={classes.mark}
      role="img"
      aria-label={GRADE_LABEL[grade]}
      style={vars({ "--mark": gradeColor(grade), "--on": gradeColor(grade, "contrast") })}
    >
      <title>{GRADE_LABEL[grade]}</title>
      <circle cx={12} cy={12} r={12} />
      <g>{MARK[grade]}</g>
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
