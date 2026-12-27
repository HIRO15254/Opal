// Server only: the user's drills, the questions made ahead for them and the answers. Questions are
// made by the queue `drills` (queues/drills.ts) while the user works through those there are, so
// that nothing has to be computed when they answer.
import { drillAnswers, drillQuestions, drills, drillStocks } from "@schema";
import { and, asc, count, db, desc, eq, isNull, lt, ne, notInArray, sql } from "void/db";
import { queues } from "void/queues";
import { serverSolver } from "../review/dds-server";
import type { Grade } from "../review/grade";
import { mulberry } from "../review/odds";
import { ENGINE } from "../review/solved";
import { dealFor } from "./deal";
import { askCall, askLead, followCall, isOpen, isWorth, withCall } from "./make";
import type { Ending, Question } from "./question";
import { answerOf } from "./question";
import type { Spec } from "./spec";
import { canonical, PRESETS } from "./spec";

export interface DrillMessage {
  key: string;
  /** The number of questions of the key there are to be; nothing is made when there are. */
  goal: number;
}

/** Raise the second part when questions come out differently; those made before are dropped. */
const DRILL_ENGINE = `${ENGINE}.1`;
/** Unanswered questions kept for a user: made again up to the second when below the first. */
const LOW = 12;
const FULL = 20;
/** Kept of every preset, for whoever starts it. */
const READY = 10;
/** Deals tried before a drill counts as asking for the impossible. */
const TRIES = 150_000;
/** Deals tried for a question worth asking. */
const ROUNDS = 8;
/** The same with the user waiting for it. */
const ROUNDS_NOW = 2;
/** Deals looked at for one whose answer is not plain from the start. */
const LOOKS = 20;
const DRILLS_MAX = 60;

const now = sql`(datetime('now'))`;

const pause = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

const chance = () => mulberry(crypto.getRandomValues(new Int32Array(1))[0]);

/** A question of the drill; the last one found when none was worth asking. Null: no such deal. */
async function make(spec: Spec, rounds = ROUNDS): Promise<Question | null> {
  const rand = chance();
  const solver = serverSolver();
  let last: Question | null = null;
  for (let i = 0; i < rounds; i++) {
    let dealt = dealFor(spec, rand, TRIES);
    for (let k = 1; k < LOOKS && spec.kind === "bid" && dealt && !isOpen(dealt); k++) {
      dealt = dealFor(spec, rand, TRIES) ?? dealt;
    }
    if (!dealt) {
      break;
    }
    const question =
      spec.kind === "bid"
        ? await askCall(solver, dealt, spec.unit, pause)
        : await askLead(solver, dealt, spec.unit, pause);
    last = question ?? last;
    if (question && isWorth(question)) {
      return question;
    }
  }
  return last;
}

const ofKey = (key: string) =>
  and(eq(drillQuestions.key, key), eq(drillQuestions.engine, DRILL_ENGINE));

async function madeOf(key: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(drillQuestions).where(ofKey(key));
  return row?.n ?? 0;
}

/** Asks the queue for as many more questions. */
async function ask(key: string, spec: Spec, more: number): Promise<void> {
  const [made, [stock]] = await Promise.all([
    madeOf(key),
    db
      .select({ goal: drillStocks.goal })
      .from(drillStocks)
      .where(
        and(
          eq(drillStocks.key, key),
          eq(drillStocks.engine, DRILL_ENGINE),
          // Asked long ago and not come: lost.
          sql`${drillStocks.askedAt} > datetime('now', '-5 minutes')`,
        ),
      ),
  ]);
  const from = Math.max(made, stock?.goal ?? 0);
  const goal = made + more;
  if (from >= goal) {
    return;
  }
  const row = { spec, engine: DRILL_ENGINE, goal, askedAt: now };
  await db
    .insert(drillStocks)
    .values({ key, ...row })
    .onConflictDoUpdate({ target: drillStocks.key, set: row });
  await Promise.all(
    Array.from({ length: goal - from }, (_, i) => queues.drills.send({ key, goal: from + i + 1 })),
  );
}

