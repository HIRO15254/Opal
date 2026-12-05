// Display helpers shared by pages. No DB imports.
import { ordinal } from "./bridge";

export type ScoringKind = "MP" | "IMP" | "RAW";

export const toScoring = (v: string): ScoringKind => (v === "MP" || v === "IMP" ? v : "RAW");

const POS = "var(--mantine-color-green-text)";
const NEG = "var(--mantine-color-red-text)";
const MID = "var(--mantine-color-dimmed)";

const mix = (end: string, k: number) =>
  `color-mix(in oklab, ${end} ${Math.round(k * 100)}%, ${MID})`;

/** MP%: 50% is neutral, fully red at 30% or below, fully green at 70% or above. */
export function pctColor(p: number): string {
  const k = Math.min(1, Math.abs(p - 50) / 20);
  return mix(p >= 50 ? POS : NEG, k);
}

/** IMP: 0 is neutral, full colour at ±full. */
export function impColor(x: number, full = 6): string {
  const k = Math.min(1, Math.abs(x) / full);
  return mix(x >= 0 ? POS : NEG, k);
}

export function scoreColor(scoring: ScoringKind, v: number | null, boards = 1): string | undefined {
  if (v === null) {
    return undefined;
  }
  if (scoring === "MP") {
    return pctColor(v);
  }
  if (scoring === "IMP") {
    return impColor(v / Math.max(1, boards), 3);
  }
  return undefined;
}

const minus = (n: number) => (n < 0 ? `−${-n}` : `${n}`);
const plus = (n: number) => (n > 0 ? `+${n}` : minus(n));

/** Tournament or board score as shown: "52.5%", "−18 IMP", "+3". */
export function scoreText(scoring: ScoringKind, v: number | null, withUnit = true): string {
  if (v === null) {
    return "—";
  }
  if (scoring === "MP") {
    return `${v.toFixed(1)}%`;
  }
  if (scoring === "IMP") {
    return withUnit ? `${plus(round1(v))} IMP` : plus(round1(v));
  }
  return plus(v);
}

const round1 = (v: number) => Math.round(v * 10) / 10;

export const rawText = (v: number | null) => (v === null ? "" : plus(v));

export function rankText(rank: number | null, of: number | null): string {
  if (rank === null) {
    return "";
  }
  return of ? `${ordinal(rank)} / ${of.toLocaleString("en-US")}` : ordinal(rank);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2025-09-04" → "Sep 4" (with the year when it is not `thisYear`). Same result on server and browser. */
export function dateText(d: string, thisYear?: number): string {
  const [y, m, day] = d.split("-").map(Number);
  const md = `${MONTHS[(m ?? 1) - 1]} ${day}`;
  return thisYear && y === thisYear ? md : `${y} ${md}`;
}

/** Name shown for a tournament: Daily and Series get Funbridge's naming, others keep the event name. */
export function tournamentName(t: {
  family: string;
  name: string;
  region: string | null;
  level: string | null;
}) {
  if (t.family === "DAILY") {
    const r = (t.region ?? t.name).toLowerCase();
    return `Daily · ${r.charAt(0).toUpperCase()}${r.slice(1)}`;
  }
  if (t.family === "SERIES") {
    return `Series ${t.level ?? ""}`.trim();
  }
  return t.name;
}
