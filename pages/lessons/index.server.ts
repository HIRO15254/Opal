import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { situationOf } from "../../src/lib/drill/spec";
import { listDrills } from "../../src/lib/drill/store";
import { drillOf, UNITS } from "../../src/lib/lessons/lessons";

export type Props = InferProps<typeof loader>;

// The lessons with how the user has done in drills on the same situation.
export const loader = defineHandler(async (c) => {
  const drills = await listDrills(requireAuth(c, { throwRedirect: "/login" }).id);
  return {
    units: UNITS.map((u) => ({
      title: u.title,
      lessons: u.lessons.map((l) => {
        const spec = drillOf(l);
        const own = drills.filter((d) => spec && situationOf(d.spec) === situationOf(spec));
        return {
          id: l.id,
          title: l.title,
          exercises: l.exercises.length,
          answers: own.reduce((n, d) => n + d.answers, 0),
          sound: own.reduce((n, d) => n + d.sound, 0),
        };
      }),
    })),
  };
});

export const head = defineHead<Props>(() => ({ title: "教材" }));