async function add(key: string | null, question: Question) {
  const [row] = await db
    .insert(drillQuestions)
    .values({ key, engine: DRILL_ENGINE, question })
    .returning({ id: drillQuestions.id });
  return { id: row.id, question };
}

/** Makes one question from the queue. */
export async function makeAhead({ key, goal }: DrillMessage): Promise<void> {
  const [[stock], made] = await Promise.all([
    db.select().from(drillStocks).where(eq(drillStocks.key, key)),
    madeOf(key),
  ]);
  if (!stock || made >= goal) {
    return;
  }
  const question = await make(stock.spec);
  if (question) {
    await add(key, question);
  }
}

/** Keeps questions of every preset ready, and drops those nobody will be asked any more. */
export async function tend(): Promise<void> {
  const answered = db.select({ id: drillAnswers.questionId }).from(drillAnswers);
  await db
    .delete(drillQuestions)
    .where(and(ne(drillQuestions.engine, DRILL_ENGINE), notInArray(drillQuestions.id, answered)));
  await db
    .delete(drillQuestions)
    .where(
      and(
        isNull(drillQuestions.key),
        lt(drillQuestions.createdAt, sql`datetime('now', '-1 day')`),
        notInArray(drillQuestions.id, answered),
      ),
    );
  for (const { spec } of PRESETS) {
    for (const unit of ["imp", "mp"] as const) {
      const wanted = { ...spec, unit };
      const key = canonical(wanted);
      const made = await madeOf(key);
      if (made < READY) {
        await ask(key, wanted, READY - made);
      }
    }
  }
}

/** The user's drill for the spec; "none" when no hand is like that, "full" at the limit. */
export async function openDrill(userId: string, spec: Spec): Promise<number | "none" | "full"> {
  const key = canonical(spec);
  const [known, [{ n }]] = await Promise.all([
    db
      .select({ id: drills.id })
      .from(drills)
      .where(and(eq(drills.userId, userId), eq(drills.key, key))),
    db.select({ n: count() }).from(drills).where(eq(drills.userId, userId)),
  ]);
  if (known.length === 0) {
    if (n >= DRILLS_MAX) {
      return "full";
    }
    if (!dealFor(spec, chance(), TRIES)) {
      return "none";
    }
  }
  const [row] = await db
    .insert(drills)
    .values({ userId, key, spec })
    .onConflictDoUpdate({ target: [drills.userId, drills.key], set: { usedAt: now } })
    .returning({ id: drills.id });
  return row.id;
}

export async function findDrill(userId: string, id: number) {
  const [row] = await db
    .select({ id: drills.id, key: drills.key, spec: drills.spec })
    .from(drills)
    .where(and(eq(drills.id, id), eq(drills.userId, userId)));
  return row ?? null;
}
type Drill = NonNullable<Awaited<ReturnType<typeof findDrill>>>;

export const deleteDrill = (userId: string, id: number) =>
  db.delete(drills).where(and(eq(drills.id, id), eq(drills.userId, userId)));

const SOUND = sql.raw("('good','best','fine','close')");

/** The user's drills, the last used first, with how they have gone. */
export const listDrills = (userId: string) =>
  db
    .select({
      id: drills.id,
      spec: drills.spec,
      answers: count(drillAnswers.id),
      sound: sql<number>`coalesce(sum(${drillAnswers.grade} in ${SOUND}), 0)`,
      // Questions from before there was a field have a loss of another kind (score.ts).
      loss: sql<
        number | null
      >`avg(case when coalesce(json_extract(${drillQuestions.question}, '$.odds.unit'), json_extract(${drillQuestions.question}, '$.counted'), json_extract(${drillQuestions.question}, '$.unit')) = 'mp' then null else ${drillAnswers.loss} end)`,
    })
    .from(drills)
    .leftJoin(drillAnswers, eq(drillAnswers.drillId, drills.id))
    .leftJoin(drillQuestions, eq(drillAnswers.questionId, drillQuestions.id))
    .where(eq(drills.userId, userId))
    .groupBy(drills.id)
    .orderBy(
      desc(sql`max(${drills.usedAt}, coalesce(max(${drillAnswers.createdAt}), ''))`),
      desc(drills.id),
    );

