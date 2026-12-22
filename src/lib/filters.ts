// Tournament filters, each a single choice. Shared by the loaders (filtering) and the pages
// (labels, links). No DB imports.

export interface FilterRow {
  family: string;
  kind: string | null;
  scoring: string;
  allPlayed: boolean;
}

export interface FilterOption {
  value: string;
  label: string;
  test: (r: FilterRow) => boolean;
}

export interface FilterDef {
  key: "type" | "boards" | "scoring";
  label: string;
  options: Array<FilterOption>;
}

const all: FilterOption = { value: "all", label: "すべて", test: () => true };

export const FILTERS: Array<FilterDef> = [
  {
    key: "type",
    label: "種類",
    options: [
      all,
      { value: "daily", label: "Daily", test: (r) => r.family === "DAILY" },
      { value: "series", label: "Series", test: (r) => r.family === "SERIES" },
      { value: "bp", label: "BP", test: (r) => r.family === "BP_CIRCUIT" },
    ],
  },
  {
    key: "boards",
    label: "プレイ",
    options: [
      all,
      { value: "played", label: "完了", test: (r) => r.allPlayed },
      { value: "partial", label: "途中", test: (r) => !r.allPlayed },
    ],
  },
  {
    key: "scoring",
    label: "得点方式",
    options: [
      all,
      { value: "mp", label: "MP", test: (r) => r.scoring === "MP" },
      { value: "imp", label: "IMP", test: (r) => r.scoring === "IMP" },
    ],
  },
];

export type Filter = Record<FilterDef["key"], string>;

/** Leaves nothing out: what an export starts from. */
export const EVERY: Filter = { type: "all", boards: "all", scoring: "all" };
/** What the list of tournaments starts from: those whose boards have all been played. */
export const LISTED: Filter = { ...EVERY, boards: "played" };

/** The filters of a query; one that is missing or unknown is as in `start`. */
export function readFilter(get: (key: string) => string | undefined, start: Filter): Filter {
  const pick = (key: FilterDef["key"]) => {
    const v = get(key);
    const def = FILTERS.find((f) => f.key === key);
    return v !== undefined && def?.options.some((o) => o.value === v) ? v : start[key];
  };
  return { type: pick("type"), boards: pick("boards"), scoring: pick("scoring") };
}

export function matchesFilter(r: FilterRow, filter: Filter): boolean {
  return FILTERS.every((f) => f.options.find((o) => o.value === filter[f.key])?.test(r) ?? true);
}

/** Query for the list with one filter changed. What the list starts from is left out. */
export function filterQuery(
  filter: Filter,
  key: FilterDef["key"],
  value: string,
): Record<string, string> {
  const next = { ...filter, [key]: value };
  return Object.fromEntries(
    FILTERS.flatMap((f) => (next[f.key] === LISTED[f.key] ? [] : [[f.key, next[f.key]]])),
  );
}
