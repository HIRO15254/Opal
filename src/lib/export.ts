// Server only: reads db/schema. Do not import from pages/*.tsx.
import { boards, matches, tournaments } from "@schema";
import { and, asc, db, eq, inArray } from "void/db";
import type { ExportFilter } from "./export-filter";
import { matchesExport } from "./export-filter";
import type { PbnTournament } from "./pbn";
import { pbnFileName, writePbn } from "./pbn";
import { ZipWriter } from "./zip";

// D1 allows 100 bound parameters per statement; each chunk's ids are bound in one IN (…).
const CHUNK = 90;

/** The user's tournaments as parsePbn would return them, in the order of `ids`. */
async function loadTournaments(userId: string, ids: Array<number>): Promise<Array<PbnTournament>> {
  const [ts, ms, bs] = await Promise.all([
    db
      .select()
      .from(tournaments)
      .where(and(eq(tournaments.userId, userId), inArray(tournaments.id, ids))),
    db.select().from(matches).where(inArray(matches.tournamentId, ids)).orderBy(asc(matches.round)),
    db.select().from(boards).where(inArray(boards.tournamentId, ids)).orderBy(asc(boards.boardNo)),
  ]);
  const byId = new Map(ts.map((t) => [t.id, t]));
  return ids.flatMap((id) => {
    const t = byId.get(id);
    // The tournament row is checked against userId; matches and boards follow it.
    return t
      ? [
          {
            ...t,
            // Not stored: the exporter's period label.
            period: null,
            matches: ms.filter((m) => m.tournamentId === id),
            boards: bs.filter((b) => b.tournamentId === id),
          },
        ]
      : [];
  });
}

export type ExportFile = { name: string; type: string; body: Uint8Array<ArrayBuffer> };

/** One tournament as a .pbn file, or null when it is not the user's. */
export async function exportOne(userId: string, id: number): Promise<ExportFile | null> {
  const [t] = await loadTournaments(userId, [id]);
  if (!t) {
    return null;
  }
  return {
    name: pbnFileName(t),
    type: "application/x-pbn; charset=utf-8",
    body: new TextEncoder().encode(writePbn(t)),
  };
}

/** Every matching tournament as one .pbn each in a ZIP, oldest first; null when none match. */
export async function exportZip(userId: string, f: ExportFilter): Promise<ExportFile | null> {
  const rows = await db
    .select({
      id: tournaments.id,
      date: tournaments.date,
      family: tournaments.family,
      kind: tournaments.kind,
      scoring: tournaments.scoring,
      allPlayed: tournaments.allPlayed,
    })
    .from(tournaments)
    .where(eq(tournaments.userId, userId))
    .orderBy(asc(tournaments.date), asc(tournaments.id));
  const ids = rows.filter((r) => matchesExport(r, f)).map((r) => r.id);
  if (ids.length === 0) {
    return null;
  }

  // Load and compress a chunk at a time, so only the compressed files stay in memory.
  const zip = new ZipWriter();
  const encoder = new TextEncoder();
  for (let i = 0; i < ids.length; i += CHUNK) {
    for (const t of await loadTournaments(userId, ids.slice(i, i + CHUNK))) {
      await zip.add(pbnFileName(t), encoder.encode(writePbn(t)), new Date(`${t.date}T00:00:00`));
    }
  }
  const range = f.from || f.to ? `_${f.from || "start"}_to_${f.to || "now"}` : "";
  return { name: `opal-export${range}.zip`, type: "application/zip", body: zip.finish() };
}
