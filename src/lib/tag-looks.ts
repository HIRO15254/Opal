// What a tag can look like and how many there may be. Shared by the pages and the API.
export const TAG_ICONS = [
  "bookmark",
  "star",
  "heart",
  "flag",
  "pin",
  "bulb",
  "brain",
  "book",
  "school",
  "target",
  "alert",
  "question",
  "flame",
  "bolt",
  "trophy",
  "crown",
  "eye",
  "repeat",
  "users",
  "message",
  "puzzle",
  "ghost",
  "mood",
  "leaf",
] as const;
export type TagIcon = (typeof TAG_ICONS)[number];

/** Mantine's palettes. */
export const TAG_COLORS = [
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "cyan",
  "blue",
  "violet",
  "pink",
] as const;
export type TagColor = (typeof TAG_COLORS)[number];

export const TAG_NAME_MAX = 30;
export const TAG_LIMIT = 40;

export interface Tag {
  id: number;
  name: string;
  icon: TagIcon;
  color: TagColor;
}

/** The tags of a user, and which of them the tournaments and boards on a page carry, by row id. */
export interface Tagging {
  tags: Array<Tag>;
  tournaments: Record<number, Array<number>>;
  boards: Record<number, Array<number>>;
}
