// Which tournaments to export: a date range plus the tournament list's filters.
// Shared by the export route (selection) and the import page (live count). No DB imports.

import type { Filter, FilterRow } from "./filters";
import { EVERY, matchesFilter, readFilter } from "./filters";

export interface ExportFilter {
  /** YYYY-MM-DD, inclusive; "" leaves that end open. */
  from: string;
  to: string;
  filter: Filter;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function readExportFilter(get: (key: string) => string | undefined): ExportFilter {
  const day = (key: string) => {
    const v = get(key);
    return v !== undefined && DAY.test(v) ? v : "";
  };
  return { from: day("from"), to: day("to"), filter: readFilter(get, EVERY) };
}

export function matchesExport(r: FilterRow & { date: string }, f: ExportFilter): boolean {
  return (!f.from || r.date >= f.from) && (!f.to || r.date <= f.to) && matchesFilter(r, f.filter);
}
