import { userTable } from "@auth-schema";
import { sql } from "void/db";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "void/schema-d1";
import type { Claim, ReadCard } from "../src/lib/review/info";
import type { Tally } from "../src/lib/review/grade";
import type { DoubleDummy } from "../src/lib/review/figures";
import type { Guesses } from "../src/lib/review/guess";
import type { Odds } from "../src/lib/review/odds";
import type { DecisionKey, Review } from "../src/lib/review/prompt";
import type { Solved } from "../src/lib/review/solved";
import type { Question } from "../src/lib/drill/question";
import type { Spec } from "../src/lib/drill/spec";
import type { Grade } from "../src/lib/review/grade";
import type { TagColor, TagIcon } from "../src/lib/tag-looks";

// Tournament → match (knockout rounds; empty for other kinds) → board.
// Rows come from the Funbridge History Exporter's PBN. Re-importing a tournament replaces it.

export const tournaments = sqliteTable(
  "tournaments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    source: text("source").notNull().default("funbridge"),
    sourceId: text("source_id").notNull(),
    // FunbridgeParentEventId: the BIC event a part was played in; Funbridge lists only the event.
    parentSourceId: text("parent_source_id"),
    // FunbridgeStage of such a part: QUALIFIER | FINAL. Null for events played as one stage.
    stage: text("stage"),
    name: text("name").notNull(),
    date: text("date").notNull(), // YYYY-MM-DD
    family: text("family").notNull(), // DAILY | SERIES | BP_CIRCUIT | OTHER
    kind: text("kind"), // FEDERAL | KNOCKOUT
    scoring: text("scoring").notNull(), // MP | IMP | RAW
    heroSeat: text("hero_seat").notNull().default("S"),
    boardCount: integer("board_count").notNull(),
    playedBoardCount: integer("played_board_count").notNull(),
    allPlayed: integer("all_played", { mode: "boolean" }).notNull(),
    participantCount: integer("participant_count"),
    rank: integer("rank"),
    score: real("score"),
    level: text("level"),
    region: text("region"),
    coefficient: text("coefficient"),
    awarded: real("awarded"),
    periodStartAt: text("period_start_at"),
    periodEndAt: text("period_end_at"),
    outcome: text("outcome"),
    endAt: text("end_at"),
    playedAt: text("played_at"),
    // FunbridgeTournamentFinished: finished in Funbridge, so the exporter need not send it again.
    completed: integer("completed", { mode: "boolean" }).notNull().default(false),
    importedAt: text("imported_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [
    uniqueIndex("tournaments_user_source_idx").on(t.userId, t.source, t.sourceId),
    index("tournaments_user_date_idx").on(t.userId, t.date),
  ],
);

export const matches = sqliteTable(
  "matches",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    sourceMatchId: text("source_match_id").notNull(),
    status: text("status").notNull(),
    boards: integer("boards").notNull(),
    opponentId: text("opponent_id"),
    ourScore: real("our_score"),
    theirScore: real("their_score"),
    winnerId: text("winner_id"),
  },
  (t) => [index("matches_tournament_idx").on(t.tournamentId)],
);

export const boards = sqliteTable(
  "boards",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    boardNo: integer("board_no").notNull(),
    dealer: text("dealer").notNull(),
    vulnerable: text("vulnerable").notNull(),
    deal: text("deal").notNull(),
    status: text("status").notNull(), // PLAYED | PASSED_OUT | NO_CONTRACT_OR_PLAY
    declarer: text("declarer"),
    contract: text("contract"),
    tricks: integer("tricks"),
    score: real("score"),
    rank: integer("rank"),
    participantCount: integer("participant_count"),
    rawScore: integer("raw_score"),
    lead: text("lead"),
    auction: text("auction"),
    play: text("play"),
    contractGroups: text("contract_groups"),
    roundNumber: integer("round_number"),
    matchBoardNumber: integer("match_board_number"),
    impDelta: real("imp_delta"),
    opponentContract: text("opponent_contract"),
    opponentRawScore: integer("opponent_raw_score"),
    opponentTricks: integer("opponent_tricks"),
  },
  (t) => [index("boards_tournament_idx").on(t.tournamentId, t.boardNo)],
);

