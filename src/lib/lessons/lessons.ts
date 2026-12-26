// The lessons: for each situation, how to think about it, the calls or cards at a glance, what goes
// wrong, and hands to try. Written in the notation of lib/notation.ts. The tables and the answers are
// held against the rules and the odds that grade the drills and the boards (tests/lessons.test.ts).
// Pure; shared by the pages and the server.
import type { Seat } from "../bridge";
import type { Spec } from "../drill/spec";
import { PRESETS, situationOf } from "../drill/spec";
import type { ReplayBoard } from "../replay";
import type { Scored } from "../score";
import { BIDDING } from "./bidding";
import { COMPETING } from "./competing";
import { DECLARER } from "./declarer";
import { DEFENCE } from "./defence";

/** Calls that say much the same, and what they show. */
export interface CallRow {
  calls: Array<string>;
  text: string;
  /** The rule of the system card; none where the call follows from the points and the fit. */
  rule?: string;
}
/** A holding in a suit and the card to lead from it. */
export interface LeadRow {
  held: string;
  lead: string;
  text: string;
  rule: string;
  /** Against which contracts; both when left out. */
  against?: "nt" | "suit";
}

/** A hand to try. The user is South. */
export interface Exercise {
  /** Who made the first of `calls`; everybody before passed. */
  first: Seat;
  calls: Array<string>;
  /** ♠.♥.♦.♣ */
  hand: string;
  /** What is asked when it is not simply the call or the lead. */
  ask?: string;
  choices: Array<string>;
  answer: string;
  why: string;
}

/** A decision in the play of a board, up to the card in question. */
export interface PlaySpot {
  board: ReplayBoard & { vulnerable: string };
  /** The user's seat; they play both hands when their side declares. */
  hero: Seat;
  unit: Scored;
  /** The number of the card, as the review numbers them. */
  card: number;
}
/** What to do in a situation. */
export interface PlanRow {
  when: string;
  play: string;
  text: string;
}
/** A suit led by an opponent, and the card to play to it from dummy. */
export interface HoldingRow {
  dummy: string;
  hand: string;
  led: string;
  play: string;
  text: string;
  /** Where it was computed. */
  spot: PlaySpot;
}
export interface PlayExercise {
  spot: PlaySpot;
  choices: Array<string>;
  answer: string;
  why: string;
}

interface Common {
  id: string;
  title: string;
  /** What the lesson is for, in a sentence or two. */
  lead: string;
  /** In the order to think in. */
  steps: Array<{ title: string; text: string }>;
  traps: Array<string>;
}
export interface BidLesson extends Common {
  kind: "bid";
  /** The auctions the table is about; a row belongs to at least one of them. */
  after: Array<Pick<Exercise, "first" | "calls">>;
  table: Array<CallRow>;
  exercises: Array<Exercise>;
}
export interface LeadLesson extends Common {
  kind: "lead";
  table: Array<LeadRow>;
  exercises: Array<Exercise>;
}
/** The play of the cards, as declarer or as a defender. */
export interface PlayLesson extends Common {
  kind: "play";
  table: Array<PlanRow | HoldingRow>;
  exercises: Array<PlayExercise>;
}
export type Lesson = BidLesson | LeadLesson | PlayLesson;

/** The units, in the order to go through them. */
export const UNITS: Array<{ title: string; lessons: Array<Lesson> }> = [
  { title: "ビッドの土台", lessons: BIDDING },
  { title: "競り合い", lessons: COMPETING },
  { title: "ディクレアラー", lessons: DECLARER },
  { title: "ディフェンス", lessons: DEFENCE },
];
export const LESSONS: Array<Lesson> = UNITS.flatMap((u) => u.lessons);

export const findLesson = (id: string): Lesson | null => LESSONS.find((l) => l.id === id) ?? null;

/** The drill on the situation a lesson is about, if there is one: the two have the same title. */
export const drillOf = (lesson: Lesson): Spec | null =>
  PRESETS.find((p) => p.name === lesson.title)?.spec ?? null;

/** The lesson on the situation of a drill, whatever it asks of the hand. */
export const lessonFor = (spec: Spec): Lesson | null =>
  LESSONS.find((l) => {
    const drill = drillOf(l);
    return drill !== null && situationOf(drill) === situationOf(spec);
  }) ?? null;