/** Questions handed out at a time. */
const AT_ONCE = 3;

/** The questions of the key the user has not answered. */
const openTo = (userId: string, key: string) =>
  and(
    ofKey(key),
    notInArray(
      drillQuestions.id,
      db
        .select({ id: drillAnswers.questionId })
        .from(drillAnswers)
        .where(eq(drillAnswers.userId, userId)),
    ),
  );

/** The next of the questions that have been made, without those the user has (`have`). */
export const questionsReady = (userId: string, key: string, have: Array<number> = []) =>
  db
    .select({ id: drillQuestions.id, question: drillQuestions.question })
    .from(drillQuestions)
    .where(
      and(openTo(userId, key), have.length > 0 ? notInArray(drillQuestions.id, have) : undefined),
    )
    .orderBy(asc(drillQuestions.id))
    .limit(AT_ONCE);

/**
 * The next questions. Has more made when they run low; `now`: the user is waiting, so one is made
 * at once when there is none.
 */
export async function questionsFor(
  userId: string,
  { key, spec }: Drill,
  have: Array<number>,
  now: boolean,
): Promise<Array<{ id: number; question: Question }>> {
  const [rows, [{ left }]] = await Promise.all([
    questionsReady(userId, key, have),
    db.select({ left: count() }).from(drillQuestions).where(openTo(userId, key)),
  ]);
  if (rows.length > 0 || !now) {
    if (left < LOW) {
      await ask(key, spec, FULL - left);
    }
    return rows;
  }
  // The one waited for first: those made ahead would only slow it down.
  const question = await make(spec, ROUNDS_NOW);
  if (!question) {
    return [];
  }
  const made = await add(key, question);
  await ask(key, spec, FULL);
  return [made];
}

async function findQuestion(id: number): Promise<Question | null> {
  const [row] = await db
    .select({ question: drillQuestions.question })
    .from(drillQuestions)
    .where(eq(drillQuestions.id, id));
  return row?.question ?? null;
}

/**
 * Keeps the user's first answer to a question. `question` comes back when the call had to be
 * compared first: the question with it. Null when there is no such question or choice.
 */
export async function saveAnswer(
  userId: string,
  drillId: number,
  questionId: number,
  choice: string,
): Promise<{ grade: Grade; question: Question | null } | null> {
  const question = await findQuestion(questionId);
  if (!question) {
    return null;
  }
  let found = answerOf(question, choice);
  let grown: Question | null = null;
  if (!found && question.kind === "bid") {
    grown = await withCall(serverSolver(), question, choice, pause);
    found = grown && answerOf(grown, choice);
    if (grown) {
      await db
        .update(drillQuestions)
        .set({ question: grown })
        .where(eq(drillQuestions.id, questionId));
    }
  }
  if (!found) {
    return null;
  }
  const { grade, loss } = found;
  await db
    .insert(drillAnswers)
    .values({ userId, drillId, questionId, choice, grade, loss })
    .onConflictDoNothing();
  return { grade, question: grown };
}

/** The auction after the user's call: their next decision, or how it ended. */
export async function goOn(
  questionId: number,
  choice: string,
): Promise<{ next: { id: number; question: Question } } | { ending: Ending } | null> {
  const question = await findQuestion(questionId);
  if (question?.kind !== "bid") {
    return null;
  }
  const found = await followCall(serverSolver(), question, choice, pause);
  if (!found) {
    return null;
  }
  return "kind" in found ? { next: await add(null, found) } : { ending: found };
}
