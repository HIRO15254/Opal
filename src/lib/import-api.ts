// Server only: the logic behind /api/import (routes/api/import.ts), kept apart from Hono.
import { readBearer } from "./api-token";
import { userIdForToken } from "./api-tokens";
import type { KnownTournament } from "./import";
import { listSourceIds, saveTournament, tournamentSchema } from "./import";
import { parsePbn } from "./pbn";

export const IMPORT_MAX_BYTES = 2_000_000;
const UNAUTHORIZED = "Missing, invalid or revoked API token";

async function authenticate(authorization: string | undefined) {
  const token = readBearer(authorization);
  return token ? userIdForToken(token) : null;
}

type Saved = { sourceId: string; name: string; date: string; result: "added" | "updated" };
export type ImportResponse =
  | { status: 200; body: { tournaments: Array<Saved> } }
  | { status: 400 | 401 | 413 | 422; body: { error: string } };

export type ListResponse =
  | { status: 200; body: { tournaments: Array<KnownTournament> } }
  | { status: 401; body: { error: string } };

/** Authenticate the Bearer token, then save every tournament in one PBN file for its owner. */
export async function importPbnFile(
  authorization: string | undefined,
  readBody: () => Promise<ArrayBuffer>,
): Promise<ImportResponse> {
  const userId = await authenticate(authorization);
  if (!userId) {
    return { status: 401, body: { error: UNAUTHORIZED } };
  }
  const body = await readBody();
  if (body.byteLength > IMPORT_MAX_BYTES) {
    return { status: 413, body: { error: "PBN file is too large" } };
  }

  const parsed = parsePbn(new TextDecoder().decode(body));
  if (parsed.length === 0) {
    return { status: 400, body: { error: "No tournament found in the PBN" } };
  }
  // Check every tournament before saving any, so a bad file changes nothing.
  const valid = [];
  for (const t of parsed) {
    const result = tournamentSchema.safeParse(t);
    if (!result.success) {
      const path = result.error.issues[0]?.path.join(".");
      return { status: 422, body: { error: `Unexpected PBN content: ${path}` } };
    }
    valid.push(result.data);
  }

  const tournaments: Array<Saved> = [];
  for (const t of valid) {
    const result = await saveTournament(userId, t);
    tournaments.push({ sourceId: t.sourceId, name: t.name, date: t.date, result });
  }
  return { status: 200, body: { tournaments } };
}

/** The token owner's tournaments, so the exporter can send only the ones Opal lacks. */
export async function listImported(authorization: string | undefined): Promise<ListResponse> {
  const userId = await authenticate(authorization);
  if (!userId) {
    return { status: 401, body: { error: UNAUTHORIZED } };
  }
  return { status: 200, body: { tournaments: await listSourceIds(userId) } };
}
