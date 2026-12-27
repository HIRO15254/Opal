// Server only: what the user has answered in their drills, to look back on.
import { drillAnswers, drillQuestions, drills } from "@schema";
import { and, asc, count, db, desc, eq, gt, inArray, lt, sql } from "void/db";
import { DOUBTFUL_GRADES } from "../review/grade";
import type { Unit } from "../score";
import type { Looked } from "./looked";

const own = (userId: string, l: Looked) =>
  and(
    eq(drillAnswers.userId, userId),
    l.drill === null ? undefined : eq(drillAnswers.drillId, l.drill),
    l.doubtful ? inArray(drillAnswers.grade, [...DOUBTFUL_GRADES]) : undefined,
  );

// Kept in UTC; a day is one in Japan, whatever the clocks of the server and the browser say.
const day = sql<string>`date(${drillAnswers.createdAt}, '+9 hours')`;
/** A part of a question, without the rest of it: the numbers of a lead are long. */
const part = <T>(path: string) => sql<T>`json_extract(${drillQuestions.question}, ${path})`;

/** The latest answers. */
export const listAnswers = (userId: string, l: Looked, n: number) =>
  db
    .select({
      id: drillAnswers.id,
      spec: drills.spec,
      choice: drillAnswers.choice,
      grade: drillAnswers.grade,
      loss: drillAnswers.loss,
      /** What the loss counts: questions from before there was a field have the scoring's. */
      unit: sql<Unit>`coalesce(${part("$.odds.unit")}, ${part("$.counted")}, ${part("$.unit")})`,
      day,
      kind: part<"bid" | "lead">("$.kind"),
      deal: part<string>("$.deal"),
      /** The right call, or the first of the right leads. */
      right: sql<string>`coalesce(${part("$.want")}, ${part("$.indicated[0]")})`,
    })
    .from(drillAnswers)
    .innerJoin(drills, eq(drillAnswers.drillId, drills.id))
    .innerJoin(drillQuestions, eq(drillAnswers.questionId, drillQuestions.id))
    .where(own(userId, l))
    .orderBy(desc(drillAnswers.id))
    .limit(n);

/** How many answers got each grade, by drill and day. */
export const countAnswers = (userId: string) =>
  db
    .select({ drill: drillAnswers.drillId, day, grade: drillAnswers.grade, n: count() })
    .from(drillAnswers)
    .where(eq(drillAnswers.userId, userId))
    .groupBy(drillAnswers.drillId, day, drillAnswers.grade)
    .orderBy(desc(day));

/** An answer with its question, and the ones next to it among those looked at. */
export async function readAnswer(userId: string, id: number, l: Looked) {
  const beside = (later: boolean) =>
    db
      .select({ id: drillAnswers.id })
      .from(drillAnswers)
      .where(and(own(userId, l), (later ? gt : lt)(drillAnswers.id, id)))
      .orderBy((later ? asc : desc)(drillAnswers.id))
      .limit(1);
  const [[row], [newer], [older]] = await Promise.all([
    db
      .select({
        choice: drillAnswers.choice,
        day,
        drill: drills.id,
        spec: drills.spec,
        question: drillQuestions.question,
      })
      .from(drillAnswers)
      .innerJoin(drills, eq(drillAnswers.drillId, drills.id))
      .innerJoin(drillQuestions, eq(drillAnswers.questionId, drillQuestions.id))
      .where(and(eq(drillAnswers.id, id), eq(drillAnswers.userId, userId))),
    beside(true),
    beside(false),
  ]);
  return row ? { ...row, newer: newer?.id ?? null, older: older?.id ?? null } : null;
}
