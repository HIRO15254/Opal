// Server only: the user's answers to the exercises of the lessons, and the lessons they have passed.
import { drillAnswers, drills, lessonAnswers, lessonPasses } from "@schema";
import { and, db, desc, eq, inArray, lte, sql } from "void/db";
import { situationOf } from "../drill/spec";
import type { Lesson } from "./lessons";
import { drillOf, LESSONS } from "./lessons";
import type { Progress } from "./progress";
import { exerciseKey, isComplete, LATEST, progressOf } from "./progress";

// Kept in UTC; a day is one in Japan (as in drill/records.ts).
const passedOn = sql<string>`date(${lessonPasses.passedAt}, '+9 hours')`;

/** The last answers in each of the user's drills, newest first. */
function latestAnswers(userId: string) {
  const latest = db
    .select({
      id: drillAnswers.id,
      drill: drillAnswers.drillId,
      grade: drillAnswers.grade,
      place:
        sql<number>`row_number() over (partition by ${drillAnswers.drillId} order by ${drillAnswers.id} desc)`.as(
          "place",
        ),
    })
    .from(drillAnswers)
    .where(eq(drillAnswers.userId, userId))
    .as("latest");
  return db
    .select({ drill: latest.drill, grade: latest.grade })
    .from(latest)
    .where(lte(latest.place, LATEST))
    .orderBy(desc(latest.id));
}

/** How far the user has got with each of the lessons, by id. */
export async function readProgress(
  userId: string,
  lessons: Array<Lesson> = LESSONS,
): Promise<Map<string, Progress>> {
  const [right, passes, own, latest] = await Promise.all([
    db
      .selectDistinct({ lesson: lessonAnswers.lesson, exercise: lessonAnswers.exercise })
      .from(lessonAnswers)
      .where(
        and(
          eq(lessonAnswers.userId, userId),
          eq(lessonAnswers.right, true),
          inArray(
            lessonAnswers.lesson,
            lessons.map((l) => l.id),
          ),
        ),
      ),
    db
      .select({ lesson: lessonPasses.lesson, passedOn })
      .from(lessonPasses)
      .where(eq(lessonPasses.userId, userId)),
    db.select({ id: drills.id, spec: drills.spec }).from(drills).where(eq(drills.userId, userId)),
    latestAnswers(userId),
  ]);
  const situations = new Map(own.map((d) => [d.id, situationOf(d.spec)]));
  return new Map(
    lessons.map((l) => {
      const spec = drillOf(l);
      const situation = spec && situationOf(spec);
      return [
        l.id,
        progressOf(
          l,
          new Set(right.flatMap((r) => (r.lesson === l.id ? [r.exercise] : []))),
          latest.flatMap((a) =>
            situation !== null && situations.get(a.drill) === situation ? [a.grade] : [],
          ),
          passes.find((p) => p.lesson === l.id)?.passedOn ?? null,
        ),
      ];
    }),
  );
}

/**
 * Where an answer has brought the user in a lesson; it is marked as passed when that was the last
 * thing left. Null when it had been passed before.
 */
export async function advance(userId: string, lesson: Lesson): Promise<Progress | null> {
  const progress = (await readProgress(userId, [lesson])).get(lesson.id);
  if (!progress || progress.passedOn !== null) {
    return null;
  }
  if (!isComplete(progress)) {
    return progress;
  }
  const [pass] = await db
    .insert(lessonPasses)
    .values({ userId, lesson: lesson.id })
    .onConflictDoNothing()
    .returning({ passedOn });
  return pass ? { ...progress, passedOn: pass.passedOn } : null;
}

/** Keeps an answer to an exercise; false when there is no such exercise or choice. */
export async function saveExercise(
  userId: string,
  lesson: Lesson,
  exercise: string,
  choice: string,
): Promise<boolean> {
  const found = [...lesson.exercises].find((e) => exerciseKey(e) === exercise);
  if (!found?.choices.includes(choice)) {
    return false;
  }
  const right = choice === found.answer;
  await db.insert(lessonAnswers).values({ userId, lesson: lesson.id, exercise, choice, right });
  if (right) {
    await advance(userId, lesson);
  }
  return true;
}