// Personal API tokens: the Funbridge History Exporter sends PBN to /api/import with one.
// Only the SHA-256 of the token is stored; the token itself is shown once when created.
export const apiTokens = sqliteTable(
  "api_tokens",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    hint: text("hint").notNull(), // last 4 characters, to tell tokens apart
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    lastUsedAt: text("last_used_at"),
  },
  (t) => [
    uniqueIndex("api_tokens_hash_idx").on(t.tokenHash),
    index("api_tokens_user_idx").on(t.userId),
  ],
);

// One row per Claude call (failed ones too), for the monthly budget and the usage table.
export const claudeUsage = sqliteTable(
  "claude_usage",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    model: text("model").notNull(),
    effort: text("effort").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    cacheWriteTokens: integer("cache_write_tokens").notNull(),
    cacheReadTokens: integer("cache_read_tokens").notNull(),
    costUsd: real("cost_usd").notNull(),
    ok: integer("ok", { mode: "boolean" }).notNull(),
    error: text("error"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [
    index("claude_usage_created_idx").on(t.createdAt),
    index("claude_usage_user_idx").on(t.userId, t.id),
  ],
);

// The verdicts on a board as the user played it, computed after the import, and Claude's words on them
// once asked for. Keyed by what was played, not by the board's row: re-importing a tournament
// replaces its rows, and the review still fits the same play.
export const boardReviews = sqliteTable(
  "board_reviews",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    boardKey: text("board_key").notNull(), // SHA-256 of the deal, the auction, the play and the user's seat
    // What each call shows by the systems (review/system.ts); as Claude read it in older reviews.
    reading: text("reading", { mode: "json" }).$type<Array<ReadCard>>().notNull(),
    // No longer written: what Claude named to compare calls with before the systems did.
    alternatives: text("alternatives", { mode: "json" }).$type<Array<unknown>>(),
    review: text("review", { mode: "json" }).$type<Review>(), // null in rows Claude's reading left unfinished
    // The doubtful decisions counted (tallyOf), for the lists; null in older reviews.
    tally: text("tally", { mode: "json" }).$type<Tally>(),
    // The ENGINE the numbers were computed with (review/solved.ts); null in older reviews.
    engine: integer("engine"),
    claims: text("claims", { mode: "json" }).$type<Array<Claim>>(), // the ledger the review cites by id
    // The sheet the review was written from, so that questions about it see what Claude saw. Null
    // where Claude has written none, and in reviews from before questions could be asked.
    sheet: text("sheet"),
    // The odds of each decision the review was written from, in the order of the play.
    odds: text("odds", { mode: "json" }).$type<Array<Odds>>(),
    model: text("model").notNull(), // who wrote it: a Claude model, or AUTO (review/solved.ts)
    costUsd: real("cost_usd").notNull(), // estimated cost of every call made for this board
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [uniqueIndex("board_reviews_user_key_idx").on(t.userId, t.boardKey)],
);

// What the board page shows beside the review (review/figures.ts), computed with it. Also of boards
// that cannot be reviewed, hence apart from the reviews; under the same key.
export const boardFigures = sqliteTable(
  "board_figures",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    boardKey: text("board_key").notNull(),
    version: integer("version").notNull(), // the FIGURES they were computed with
    double: text("double", { mode: "json" }).$type<DoubleDummy>().notNull(),
    guesses: text("guesses", { mode: "json" }).$type<Guesses>().notNull(),
  },
  (t) => [uniqueIndex("board_figures_user_key_idx").on(t.userId, t.boardKey)],
);

// Boards waiting for their verdicts or being computed (review/backlog.ts), with what there is so
// far: a board can take longer than a Worker may run at a time. Gone once the verdicts are saved.
export const boardWork = sqliteTable(
  "board_work",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    boardKey: text("board_key").notNull(),
    engine: integer("engine").notNull(),
    solved: text("solved", { mode: "json" }).$type<Solved>(), // null before the first decision
    // How often it was started since it last got anywhere.
    tries: integer("tries").notNull().default(1),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [uniqueIndex("board_work_user_key_idx").on(t.userId, t.boardKey)],
);

