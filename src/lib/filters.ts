// Tournament list filters: one chip per filter, each chip opens a sheet with single-choice options.
// Shared by the loader (filtering, counts) and the page (labels, links). No DB imports.

export interface FilterRow {
  family: string;
  kind: string | null;
  scoring: string;
  allPlayed: boolean;
}

export interface FilterOption {
  value: string;
  label: string;
  icon?: "calendar" | "series" | "bp" | "check" | "dashed";
  test: (r: FilterRow) => boolean;
}

export interface FilterDef {
  key: "type" | "boards" | "scoring";
  label: string;
  options: Array<FilterOption>;
}

const all: FilterOption = { value: "all", label: "All", test: () => true };

export const FILTERS: Array<FilterDef> = [
  {
    key: "type",
    label: "Type",
    options: [
      all,
      { value: "daily", label: "Daily", icon: "calendar", test: (r) => r.family === "DAILY" },
      { value: "series", label: "Series", icon: "series", test: (r) => r.family === "SERIES" },
      { value: "bp", label: "BP Circuit", icon: "bp", test: (r) => r.family === "BP_CIRCUIT" },
    ],
  },
  {
    key: "boards",
    label: "Boards",
    options: [
      all,
      { value: "played", label: "All boards played", icon: "check", test: (r) => r.allPlayed },
      { value: "partial", label: "Not all played", icon: "dashed", test: (r) => !r.allPlayed },
    ],
  },
  {
    key: "scoring",
    label: "Scoring",
    options: [
      all,
      { value: "mp", label: "MP", test: (r) => r.scoring === "MP" },
      { value: "imp", label: "IMP", test: (r) => r.scoring === "IMP" },
    ],
  },
];

export type Filter = Record<FilterDef["key"], string>;

export function readFilter(get: (key: string) => string | undefined): Filter {
  const pick = (key: FilterDef["key"]) => {
    const v = get(key);
    const def = FILTERS.find((f) => f.key === key);
    return v !== undefined && def?.options.some((o) => o.value === v) ? v : "all";
  };
  return { type: pick("type"), boards: pick("boards"), scoring: pick("scoring") };
}

export function matchesFilter(r: FilterRow, filter: Filter): boolean {
  return FILTERS.every((f) => f.options.find((o) => o.value === filter[f.key])?.test(r) ?? true);
}

/** Query for the list with one filter changed. Default values are left out. */
export function filterQuery(
  filter: Filter,
  key: FilterDef["key"],
  value: string,
): Record<string, string> {
  const next = { ...filter, [key]: value };
  return Object.fromEntries(
    FILTERS.flatMap((f) => (next[f.key] === "all" ? [] : [[f.key, next[f.key]]])),
  );
}
