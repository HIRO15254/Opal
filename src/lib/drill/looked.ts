// Which of their answers the user looks at, as the query of the pages says it.
export interface Looked {
  /** One drill, or all of them. */
  drill: number | null;
  /** Only the answers worth a second look. */
  doubtful: boolean;
}

/** Anything unknown leaves nothing out. */
export function readLooked(get: (key: string) => string | undefined): Looked {
  const drill = Number(get("drill"));
  return {
    drill: Number.isInteger(drill) && drill > 0 ? drill : null,
    doubtful: get("only") === "doubtful",
  };
}

export const lookedQuery = (l: Looked) => ({
  ...(l.drill !== null && { drill: String(l.drill) }),
  ...(l.doubtful && { only: "doubtful" }),
});
