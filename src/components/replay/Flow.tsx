// How the user's side stood through the play, as the odds saw it at each of the user's cards.
import { Text } from "@mantine/core";
import type { Grade } from "../../lib/review/grade";
import { DOUBTFUL_GRADES, gradeOfCard } from "../../lib/review/grade";
import type { DecisionKey, Review } from "../../lib/review/prompt";
import { GRADE_LABEL, percent } from "../../lib/review/words";
import type { Unit } from "../../lib/score";
import { gradeColor } from "../grade";

interface Point {
  key: DecisionKey;
  trick: number;
  grade: Grade;
  /** With the best card and with the card played. */
  best: number;
  played: number;
}
interface Levels {
  what: string;
  points: Array<Point>;
  range: [number, number];
  text: (v: number) => string;
}

/**
 * The chance of making (or defeating) the contract; at matchpoints, and when the contract was
 * never in doubt, the expected tricks. Null for reviews that kept no such numbers.
 */
export function levelsOf(play: Review["play"], declaring: boolean, unit: Unit): Levels | null {
  const chances = play.flatMap((p) => (p.chance ? [p.chance.best, p.chance.played] : []));
  const decided = chances.every((v) => v <= 0.02) || chances.every((v) => v >= 0.98);
  const byTricks = (unit === "mp" || decided) && play.every((p) => p.tricks);
  const points = play.flatMap((p): Array<Point> => {
    const v = byTricks ? p.tricks : p.chance;
    return v ? [{ key: `card:${p.card}`, trick: p.trick, grade: gradeOfCard(p), ...v }] : [];
  });
  if (points.length < 2) {
    return null;
  }
  const values = points.flatMap((p) => [p.best, p.played]);
  const lo = byTricks ? Math.floor(Math.min(...values)) : 0;
  return {
    what: byTricks ? "期待トリック" : declaring ? "メイク率" : "ダウン率",
    points,
    range: [lo, byTricks ? Math.max(lo + 1, Math.ceil(Math.max(...values))) : 1],
    text: byTricks ? (v) => v.toFixed(1) : percent,
  };
}

const W = 340;
const H = 120;
const LEFT = 32;
const TOP = 8;
const BOTTOM = 20;

export function Flow({ levels, onGo }: { levels: Levels; onGo: (key: DecisionKey) => void }) {
  const { points, range, text } = levels;
  const [lo, hi] = range;
  const x = (i: number) => LEFT + ((W - LEFT - 8) * i) / (points.length - 1);
  const y = (v: number) => TOP + (H - TOP - BOTTOM) * (1 - (v - lo) / (hi - lo));
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={levels.what}>
        {[lo, hi].map((v) => (
          <g key={v}>
            <line
              x1={LEFT}
              x2={W - 8}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--mantine-color-default-border)"
            />
            <text
              x={LEFT - 5}
              y={y(v) + 3}
              textAnchor="end"
              fontSize={10}
              fill="var(--mantine-color-dimmed)"
            >
              {text(v)}
            </text>
          </g>
        ))}
        <path
          d={points
            .map((p, i) => `${i === 0 ? "M" : "L"}${x(i)} ${y(p.best)}L${x(i)} ${y(p.played)}`)
            .join("")}
          fill="none"
          stroke="var(--mantine-color-dimmed)"
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
        {points.map((p, i) => {
          const doubtful = DOUBTFUL_GRADES.includes(p.grade);
          const color = doubtful ? gradeColor(p.grade) : "var(--mantine-color-dimmed)";
          return (
            <g key={p.key} onClick={() => onGo(p.key)} style={{ cursor: "pointer" }}>
              <title>
                {`${p.trick}トリック目・${GRADE_LABEL[p.grade]}: ${text(p.best)} → ${text(p.played)}`}
              </title>
              {doubtful && (
                <line
                  x1={x(i)}
                  x2={x(i)}
                  y1={y(p.best)}
                  y2={y(p.played)}
                  stroke={color}
                  strokeWidth={3}
                  strokeLinecap="round"
                />
              )}
              <circle cx={x(i)} cy={y(p.played)} r={doubtful ? 4 : 2.5} fill={color} />
              <circle cx={x(i)} cy={y(p.played)} r={9} fill="transparent" />
              {points.findIndex((q) => q.trick === p.trick) === i && (
                <text
                  x={x(i)}
                  y={H - 5}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--mantine-color-dimmed)"
                >
                  {p.trick}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <Text fz="xs" c="dimmed">
        横軸はトリック。色の付いた下がりが、そのカードで失った分です。
      </Text>
    </>
  );
}
