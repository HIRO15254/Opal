// Tournaments as the player knows them. Some events of the BP Circuit are played in parts:
// qualifiers and then finals, each of which can be several tournaments. Funbridge keeps every part
// as a tournament of its own, and the exporter names the event and the stage it belongs to. (A
// knockout is one tournament with rounds in it.) Pure; no DB imports.
import type { Filter, FilterRow } from "./filters";
import { matchesFilter } from "./filters";

export interface Part {
  /** The event it is a part of. */
  parentSourceId: string | null;
  /** QUALIFIER | FINAL; null when the event has no stages or the exporter did not know them. */
  stage: string | null;
  playedAt: string | null;
  date: string;
}

/** The parts of an event in the order they were played; one part unless it has several. */
export type EventOf<T> = [T, ...Array<T>];

/** Compares parts: the finals after the qualifiers, and each stage in the order it was played. */
export function byStage(a: Part, b: Part): number {
  const finals = Number(a.stage === "FINAL") - Number(b.stage === "FINAL");
  return finals || (a.playedAt ?? a.date).localeCompare(b.playedAt ?? b.date);
}

/** Tournaments listed newest first, the parts of an event together where its latest one stands. */
export function groupEvents<T extends Part>(rows: Array<T>): Array<EventOf<T>> {
  const events: Array<EventOf<T>> = [];
  const byParent = new Map<string, EventOf<T>>();
  for (const row of rows) {
    const known = row.parentSourceId && byParent.get(row.parentSourceId);
    if (known) {
      known.push(row);
      continue;
    }
    const event: EventOf<T> = [row];
    events.push(event);
    if (row.parentSourceId) {
      byParent.set(row.parentSourceId, event);
    }
  }
  for (const event of byParent.values()) {
    event.sort(byStage);
  }
  return events;
}

const STAGE = new Map([
  ["QUALIFIER", "予選"],
  ["FINAL", "本戦"],
]);

/**
 * What each part of an event is called: its stage, numbered where the stage has several. Without a
 * stage, only which one it is.
 */
export function partNames(parts: Array<Pick<Part, "stage">>): Array<string> {
  const names = parts.map((p) => STAGE.get(p.stage ?? "") ?? null);
  return names.map((name, i) => {
    if (!name) {
      return parts.length > 1 ? `第${i + 1}戦` : "";
    }
    const same = names.filter((n) => n === name).length;
    const nth = names.slice(0, i + 1).filter((n) => n === name).length;
    return same > 1 ? `${name} ${nth}` : name;
  });
}

/** An event is finished once every part is; for the rest one part that matches is enough. */
export function eventMatches(parts: Array<FilterRow>, filter: Filter): boolean {
  const allPlayed = parts.every((p) => p.allPlayed);
  return parts.some((p) => matchesFilter({ ...p, allPlayed }, filter));
}
