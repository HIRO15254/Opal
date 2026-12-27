// How far the user has got with a lesson and when it counts as passed: every exercise answered right
// at least once and, where there is a drill on the situation, enough sound answers to fresh hands.
// Pure; shared by the pages and the server.
import type { Grade } from "../review/grade";
import { DOUBTFUL_GRADES } from "../review/grade";
import type { Exercise, Lesson, PlayExercise } from "./lessons";
import { drillOf, LESSONS } from "./lessons";

/** So many sound answers among the last `LATEST` in the drill. */
export const ENOUGH = 8;
export const LATEST = 10;

export interface Progress {
  /** The exercises answered right, by key. */
  solved: Array<string>;
  exercises: number;
  /** The last answers in drills on the situation; null: there is no such drill. */
  drill: { answers: number; sound: number } | null;
  /** The day the lesson was passed; it stays passed. */
  passedOn: string | null;
}

/** Names an exercise by its hand and what came before, so that a new one is not taken for solved. */
export const exerciseKey = (e: Exercise | PlayExercise): string =>
  "spot" in e ? `${e.spot.board.deal}#${e.spot.card}` : `${e.first}:${e.calls.join(" ")}:${e.hand}`;

/** `right`: the keys of the exercises answered right; `latest`: grades in the drill, newest first. */
export function progressOf(
  lesson: Lesson,
  right: ReadonlySet<string>,
  latest: Array<Grade>,
  passedOn: string | null,
): Progress {
  const last = latest.slice(0, LATEST);
  return {
    solved: lesson.exercises.map(exerciseKey).filter((k) => right.has(k)),
    exercises: lesson.exercises.length,
    drill: drillOf(lesson) && {
      answers: last.length,
      sound: last.filter((g) => !DOUBTFUL_GRADES.includes(g)).length,
    },
    passedOn,
  };
}

export const isSolved = (p: Progress) => p.solved.length === p.exercises;
const isDrilled = (p: Progress) => p.drill === null || p.drill.sound >= ENOUGH;
export const isComplete = (p: Progress) => isSolved(p) && isDrilled(p);

/** How the drill has gone lately. */
export const drillText = ({ answers, sound }: NonNullable<Progress["drill"]>) =>
  answers === 0 ? "まだ答えていません" : `直近${answers}問中${sound}問`;

/** What is left to do before the lesson is passed. */
export function leftText(p: Progress): string {
  const parts = [
    ...(isSolved(p) ? [] : [`例題をあと${p.exercises - p.solved.length}問`]),
    ...(p.drill && !isDrilled(p)
      ? [`練習で${LATEST}問中${ENOUGH}問（${drillText(p.drill)}）`]
      : []),
  ];
  return `修了まで: ${parts.join("、")}`;
}

/** The lesson to go on with: the first in the order of the course that is not passed. */
export const nextLesson = (passed: (id: string) => boolean): Lesson | null =>
  LESSONS.find((l) => !passed(l.id)) ?? null;
