import { userTable } from "@auth-schema";
import { sql } from "void/db";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "void/schema-d1";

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
