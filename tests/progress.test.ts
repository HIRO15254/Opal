import { describe, expect, it } from "vite-plus/test";
import type { Lesson } from "../src/lib/lessons/lessons";
import { drillOf, LESSONS } from "../src/lib/lessons/lessons";
import {
  exerciseKey,
  isComplete,
  leftText,
  nextLesson,
  progressOf,
} from "../src/lib/lessons/progress";
import type { Grade } from "../src/lib/review/grade";

const pickLesson = (drilled: boolean): Lesson => {
  const found = LESSONS.find((l) => (drillOf(l) !== null) === drilled);
  if (!found) {
    throw new Error("No lesson");
  }
  return found;
};
const keysOf = (l: Lesson) => new Set(l.exercises.map(exerciseKey));
const times = (n: number, grade: Grade) => Array.from({ length: n }, () => grade);

describe("教材の進み方", () => {
  it("例題は、課の中で1つずつ区別できる", () => {
    for (const l of LESSONS) {
      expect(keysOf(l).size, l.title).toBe(l.exercises.length);
    }
  });

  it("練習のない課は、例題の全問正解で終わる", () => {
    const l = pickLesson(false);
    const [first, ...rest] = keysOf(l);
    const almost = progressOf(l, new Set(rest), [], null);
    expect(isComplete(almost)).toBe(false);
    expect(leftText(almost)).toBe("修了まで: 例題をあと1問");
    expect(isComplete(progressOf(l, new Set([first, ...rest]), [], null))).toBe(true);
  });

  it("練習のある課は、直近10問のうち8問に疑問がなければ終わる", () => {
    const l = pickLesson(true);
    const after = (latest: Array<Grade>) => progressOf(l, keysOf(l), latest, null);
    expect(leftText(after([]))).toBe("修了まで: 練習で10問中8問（まだ答えていません）");
    expect(isComplete(after(times(7, "best")))).toBe(false);
    expect(isComplete(after(times(8, "close")))).toBe(true);
    // Newest first: what came before the last ten no longer counts, for or against.
    expect(isComplete(after([...times(3, "mistake"), ...times(20, "best")]))).toBe(false);
    expect(isComplete(after([...times(8, "good"), ...times(20, "blunder")]))).toBe(true);
    // The drill alone is not enough.
    expect(isComplete(progressOf(l, new Set(), times(10, "best"), null))).toBe(false);
  });

  it("書き換えた例題は、前に解いた分に数えない", () => {
    const l = pickLesson(false);
    const p = progressOf(l, new Set(["N:1NT:AK2.K32.432.5432"]), [], null);
    expect(p.solved).toEqual([]);
  });

  it("次の課は、順番で最初の、まだ終えていない課", () => {
    expect(nextLesson(() => false)).toBe(LESSONS[0]);
    expect(nextLesson((id) => id === LESSONS[0].id)).toBe(LESSONS[1]);
    expect(nextLesson(() => true)).toBeNull();
  });
});
