// PBN (Funbridge History Exporter 3.x) parser and writer. Pure functions: runs in the browser and in tests.
// One file holds one tournament; boards are grouped by FunbridgeTournamentId.
// writePbn writes the tags parsePbn reads, so an exported file imports back to the same data.

import type { Seat } from "./bridge";
import { nextSeat, parseAuction, sameSide } from "./bridge";

export type Family = "DAILY" | "SERIES" | "BP_CIRCUIT" | "OTHER";
export type BoardStatus = "PLAYED" | "PASSED_OUT" | "NO_CONTRACT_OR_PLAY";
export type Scoring = "MP" | "IMP" | "RAW";

export interface ParsedMatch {
  round: number;
  sourceMatchId: string;
  status: string;
  boards: number;
  opponentId: string | null;
  ourScore: number | null;
  theirScore: number | null;
  winnerId: string | null;
}

export interface ParsedBoard {
  boardNo: number;
  dealer: Seat;
  vulnerable: string;
  deal: string;
  status: BoardStatus;
  declarer: Seat | null;
  contract: string | null;
  tricks: number | null;
  score: number | null;
  rank: number | null;
  participantCount: number | null;
  rawScore: number | null;
  lead: string | null;
  auction: string | null;
  play: string | null;
  contractGroups: string | null;
  roundNumber: number | null;
  matchBoardNumber: number | null;
  impDelta: number | null;
  opponentContract: string | null;
  opponentRawScore: number | null;
  opponentTricks: number | null;
}

export interface ParsedTournament {
  sourceId: string;
  /** The BIC event this part was played in (FunbridgeParentEventId). */
  parentSourceId: string | null;
  /** The stage of that event: QUALIFIER | FINAL. */
  stage: string | null;
  name: string;
  date: string; // YYYY-MM-DD
  family: Family;
  kind: string | null;
  scoring: Scoring;
  heroSeat: Seat;
  boardCount: number;
  participantCount: number | null;
  rank: number | null;
  score: number | null;
  level: string | null;
  region: string | null;
  coefficient: string | null;
  awarded: number | null;
  period: string | null;
  periodStartAt: string | null;
  periodEndAt: string | null;
  outcome: string | null;
  endAt: string | null;
  playedAt: string | null;
  /** FunbridgeTournamentFinished: Funbridge has finished it, so no more results will come. */
  completed: boolean;
  matches: Array<ParsedMatch>;
  boards: Array<ParsedBoard>;
}

interface Game {
  tags: Map<string, string>;
  sections: Map<string, string>;
}

const TAG = /^\[(\w+)\s+"([^"]*)"\]\s*$/;