// The user's questions about a decision of a review and Claude's answers. They belong to the
// review written at `reviewedAt` (board_reviews.updated_at) and are deleted when the board is
// read or reviewed again.
export const reviewQuestions = sqliteTable(
  "review_questions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    boardKey: text("board_key").notNull(),
    reviewedAt: text("reviewed_at").notNull(),
    decision: text("decision").$type<DecisionKey>().notNull(),
    question: text("question").notNull(),
    answer: text("answer").notNull(),
    costUsd: real("cost_usd").notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [index("review_questions_user_key_idx").on(t.userId, t.boardKey)],
);

// The user's own tags: a name with an icon and a colour (src/lib/tag-looks.ts).
export const tags = sqliteTable(
  "tags",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    icon: text("icon").$type<TagIcon>().notNull(),
    color: text("color").$type<TagColor>().notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [uniqueIndex("tags_user_name_idx").on(t.userId, t.name)],
);

// What a tag is on: a tournament by its source ID, or a board of it by its number (-1 stands for
// the tournament itself). Not by row: importing a tournament again replaces its rows.
export const tagLinks = sqliteTable(
  "tag_links",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
    sourceId: text("source_id").notNull(),
    boardNo: integer("board_no").notNull(),
  },
  (t) => [uniqueIndex("tag_links_target_idx").on(t.tagId, t.sourceId, t.boardNo)],
);

// The user's drills: what is dealt (src/lib/drill/spec.ts). The same one is kept once.
export const drills = sqliteTable(
  "drills",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    key: text("key").notNull(), // the spec in one form (canonical): the same key, the same questions
    spec: text("spec", { mode: "json" }).$type<Spec>().notNull(),
    usedAt: text("used_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [uniqueIndex("drills_user_key_idx").on(t.userId, t.key)],
);

// Questions made ahead (src/lib/drill/store.ts), for whoever drills the same thing.
export const drillQuestions = sqliteTable(
  "drill_questions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    key: text("key"), // null: the next decision of an auction the user went on with
    engine: text("engine").notNull(), // the DRILL_ENGINE it was made with
    question: text("question", { mode: "json" }).$type<Question>().notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [index("drill_questions_key_idx").on(t.key, t.engine)],
);

// How many questions of a key have been asked of the queue, so that none is asked for twice.
export const drillStocks = sqliteTable("drill_stocks", {
  key: text("key").primaryKey(),
  spec: text("spec", { mode: "json" }).$type<Spec>().notNull(),
  engine: text("engine").notNull(),
  goal: integer("goal").notNull(),
  askedAt: text("asked_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const drillAnswers = sqliteTable(
  "drill_answers",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    drillId: integer("drill_id")
      .notNull()
      .references(() => drills.id, { onDelete: "cascade" }),
    questionId: integer("question_id")
      .notNull()
      .references(() => drillQuestions.id, { onDelete: "cascade" }),
    choice: text("choice").notNull(), // "2H", or a card: "SK"
    grade: text("grade").$type<Grade>().notNull(),
    loss: real("loss").notNull(), // in the unit the drill is scored in
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [
    uniqueIndex("drill_answers_user_question_idx").on(t.userId, t.questionId),
    index("drill_answers_drill_idx").on(t.drillId),
  ],
);

// The user's answers to the exercises of the lessons (src/lib/lessons/), every one of them.
export const lessonAnswers = sqliteTable(
  "lesson_answers",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    lesson: text("lesson").notNull(), // Lesson.id
    exercise: text("exercise").notNull(), // exerciseKey (src/lib/lessons/progress.ts)
    choice: text("choice").notNull(),
    right: integer("right", { mode: "boolean" }).notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [index("lesson_answers_user_lesson_idx").on(t.userId, t.lesson)],
);

// The lessons the user has passed. Kept apart from what it took, for a drill may be deleted.
export const lessonPasses = sqliteTable(
  "lesson_passes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    lesson: text("lesson").notNull(),
    passedAt: text("passed_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [uniqueIndex("lesson_passes_user_lesson_idx").on(t.userId, t.lesson)],
);
