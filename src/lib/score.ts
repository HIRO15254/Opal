// Duplicate bridge scoring, and how a result does against another table's on the same deal at
// each form of scoring. Pure; no DB imports.
import type { Contract, Seat } from "./bridge";
import { sameSide } from "./bridge";

/**
 * What a loss is counted in. `imp`: IMPs given up on average. `pct`: the share of the matchpoints
 * given up against a field. `mp`: the share of deals a choice does worse on less the share it does
 * better on, as at one other table, in reviews written before there was a field. `tricks`: expected tricks, as the oldest reviews counted.
 */
export type Unit = "imp" | "mp" | "pct" | "tricks";
/** How a board is scored. */
export type Scored = "imp" | "mp";
/** What calls and cards are compared in now (review/field.ts). */
export type Counted = "imp" | "pct";
export const COUNTED_IN: Record<Scored, Counted> = { imp: "imp", mp: "pct" };

/** A difference in a unit as text: "1.20 IMP", "6.4%", "12%" of the deals, "0.30" tricks. */
export function amountText(x: number, unit: Unit): string {
  switch (unit) {
    case "imp": {
      return `${x.toFixed(2)} IMP`;
    }
    case "pct": {
      return `${(x * 100).toFixed(1)}%`;
    }
    case "mp": {
      return `${Math.round(x * 100)}%`;
    }
    default: {
      return x.toFixed(2);
    }
  }
}

/** The unit a tournament's scoring is judged in; total points are judged like IMPs. */
export const unitOf = (scoring: string): Scored => (scoring === "MP" ? "mp" : "imp");

/** Whether a seat's side is vulnerable, from PBN's None | NS | EW | All. */
export const isVulnerable = (vulnerable: string, seat: Seat) =>
  vulnerable === "All" ||
  vulnerable === "Both" ||
  vulnerable === (sameSide(seat, "N") ? "NS" : "EW");

/** Declarer's score for a contract in which declarer took `tricks`. */
export function contractScore(c: Contract, vulnerable: boolean, tricks: number): number {
  const over = tricks - (c.level + 6);
  const times = c.doubled === "XX" ? 4 : c.doubled === "X" ? 2 : 1;
  if (over < 0) {
    const down = -over;
    if (times === 1) {
      return -down * (vulnerable ? 100 : 50);
    }
    // Doubled: 100, 300, 500 and then 300 a trick; vulnerable 200 and then 300 a trick.
    const doubled = vulnerable ? 300 * down - 100 : down <= 3 ? 200 * down - 100 : 300 * down - 400;
    return (-doubled * times) / 2;
  }
  const per = c.strain === "C" || c.strain === "D" ? 20 : 30;
  const below = (c.level * per + (c.strain === "NT" ? 10 : 0)) * times;
  const game = below >= 100 ? (vulnerable ? 500 : 300) : 50;
  const slam =
    c.level === 7 ? (vulnerable ? 1500 : 1000) : c.level === 6 ? (vulnerable ? 750 : 500) : 0;
  const insult = times === 1 ? 0 : 25 * times;
  const overtrick = times === 1 ? per : (vulnerable ? 100 : 50) * times;
  return below + game + slam + insult + over * overtrick;
}

const IMP_STEPS = [
  20, 50, 90, 130, 170, 220, 270, 320, 370, 430, 500, 600, 750, 900, 1100, 1300, 1500, 1750, 2000,
  2250, 2500, 3000, 3500, 4000,
];

/** A difference in points as IMPs, with its sign. */
export function imps(diff: number): number {
  const n = IMP_STEPS.filter((step) => Math.abs(diff) >= step).length;
  return diff < 0 ? -n : n;
}

/** How `mine` does against `theirs` on the same deal: IMPs won, or +1, 0, -1 at matchpoints. */
export const against = (unit: Scored, mine: number, theirs: number) =>
  unit === "mp" ? Math.sign(mine - theirs) : imps(mine - theirs);
