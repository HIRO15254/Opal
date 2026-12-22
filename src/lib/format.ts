// Display helpers shared by pages. No DB imports.

export type ScoringKind = "MP" | "IMP" | "RAW";

export const toScoring = (v: string): ScoringKind => (v === "MP" || v === "IMP" ? v : "RAW");

const minus = (n: number) => (n < 0 ? `−${-n}` : `${n}`);
const plus = (n: number) => (n > 0 ? `+${n}` : minus(n));
const round1 = (v: number) => Math.round(v * 10) / 10;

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

/**
 * Where a board's result lies between the worst and the best, 0 to 1 with an average one in the
 * middle: MP% as it is, IMPs up to ±10. Null when it says nothing (points, or no result).
 */
export function standing(scoring: ScoringKind, v: number | null): number | null {
  if (v === null || scoring === "RAW") {
    return null;
  }
  const x = scoring === "MP" ? v / 100 : (v + 10) / 20;
  return Math.min(1, Math.max(0, x));
}

export const rawText = (v: number | null) => (v === null ? "" : plus(v));

export function rankText(rank: number | null, of: number | null): string {
  if (rank === null) {
    return "";
  }
  const place = `${rank.toLocaleString("en-US")}位`;
  return of ? `${place} / ${of.toLocaleString("en-US")}人` : place;
}

/** "2025-09-04" → "9月4日". Same result on server and browser. */
export function dayText(d: string): string {
  const [, m, day] = d.split("-").map(Number);
  return `${m}月${day}日`;
}

/** "2025-09-04" → "9/4", where the year and the month are clear. */
export function shortDay(d: string): string {
  const [, m, day] = d.split("-").map(Number);
  return `${m}/${day}`;
}

/** "2025-09-04" → "2025年9月". */
export function monthText(d: string): string {
  const [y, m] = d.split("-").map(Number);
  return `${y}年${m}月`;
}

const FAMILY = new Map([
  ["DAILY", "Daily"],
  ["SERIES", "Series"],
  ["BP_CIRCUIT", "BP Circuit"],
]);
export const familyText = (family: string, kind: string | null) =>
  `${FAMILY.get(family) ?? "トーナメント"}${kind === "KNOCKOUT" ? "・ノックアウト" : ""}`;

/** Name shown for a tournament: Daily and Series get Funbridge's naming, others keep the event name. */
export function tournamentName(t: {
  family: string;
  name: string;
  region: string | null;
  level: string | null;
}) {
  if (t.family === "DAILY") {
    const r = (t.region ?? t.name).toLowerCase();
    return `Daily ${r.charAt(0).toUpperCase()}${r.slice(1)}`;
  }
  if (t.family === "SERIES") {
    return `Series ${t.level ?? ""}`.trim();
  }
  return t.name;
}
