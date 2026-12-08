// Data a generated view can read (json-render state). No DB imports: pages read this too.
import type { TournamentRow } from "../tournament-list";
import { scoreText, toScoring, tournamentName } from "../format";

export interface GenuiTournament extends TournamentRow {
  title: string;
  scoreLabel: string;
  /** YYYY-MM */
  month: string;
}

export interface GenuiSummary {
  tournamentCount: number;
  boardCount: number;
  mpCount: number;
  /** Mean MP % over MP tournaments, 1 decimal. */
  mpAverage: number | null;
  impCount: number;
  /** Σ IMP / Σ boards over IMP tournaments, 2 decimals. */
  impPerBoard: number | null;
  firstDate: string | null;
  lastDate: string | null;
}

export interface GenuiMonth {
  month: string;
  tournaments: number;
  boards: number;
  mpAverage: number | null;
  impPerBoard: number | null;
}

// A type alias (not an interface) so it is assignable to json-render's Record<string, unknown> state.
export type GenuiState = {
  tournaments: Array<GenuiTournament>;
  summary: GenuiSummary;
  monthly: Array<GenuiMonth>;
  /** SegmentedControl values bound with $bindState. */
  ui: Record<string, string>;
};

export const STATE_ROOTS = ["/tournaments", "/summary", "/monthly", "/ui"] as const;

const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;

function aggregate(rows: Array<TournamentRow>) {
  const mp = rows.filter((r) => r.scoring === "MP" && r.score !== null);
  const imp = rows.filter((r) => r.scoring === "IMP" && r.score !== null);
  const impBoards = imp.reduce((s, r) => s + r.boardCount, 0);
  return {
    boards: rows.reduce((s, r) => s + r.boardCount, 0),
    mpCount: rows.filter((r) => r.scoring === "MP").length,
    impCount: rows.filter((r) => r.scoring === "IMP").length,
    mpAverage: mp.length ? round(mp.reduce((s, r) => s + (r.score ?? 0), 0) / mp.length, 1) : null,
    impPerBoard: impBoards
      ? round(imp.reduce((s, r) => s + (r.score ?? 0), 0) / impBoards, 2)
      : null,
  };
}

/** `rows` newest first, as listTournaments returns them. */
export function buildGenuiState(rows: Array<TournamentRow>): GenuiState {
  const tournaments = rows.map((r) => ({
    ...r,
    title: tournamentName(r),
    scoreLabel: scoreText(toScoring(r.scoring), r.score),
    month: r.date.slice(0, 7),
  }));
  const all = aggregate(rows);
  const dates = rows.map((r) => r.date).sort();
  const byMonth = new Map<string, Array<TournamentRow>>();
  for (const t of tournaments) {
    byMonth.set(t.month, [...(byMonth.get(t.month) ?? []), t]);
  }
  const monthly = [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, list]) => {
      const a = aggregate(list);
      return {
        month,
        tournaments: list.length,
        boards: a.boards,
        mpAverage: a.mpAverage,
        impPerBoard: a.impPerBoard,
      };
    });
  return {
    tournaments,
    summary: {
      tournamentCount: rows.length,
      boardCount: all.boards,
      mpCount: all.mpCount,
      mpAverage: all.mpAverage,
      impCount: all.impCount,
      impPerBoard: all.impPerBoard,
      firstDate: dates[0] ?? null,
      lastDate: dates.at(-1) ?? null,
    },
    monthly,
    ui: {},
  };
}

const SAMPLE_ROW = {
  family: "DAILY",
  kind: null,
  allPlayed: true,
  level: null,
  region: "europe",
  coefficient: null,
  lastMatch: null,
};

/** Fictional data for validating specs without a user. */
export const SAMPLE_STATE: GenuiState = buildGenuiState([
  {
    ...SAMPLE_ROW,
    id: 2,
    name: "Daily Europe",
    date: "2025-02-03",
    scoring: "IMP",
    boardCount: 12,
    participantCount: 900,
    rank: 120,
    score: 14,
  },
  {
    ...SAMPLE_ROW,
    id: 1,
    name: "Daily Europe",
    date: "2025-01-15",
    scoring: "MP",
    boardCount: 16,
    participantCount: 1200,
    rank: 300,
    score: 54.2,
  },
]);

export const DATA_DOC = `DATA (read-only state, provided by the app at runtime):
Opal is an app for reviewing Funbridge bridge tournaments. MP = matchpoints (score is a percentage), IMP = international match points (score is a total).
The data always belongs to the user viewing the page. Never emit patches for /state and never invent sample data.
- /tournaments: array, newest first. Fields: id (number), title (display name), name, date (YYYY-MM-DD), month (YYYY-MM), family ("DAILY"|"SERIES"|"BP_CIRCUIT"|"OTHER"), kind (null|"FEDERAL"|"KNOCKOUT"), scoring ("MP"|"IMP"|"RAW"), score (number|null; MP %, IMP total), scoreLabel (formatted score, e.g. "54.2%", "+14 IMP"), rank (number|null), participantCount (number|null), boardCount, allPlayed (boolean), level, region, coefficient.
- /summary: { tournamentCount, boardCount, mpCount, mpAverage (MP %, 1 decimal, or null), impCount, impPerBoard (IMP per board, 2 decimals, or null), firstDate, lastDate }.
- /monthly: array, oldest month first: { month (YYYY-MM), tournaments, boards, mpAverage (or null), impPerBoard (or null) }.
- /ui/<name>: free UI state for this page (e.g. the selected SegmentedControl value). Unset at first. This is the only writable path.`;
