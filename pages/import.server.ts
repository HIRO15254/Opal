import { tournaments } from "@schema";
import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { asc, count, db, eq, max } from "void/db";
import { importBodySchema, saveTournament, tournamentSchema } from "../src/lib/import";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const [[row], exportRows] = await Promise.all([
    db
      .select({ n: count(), last: max(tournaments.importedAt) })
      .from(tournaments)
      .where(eq(tournaments.userId, user.id)),
    // For the export card's live count of matching tournaments.
    db
      .select({
        date: tournaments.date,
        family: tournaments.family,
        kind: tournaments.kind,
        scoring: tournaments.scoring,
        allPlayed: tournaments.allPlayed,
      })
      .from(tournaments)
      .where(eq(tournaments.userId, user.id))
      .orderBy(asc(tournaments.date)),
  ]);
  return {
    tournamentCount: row?.n ?? 0,
    lastImportedAt: row?.last ?? null,
    exportRows,
  };
});

export const head = defineHead(() => ({ title: "Import" }));

export const actions = {
  // One tournament per call, parsed in the browser from the exporter's PBN.
  upload: defineHandler.withValidator({ body: importBodySchema })(async (c, { body }) => {
    const user = requireAuth(c);
    let data: unknown;
    try {
      data = JSON.parse(body.payload);
    } catch {
      throw new HTTPException(400, { message: "Broken import data" });
    }
    const parsed = tournamentSchema.safeParse(data);
    if (!parsed.success) {
      throw new HTTPException(422, {
        message: `Unexpected PBN content: ${parsed.error.issues[0]?.path.join(".")}`,
      });
    }
    await saveTournament(user.id, parsed.data);
  }),
};