/** Split the text into games: tag pairs, plus the free text after Auction and Play. */
export function readGames(text: string): Array<Game> {
  const games: Array<Game> = [];
  let cur: Game | null = null;
  let section: string | null = null;
  for (const raw of text.replaceAll(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (line.startsWith("%")) {
      continue;
    }
    if (line === "") {
      if (cur && cur.tags.size > 0) {
        games.push(cur);
      }
      cur = null;
      section = null;
      continue;
    }
    const m = TAG.exec(line);
    if (m) {
      cur ??= { tags: new Map(), sections: new Map() };
      cur.tags.set(m[1], m[2]);
      section = m[1] === "Auction" || m[1] === "Play" ? m[1] : null;
      continue;
    }
    if (cur && section && line !== "*") {
      const prev = cur.sections.get(section);
      cur.sections.set(section, prev ? `${prev}\n${line}` : line);
    }
  }
  if (cur && cur.tags.size > 0) {
    games.push(cur);
  }
  return games;
}

const num = (v: string | undefined): number | null => {
  if (v === undefined || v === "" || v === "?") {
    return null;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: string | undefined): string | null =>
  v === undefined || v === "" || v === "?" ? null : v;
const seat = (v: string | undefined): Seat | null =>
  v === "N" || v === "E" || v === "S" || v === "W" ? v : null;

function family(v: string | undefined): Family {
  return v === "DAILY" || v === "SERIES" || v === "BP_CIRCUIT" ? v : "OTHER";
}

function scoring(v: string | undefined): Scoring {
  if (!v) {
    return "RAW";
  }
  if (v.startsWith("MP")) {
    return "MP";
  }
  if (v.startsWith("IMP")) {
    return "IMP";
  }
  return "RAW";
}

/**
 * The exporter marks a board NO_CONTRACT_OR_PLAY when it could not capture the play, even if the
 * contract and auction are there. A board with a contract counts as played here.
 */
function status(v: string | undefined, contract: string | null): BoardStatus {
  if (contract === "Pass") {
    return "PASSED_OUT";
  }
  if (contract && /^[1-7]/.test(contract)) {
    return "PLAYED";
  }
  if (v === "PLAYED" || v === "PASSED_OUT") {
    return v;
  }
  return "NO_CONTRACT_OR_PLAY";
}

function date(tags: Map<string, string>): string {
  const d = tags.get("Date");
  if (d && /^\d{4}\.\d{2}\.\d{2}$/.test(d)) {
    return d.replaceAll(".", "-");
  }
  const at = tags.get("FunbridgePlayedAt") ?? tags.get("FunbridgeEndAt");
  return at ? at.slice(0, 10) : "1970-01-01";
}

/** "round,matchId,status,boards,oppId,ourScore,theirScore,winnerId;…" */
export function parseKnockoutRounds(v: string | undefined): Array<ParsedMatch> {
  if (!v) {
    return [];
  }
  return v
    .split(";")
    .filter(Boolean)
    .map((part) => {
      const [round, matchId, st, boards, opp, ours, theirs, winner] = part.split(",");
      return {
        round: num(round) ?? 0,
        sourceMatchId: matchId ?? "",
        status: st ?? "",
        boards: num(boards) ?? 0,
        opponentId: str(opp),
        ourScore: num(ours),
        theirScore: num(theirs),
        winnerId: str(winner),
      };
    })
    .sort((a, b) => a.round - b.round);
}

function board(g: Game): ParsedBoard {
  const t = g.tags;
  const contract = str(t.get("Contract"));
  const auction = t.has("Auction")
    ? `${t.get("Auction")}\n${g.sections.get("Auction") ?? ""}`.trim()
    : null;
  return {
    boardNo: num(t.get("Board")) ?? 0,
    dealer: seat(t.get("Dealer")) ?? "N",
    vulnerable: t.get("Vulnerable") ?? "None",
    deal: t.get("Deal") ?? "",
    status: status(t.get("FunbridgeBoardStatus"), contract),
    declarer: seat(t.get("Declarer")) ?? declarerFromAuction(auction),
    contract,
    tricks: num(t.get("Result")),
    score: num(t.get("FunbridgeBoardScore")),
    rank: num(t.get("FunbridgeBoardRank")),
    participantCount: num(t.get("FunbridgeBoardParticipantCount")),
    rawScore: num(t.get("FunbridgeBoardRawScore")),
    lead: str(t.get("FunbridgeLead")),
    auction,
    play: t.has("Play") ? `${t.get("Play")}\n${g.sections.get("Play") ?? ""}`.trim() : null,
    contractGroups: str(t.get("FunbridgeContractGroups")),
    roundNumber: num(t.get("FunbridgeRoundNumber")),
    matchBoardNumber: num(t.get("FunbridgeMatchBoardNumber")),
    impDelta: num(t.get("FunbridgeImpDelta")),
    opponentContract: str(t.get("FunbridgeOpponentContract")),
    opponentRawScore: num(t.get("FunbridgeOpponentRawScore")),
    opponentTricks: num(t.get("FunbridgeOpponentTricks")),
  };
}

/** Parse one exported PBN file into tournaments (normally exactly one). */
export function parsePbn(text: string): Array<ParsedTournament> {
  const byId = new Map<string, Array<Game>>();
  for (const g of readGames(text)) {
    if (!g.tags.has("Deal")) {
      continue;
    }
    const id =
      g.tags.get("FunbridgeTournamentId") ??
      `${g.tags.get("Event") ?? ""}|${g.tags.get("Date") ?? ""}`;
    const list = byId.get(id) ?? [];
    list.push(g);
    byId.set(id, list);
  }
  const out: Array<ParsedTournament> = [];
  for (const [id, games] of byId) {
    const t = games[0].tags;
    // The first board that names a value wins (some tags are only on played boards).
    const pick = (k: string) =>
      games.map((g) => g.tags.get(k)).find((v) => v !== undefined && v !== "" && v !== "?");
    const boards = games.map(board).sort((a, b) => a.boardNo - b.boardNo);
    out.push({
      sourceId: id,
      parentSourceId: str(pick("FunbridgeParentEventId")),
      stage: str(pick("FunbridgeStage")),
      name: t.get("Event") ?? "Tournament",
      date: date(t),
      family: family(t.get("FunbridgeTournamentFamily")),
      kind: str(pick("FunbridgeKind")),
      scoring: scoring(pick("Scoring")),
      heroSeat: seat(t.get("FunbridgeHeroSeat")) ?? "S",
      boardCount: num(pick("FunbridgeBoardCount")) ?? boards.length,
      participantCount: num(pick("FunbridgeParticipantCount")),
      rank: num(pick("FunbridgeRank")),
      score: num(pick("FunbridgeTournamentScore")),
      level: str(pick("FunbridgeLevel")),
      region: str(pick("FunbridgeRegion")),
      coefficient: str(pick("FunbridgeCoefficient")),
      awarded: num(pick("FunbridgeAwarded")),
      period: str(pick("FunbridgePeriod")),
      periodStartAt: str(pick("FunbridgePeriodStartAt")),
      periodEndAt: str(pick("FunbridgePeriodEndAt")),
      outcome: str(pick("FunbridgeOutcome")),
      endAt: str(pick("FunbridgeEndAt")),
      playedAt: str(pick("FunbridgePlayedAt")),
      completed: pick("FunbridgeTournamentFinished") === "TRUE",
      matches: parseKnockoutRounds(pick("FunbridgeKnockoutRounds")),
      boards,
    });
  }
  return out;
}

/** The first player of the declaring side to name the final strain. */
export function declarerFromAuction(text: string | null): Seat | null {
  const a = parseAuction(text);
  if (!a) {
    return null;
  }
  let last = -1;
  a.calls.forEach((c, i) => {
    if (c.kind === "bid") {
      last = i;
    }
  });
  if (last < 0) {
    return null;
  }
  const final = a.calls[last];
  if (final.kind !== "bid") {
    return null;
  }
  const winner = nextSeat(a.dealer, last);
  for (let i = 0; i <= last; i++) {
    const c = a.calls[i];
    const who = nextSeat(a.dealer, i);
    if (c.kind === "bid" && c.strain === final.strain && sameSide(who, winner)) {
      return who;
    }
  }
  return winner;
}

/** Seat and enum fields widened to string, so rows read from the database fit as they are. */
type Widen<T> = {
  [K in keyof T]: T[K] extends string ? string : T[K] extends string | null ? string | null : T[K];
};

export type PbnTournament = Widen<Omit<ParsedTournament, "matches" | "boards">> & {
  matches: Array<ParsedMatch>;
  boards: Array<Widen<ParsedBoard>>;
};

const PBN_HEADER = [
  "% PBN 2.1",
  "% EXPORT",
  "%Content-type: text/x-pbn; charset=UTF-8",
  "% Opal export",
];

/** `[Key "value"]`, or nothing when the value is null. */
function tag(key: string, value: string | number | null): Array<string> {
  return value === null ? [] : [`[${key} "${value}"]`];
}

/** Auction / Play: the first line is the tag's value, the rest follow it as free text. */
function section(key: string, text: string | null): Array<string> {
  if (text === null) {
    return [];
  }
  const [first, ...rest] = text.split("\n");
  return [`[${key} "${first}"]`, ...rest];
}

/** Write one tournament as a PBN file that parsePbn reads back to the same tournament. */
export function writePbn(t: PbnTournament): string {
  // Like the exporter, every board carries the tournament's tags.
  // Knockout rounds: "round,matchId,status,boards,oppId,ourScore,theirScore,winnerId;…"
  const rounds = t.matches.map((m) =>
    [
      m.round,
      m.sourceMatchId,
      m.status,
      m.boards,
      m.opponentId ?? "",
      m.ourScore ?? "",
      m.theirScore ?? "",
      m.winnerId ?? "",
    ].join(","),
  );
  const common = [
    ...tag("Scoring", t.scoring === "RAW" ? null : t.scoring),
    ...tag("FunbridgeAwarded", t.awarded),
    ...tag("FunbridgeBoardCount", t.boardCount),
    ...tag("FunbridgeCoefficient", t.coefficient),
    ...tag("FunbridgeEndAt", t.endAt),
    ...tag("FunbridgeHeroSeat", t.heroSeat),
    ...tag("FunbridgeKind", t.kind),
    ...tag("FunbridgeKnockoutRounds", rounds.length > 0 ? rounds.join(";") : null),
    ...tag("FunbridgeLevel", t.level),
    ...tag("FunbridgeOutcome", t.outcome),
    ...tag("FunbridgeParticipantCount", t.participantCount),
    ...tag("FunbridgeParentEventId", t.parentSourceId),
    ...tag("FunbridgeStage", t.stage),
    ...tag("FunbridgePeriod", t.period),
    ...tag("FunbridgePeriodEndAt", t.periodEndAt),
    ...tag("FunbridgePeriodStartAt", t.periodStartAt),
    ...tag("FunbridgePlayedAt", t.playedAt),
    ...tag("FunbridgeRank", t.rank),
    ...tag("FunbridgeRegion", t.region),
    ...tag("FunbridgeTournamentFamily", t.family),
    ...tag("FunbridgeTournamentFinished", t.completed ? "TRUE" : "FALSE"),
    ...tag("FunbridgeTournamentId", t.sourceId),
    ...tag("FunbridgeTournamentScore", t.score),
  ];
  const games = t.boards.map((b) =>
    [
      ...tag("Event", t.name),
      ...tag("Site", "Funbridge"),
      ...tag("Date", t.date.replaceAll("-", ".")),
      ...tag("Board", b.boardNo),
      ...tag("Dealer", b.dealer),
      ...tag("Vulnerable", b.vulnerable),
      ...tag("Deal", b.deal),
      ...tag("Declarer", b.declarer),
      ...tag("Contract", b.contract),
      ...tag("Result", b.tricks),
      ...common,
      ...tag("FunbridgeBoardParticipantCount", b.participantCount),
      ...tag("FunbridgeBoardRank", b.rank),
      ...tag("FunbridgeBoardRawScore", b.rawScore),
      ...tag("FunbridgeBoardScore", b.score),
      ...tag("FunbridgeBoardStatus", b.status),
      ...tag("FunbridgeContractGroups", b.contractGroups),
      ...tag("FunbridgeImpDelta", b.impDelta),
      ...tag("FunbridgeLead", b.lead),
      ...tag("FunbridgeMatchBoardNumber", b.matchBoardNumber),
      ...tag("FunbridgeOpponentContract", b.opponentContract),
      ...tag("FunbridgeOpponentRawScore", b.opponentRawScore),
      ...tag("FunbridgeOpponentTricks", b.opponentTricks),
      ...tag("FunbridgeRoundNumber", b.roundNumber),
      // Sections last: their free text runs until the next tag or blank line.
      ...section("Auction", b.auction),
      ...section("Play", b.play),
    ].join("\n"),
  );
  return `${[PBN_HEADER.join("\n"), ...games].join("\n\n")}\n`;
}

/** File name for an exported tournament, unique per user: `2025-09-04_7119.pbn`. */
export function pbnFileName(t: { date: string; sourceId: string }): string {
  return `${t.date}_${t.sourceId.replaceAll(/[^\w.-]+/g, "_")}.pbn`;
}
