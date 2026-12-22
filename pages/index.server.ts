import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { getUser } from "void/auth";
import { canReview } from "../src/lib/admin";
import { eventMatches, groupEvents } from "../src/lib/events";
import { LISTED } from "../src/lib/filters";
import { listMarks, readJournal } from "../src/lib/review/journal";
import { readTagging } from "../src/lib/tags";
import { listTournaments } from "../src/lib/tournament-list";

export type Props = InferProps<typeof loader>;

// Sessions offered at the top: the latest ones whose boards have all been played.
const RECENT = 3;

// Signed out, this is the front page; signed in, where the user picks up their boards.
export const loader = defineHandler(async () => {
  const user = getUser();
  if (!user) {
    return { desk: null };
  }
  const [tournaments, marks, journal, tagging] = await Promise.all([
    listTournaments(user.id),
    listMarks(user.id),
    readJournal(user.id),
    readTagging(user.id),
  ]);
  const recent = groupEvents(tournaments.map((t) => ({ ...t, boards: marks.get(t.id) ?? [] })))
    .filter((parts) => eventMatches(parts, LISTED))
    .slice(0, RECENT);
  return {
    desk: { recent, journal, tagging, total: tournaments.length, allowed: canReview(user) },
  };
});

export const head = defineHead<Props>((_c, props) =>
  props.desk ? { title: "見直す" } : { title: "Opal", titleTemplate: "" },
);
