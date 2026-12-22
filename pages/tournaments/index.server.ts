import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { eventMatches, groupEvents } from "../../src/lib/events";
import { LISTED, readFilter } from "../../src/lib/filters";
import { listMarks } from "../../src/lib/review/journal";
import { readTagging } from "../../src/lib/tags";
import { listTournaments } from "../../src/lib/tournament-list";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const filter = readFilter((k) => c.req.query(k), LISTED);

  const [rows, marks, tagging] = await Promise.all([
    listTournaments(user.id),
    listMarks(user.id),
    readTagging(user.id),
  ]);

  const events = groupEvents(rows.map((r) => ({ ...r, boards: marks.get(r.id) ?? [] })));

  return {
    filter,
    tagging,
    total: events.length,
    events: events.filter((parts) => eventMatches(parts, filter)),
  };
});

export const head = defineHead(() => ({ title: "記録" }));
