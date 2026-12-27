import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { UNITS } from "../../src/lib/lessons/lessons";
import { nextLesson } from "../../src/lib/lessons/progress";
import { readProgress } from "../../src/lib/lessons/records";

export type Props = InferProps<typeof loader>;

// The course: the lessons with how far the user has got.
export const loader = defineHandler(async (c) => {
  const progress = await readProgress(requireAuth(c, { throwRedirect: "/login" }).id);
  const next = nextLesson((id) => (progress.get(id)?.passedOn ?? null) !== null);
  return {
    next: next?.id ?? null,
    units: UNITS.map((u) => ({
      title: u.title,
      lessons: u.lessons.flatMap((l) => {
        const own = progress.get(l.id);
        return own ? [{ id: l.id, title: l.title, progress: own }] : [];
      }),
    })),
  };
});

export const head = defineHead<Props>(() => ({ title: "教材" }));
