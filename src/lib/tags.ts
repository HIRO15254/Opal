// Server only: the user's tags and what they are on. A tagged tournament is remembered by its ID
// in Funbridge and a board by its number in it, for importing a tournament again replaces the rows.
import { boards, tagLinks, tags, tournaments } from "@schema";
import { and, asc, count, db, eq } from "void/db";
import type { Tag, TagColor, Tagging, TagIcon } from "./tag-looks";
import { TAG_LIMIT } from "./tag-looks";

/** The board number of a link to the tournament itself. */
const WHOLE = -1;

export interface TagLook {
  name: string;
  icon: TagIcon;
  color: TagColor;
}

const LOOK = { id: tags.id, name: tags.name, icon: tags.icon, color: tags.color };

const listTags = (userId: string): Promise<Array<Tag>> =>
  db.select(LOOK).from(tags).where(eq(tags.userId, userId)).orderBy(asc(tags.name));

export async function getTag(userId: string, id: number): Promise<Tag | null> {
  const [tag] = await db
    .select(LOOK)
    .from(tags)
    .where(and(eq(tags.id, id), eq(tags.userId, userId)));
  return tag ?? null;
}

const tournamentOf = and(
  eq(tournaments.userId, tags.userId),
  eq(tournaments.sourceId, tagLinks.sourceId),
);

function byRow(links: Array<{ row: number; tag: number }>): Tagging["boards"] {
  const map = new Map<number, Array<number>>();
  for (const { row, tag } of links) {
    map.set(row, [...(map.get(row) ?? []), tag]);
  }
  return Object.fromEntries(map);
}

/** The user's tags with what they are on; `tournamentId` narrows it to one tournament. */
export async function readTagging(userId: string, tournamentId?: number): Promise<Tagging> {
  const own = and(
    eq(tags.userId, userId),
    tournamentId === undefined ? undefined : eq(tournaments.id, tournamentId),
  );
  const [all, onTournaments, onBoards] = await Promise.all([
    listTags(userId),
    db
      .select({ row: tournaments.id, tag: tags.id })
      .from(tagLinks)
      .innerJoin(tags, eq(tagLinks.tagId, tags.id))
      .innerJoin(tournaments, tournamentOf)
      .where(and(own, eq(tagLinks.boardNo, WHOLE)))
      .orderBy(asc(tags.name)),
    db
      .select({ row: boards.id, tag: tags.id })
      .from(tagLinks)
      .innerJoin(tags, eq(tagLinks.tagId, tags.id))
      .innerJoin(tournaments, tournamentOf)
      .innerJoin(
        boards,
        and(eq(boards.tournamentId, tournaments.id), eq(boards.boardNo, tagLinks.boardNo)),
      )
      .where(own)
      .orderBy(asc(tags.name)),
  ]);
  return { tags: all, tournaments: byRow(onTournaments), boards: byRow(onBoards) };
}

/** "full" at the limit, "taken" when another tag has the name. */
export async function createTag(userId: string, look: TagLook): Promise<Tag | "full" | "taken"> {
  const [row] = await db.select({ n: count() }).from(tags).where(eq(tags.userId, userId));
  if ((row?.n ?? 0) >= TAG_LIMIT) {
    return "full";
  }
  const [tag] = await db
    .insert(tags)
    .values({ userId, ...look })
    .onConflictDoNothing()
    .returning(LOOK);
  return tag ?? "taken";
}

/** False when another tag has the name. */
export async function updateTag(userId: string, id: number, look: TagLook): Promise<boolean> {
  const [other] = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.userId, userId), eq(tags.name, look.name)));
  if (other && other.id !== id) {
    return false;
  }
  await db
    .update(tags)
    .set(look)
    .where(and(eq(tags.id, id), eq(tags.userId, userId)));
  return true;
}

/** The tag and its links; what it was on stays. */
export async function deleteTag(userId: string, id: number): Promise<void> {
  await db.delete(tags).where(and(eq(tags.id, id), eq(tags.userId, userId)));
}

/** A tournament or a board of the page, by its row. */
export type Tagged = { tournament: number } | { board: number };

/** How a link remembers a row; null when it is not the user's. */
async function targetOf(
  userId: string,
  what: Tagged,
): Promise<{ sourceId: string; boardNo: number } | null> {
  if ("tournament" in what) {
    const [t] = await db
      .select({ sourceId: tournaments.sourceId })
      .from(tournaments)
      .where(and(eq(tournaments.id, what.tournament), eq(tournaments.userId, userId)));
    return t ? { ...t, boardNo: WHOLE } : null;
  }
  const [b] = await db
    .select({ sourceId: tournaments.sourceId, boardNo: boards.boardNo })
    .from(boards)
    .innerJoin(tournaments, eq(boards.tournamentId, tournaments.id))
    .where(and(eq(boards.id, what.board), eq(tournaments.userId, userId)));
  return b ?? null;
}

/** Puts a tag on or takes it off; false when either is not the user's. */
export async function setTag(
  userId: string,
  id: number,
  what: Tagged,
  on: boolean,
): Promise<boolean> {
  const [target, tag] = await Promise.all([targetOf(userId, what), getTag(userId, id)]);
  if (!target || !tag) {
    return false;
  }
  if (on) {
    await db
      .insert(tagLinks)
      .values({ tagId: id, ...target })
      .onConflictDoNothing();
  } else {
    await db
      .delete(tagLinks)
      .where(
        and(
          eq(tagLinks.tagId, id),
          eq(tagLinks.sourceId, target.sourceId),
          eq(tagLinks.boardNo, target.boardNo),
        ),
      );
  }
  return true;
}

/** The rows a tag is on. */
export async function listTagged(
  userId: string,
  id: number,
): Promise<{ tournaments: Array<number>; boards: Array<number> }> {
  const { tournaments: ts, boards: bs } = await readTagging(userId);
  const having = (map: Record<number, Array<number>>) =>
    Object.entries(map).flatMap(([row, list]) => (list.includes(id) ? [Number(row)] : []));
  return { tournaments: having(ts), boards: having(bs) };
}
