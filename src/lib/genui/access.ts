// Who may read, edit and manage a view or part. Pure functions, used by loaders and pages.

export const VISIBILITIES = ["private", "public"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export interface Owned {
  ownerId: string;
  visibility: Visibility;
}

/** Built by policy.ts `viewerOf`. */
export interface Viewer {
  id: string;
  admin: boolean;
  /** May edit with Claude. */
  generate: boolean;
  /** May let Claude use web search and fetch. */
  web: boolean;
}

/** The owner, or anyone when public. */
export function canRead(d: Owned, v: { id: string }): boolean {
  return d.ownerId === v.id || d.visibility === "public";
}

/** Chat edits and restoring versions: the owner, while allowed to generate. */
export function canEdit(d: Owned, v: Viewer): boolean {
  return v.generate && d.ownerId === v.id;
}

/** Rename, describe, change visibility, delete: the owner. */
export function canManage(d: Owned, v: { id: string }): boolean {
  return d.ownerId === v.id;
}
