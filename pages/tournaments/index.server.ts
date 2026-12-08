import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { FILTERS, matchesFilter, readFilter } from "../../src/lib/filters";
import { listTournaments } from "../../src/lib/tournament-list";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const filter = readFilter((k) => c.req.query(k));

  const rows = await listTournaments(user.id);

  // Option counts are over all tournaments, so each sheet shows what a choice would leave.
  const counts = Object.fromEntries(
    FILTERS.map((f) => [
      f.key,
      Object.fromEntries(f.options.map((o) => [o.value, rows.filter((r) => o.test(r)).length])),
    ]),
  ) as Record<string, Record<string, number>>;

  const list = rows.filter((r) => matchesFilter(r, filter));

  return { filter, counts, total: rows.length, tournaments: list };
});

export const head = defineHead(() => ({ title: "Tournaments" }));
