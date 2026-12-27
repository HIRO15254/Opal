import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { localSolver } from "../scripts/solver";
import {
  fieldContracts,
  fieldTricks,
  parseContract,
  parseContractGroups,
  parseDeal,
  parsePlay,
  SEATS,
  toSeat,
} from "../src/lib/bridge";
import { parsePbn } from "../src/lib/pbn";
import type { DdCard } from "../src/lib/review/dd";
import { analysePlay } from "../src/lib/review/dd";
import type { BoardFacts } from "../src/lib/review/facts";
import { buildFacts } from "../src/lib/review/facts";
import type { Hand, Info, ReadCard, Shows } from "../src/lib/review/info";
import { buildInfo, fits } from "../src/lib/review/info";
import type { LearnedEntry } from "../src/lib/review/knowledge";
import { cardText, ruleById, SAYC, selectKnowledge } from "../src/lib/review/knowledge";
import { agreementsAt, frenchLeadFrom, leadFrom, returnFrom } from "../src/lib/review/leads";
import { parseIngest } from "../src/lib/review/learn";
import type { Drawn } from "../src/lib/review/draw";
import type { Odds } from "../src/lib/review/odds";
import { gradeOfCall, gradeOfCard, gradeOfLoss } from "../src/lib/review/grade";
import { fieldAround, worthIn } from "../src/lib/review/field";
import { analyseOdds, explain, judge, rankCards, sizeOf } from "../src/lib/review/odds";
import { meanOf, pointLikeness, sampler } from "../src/lib/review/sample";
import { parseReview } from "../src/lib/review/prompt";
import type { Sim } from "../src/lib/review/sim";
import { choiceAt, simulateCall } from "../src/lib/review/sim";
import { against, contractScore, imps } from "../src/lib/score";

// South defends 1NT by East (1C - 1H - 1NT): leads D8, wins the DA at trick 2 when North returns
// the D5, then switches to clubs (#9 CK) and later cashes the SA (#17).
const [tournament] = parsePbn(
  readFileSync(new URL("./fixtures/daily.pbn", import.meta.url), "utf8"),
);
const board = tournament.boards[0];

// What an agent reads from this auction; ids I1-I4 in this order, I5 is North's diamond return.
const read: Array<ReadCard> = [
  {
    call: 1,
    certainty: "agreed",
    note: "1C opening",
    shows: {
      hcp: [12, 21],
      length: { S: [0, 4], H: [0, 4], C: [3, 13] },
      either: [{ compare: [["C", ">", "D"]] }, { length: { C: [3, 3], D: [3, 3] } }],
    },
  },
  {
    call: 3,
    certainty: "agreed",
    note: "1H response",
    shows: { hcp: [5, 37], length: { H: [4, 13] } },
  },
  {
    call: 5,
    certainty: "agreed",
    note: "1NT rebid",
    shows: { hcp: [12, 14], balanced: true, length: { S: [0, 3], H: [0, 3] } },
  },
  { call: 7, certainty: "agreed", note: "pass of 1NT", shows: { hcp: [5, 10] } },
];

let cards: Array<DdCard>;
let info: Info;
let odds: Array<Odds>;
let facts: BoardFacts;
const solver = localSolver();

beforeAll(async () => {
  const strain = parseContract(board.contract)?.strain ?? "NT";
  cards = analysePlay(solver, {
    deal: board.deal,
    trump: strain,
    declarer: toSeat(board.declarer, "E"),
    tricks: parsePlay(board.play, strain),
  });
  const built = buildInfo({ board, hero: tournament.heroSeat, cards, read });
  if (!built) {
    throw new Error("fixture board has nothing to review");
  }
  info = built;
  odds = [...(await analyseOdds(solver, info, "imp", 40)).values()];
  facts = buildFacts({ info, scoring: tournament.scoring, odds, sims: [] });
}, 240_000);

describe("analysePlay", () => {
  it("finds the cards that cost a trick and what would have kept it", () => {
    expect(cards).toHaveLength(24);
    const costly = cards.filter((c) => c.cost > 0);
    expect(costly.map((c) => `#${c.n} ${c.seat} ${c.card}`)).toEqual(["#9 S CK", "#17 S SA"]);
    const [switched] = costly;
    expect(switched).toMatchObject({ trick: 3, before: 7, after: 8, cost: 1 });
    // Continuing diamonds holds declarer to seven tricks; any club gives the eighth.
    expect(switched.options.find((o) => o.card === "DJ")?.tricks).toBe(7);
    expect(switched.options.find((o) => o.card === "CQ")?.tricks).toBe(8);
    expect(switched.options.map((o) => o.card).sort()).toEqual([...switched.legal].sort());
  });

  it("lists only the led suit as legal when the player can follow", () => {
    // Trick 2: North returns a diamond, South holds AJ7 after leading the 8.
    expect(cards[6]).toMatchObject({ seat: "S", card: "DA", legal: ["DA", "DJ", "D7"] });
  });

  it("covers the forced last trick of a board played to the end", () => {
    // 4H by South, all 13 tricks played: the solver's trace stops after trick 12.
    const full = analysePlay(solver, {
      deal: "E:J64.J64.A752.AJ5 K2.AKT2.KQ83.987 T8753.Q7.J.QT632 AQ9.9853.T964.K4",
      trump: "H",
      declarer: "S",
      tricks: parsePlay(
        "W\nDJ D4 DA D3\nH7 D6 D2 DK\nS3 SA S4 S2\nHQ H3 H4 HA\nC2 H5 H6 HK\nS5 H8 HJ HT\nS7 S9 S6 SK\nC3 CK CA C7\nS8 DT D7 D8\nST SQ SJ C8\nC6 D9 D5 DQ\nCT C4 C5 C9\nCQ H9 CJ H2",
        "H",
      ),
    });
    expect(full).toHaveLength(52);
    // The review endpoint rejects a card without a trick count (it was undefined / NaN).
    expect(full.every((c) => [c.before, c.after, c.cost].every(Number.isFinite))).toBe(true);
    expect(full.slice(48).map((c) => [c.before, c.after, c.cost])).toEqual(
      Array.from({ length: 4 }, () => [8, 8, 0]),
    );
  });
});

describe("lead agreements", () => {
  it.each([
    ["AJ87", false, "7", "L1"], // fourth best with an honor
    ["9532", false, "5", "L2"], // second highest without one
    ["KQ52", true, "K", "L4"], // top of touching honors against a suit
    ["KQ52", false, "2", "L1"], // two honors are not a sequence against notrump
    ["KQT5", false, "K", "L4"],
    ["KJT3", false, "J", "L5"], // top of an interior sequence
    ["QJ5", false, "Q", "L4"],
    ["Q52", false, "2", "L3"],
    ["852", true, "2", "L3"],
    ["852", false, "8", "L3"],
    ["AK5", true, "A", "L4"],
    ["95", false, "9", "L6"],
  ])("leads from %s (suit contract: %s) the %s by %s", (holding, suitContract, rank, rule) => {
    expect(leadFrom(holding, suitContract)).toEqual({ rank, rule });
  });

  it("shows a section an older review cites as its rules together", () => {
    expect(ruleById(SAYC, "S12-2")?.title).toBe("1NT オーバーコール");
    const section = ruleById(SAYC, "S12");
    expect(section?.title).toBe("相手のオープニングのあと");
    expect(section?.body).toContain("1NT オーバーコール：");
    expect(section?.body).toContain("マイケルズ：");
    expect(ruleById(SAYC, "constructor")).toBeNull();
  });

  it("lists each section once, above its rules", () => {
    const text = cardText(SAYC);
    expect(text.split("\n").filter((l) => l.startsWith("S12 "))).toEqual([
      "S12 相手のオープニングのあと",
    ]);
    expect(text.indexOf("S12 ")).toBeLessThan(text.indexOf("[S12-1]"));
  });

  it("names only rules the system card has", () => {
    const ids = new Set(SAYC.rules.map((r) => r.id));
    expect(
      ["L1", "L2", "L3", "L4", "L5", "L6", "D1", "D2", "D3", "D4"].every((id) => ids.has(id)),
    ).toBe(true);
  });

  it("returns the top of two cards left and the original fourth best of more", () => {
    expect(returnFrom("95")).toBe("9");
    expect(returnFrom("965")).toBe("5");
  });

  // Funbridge's robots in East-West, with the French Federation's examples.
  it.each([
    ["AT853", false, "5"], // fourth best with an honor against notrump
    ["QJ53", false, "3"],
    ["K73", false, "7"], // the middle card from three headed by an honor
    ["9875", false, "8"], // the second highest from small cards
    ["853", false, "8"],
    ["K7543", true, "3"], // pair-impair: the lowest from an odd number
    ["T87", true, "7"],
    ["Q652", true, "5"], // from four, the third best with an honor
    ["KT43", true, "4"],
    ["9763", true, "7"], // and the second best without one
    ["K87652", true, "5"], // from six, the fifth best with an honor
    ["987542", true, "7"], // and the third best without one
    ["84", true, "8"],
    ["AK", true, "K"], // the king from AK doubleton
    ["AK5", true, "A"],
    ["KQ52", true, "K"],
  ])("the opponents lead from %s (suit contract: %s) the %s", (holding, suitContract, rank) => {
    expect(frenchLeadFrom(holding, suitContract)).toBe(rank);
  });
});

// South defends; East declares, so West is dummy and North is partner.
const at = (o: Partial<Parameters<typeof agreementsAt>[0]>) =>
  agreementsAt({
    hand: { S: "KQ5", H: "J842", D: "T7", C: "" },
    seat: "S",
    trumps: null,
    sofar: [],
    leads: [],
    gone: [],
    ...o,
  });

describe("carding agreements", () => {
  it("on a later lead: the agreed card in a new suit, the return in partner's, none in theirs", () => {
    const leads = [
      { seat: "N" as const, suit: "D" as const },
      { seat: "E" as const, suit: "H" as const },
    ];
    expect(at({ leads }).agreements).toEqual([
      { suit: "S", allowed: ["SK"], rule: "L4" },
      { suit: "D", allowed: ["DT"], rule: "D1" },
    ]);
  });

  it("third on partner's lead with equal honors that win: never the higher of them", () => {
    const hand = { S: "", H: "KQ3", D: "", C: "" };
    const sofar = [
      { seat: "N" as const, card: "H4" },
      { seat: "E" as const, card: "H7" },
    ];
    expect(at({ hand, sofar })).toEqual({
      agreements: [{ suit: "H", allowed: ["HQ", "H3"], rule: "D2" }],
      attitude: true,
    });
    // The queen is gone, so the king and the jack are equal.
    expect(at({ hand: { ...hand, H: "KJ3" }, sofar, gone: ["HQ"] }).agreements[0]?.allowed).toEqual(
      ["HJ", "H3"],
    );
    // Second hand took the trick with the ace: nothing to win, only a signal.
    expect(at({ hand, sofar: [sofar[0], { seat: "E", card: "HA" }] })).toEqual({
      agreements: [],
      attitude: true,
    });
  });

  it("gives count on declarer's first round of a side suit with small cards only", () => {
    const lead = [{ seat: "E" as const, card: "C2" }];
    const count = (C: string, o: Partial<Parameters<typeof agreementsAt>[0]> = {}) =>
      at({ hand: { S: "", H: "", D: "", C }, sofar: lead, ...o }).agreements;
    expect(count("8643")).toEqual([{ suit: "C", allowed: ["C8", "C6", "C4"], rule: "D3" }]);
    expect(count("864")).toEqual([{ suit: "C", allowed: ["C4"], rule: "D3" }]);
    expect(count("Q84")).toEqual([]);
    expect(count("864", { gone: ["C5"] })).toEqual([]);
    expect(count("864", { trumps: "C" })).toEqual([]);
  });

  it("leaves a discard to the review as an attitude signal", () => {
    const sofar = [{ seat: "E" as const, card: "C2" }];
    expect(at({ sofar })).toEqual({ agreements: [], attitude: true });
  });
});

describe("fits", () => {
  const east = { S: "K86", H: "A83", D: "T3", C: "AJT76" };

  it("accepts the hand a claim describes", () => {
    expect(read.filter((r) => r.call !== 3 && r.call !== 7).every((r) => fits(east, r.shows))).toBe(
      true,
    );
  });

  const cases: Array<[string, Hand, Shows]> = [
    ["points outside the range", east, { hcp: [15, 17] }],
    ["a suit too long", east, { length: { C: [0, 4] } }],
    ["a singleton in a balanced hand", { ...east, D: "T", C: "AJT762" }, { balanced: true }],
    ["a suit that is not the longer one", east, { compare: [["D", ">", "C"]] }],
    ["none of the alternative hand types", east, { either: [{ hcp: [0, 5] }, { hcp: [20, 37] }] }],
    ["a holding that is not listed", east, { holding: { suit: "D", anyOf: ["T32", "T"] } }],
  ];
  it.each(cases)("rejects %s", (_, hand, shows) => {
    expect(fits(hand, shows)).toBe(false);
  });
});

describe("buildInfo", () => {
  it("marks only the user's calls and cards when defending", () => {
    expect(info.calls.filter((c) => c.hero).map((c) => c.n)).toEqual([2, 6]);
    expect(new Set(info.cards.filter((c) => c.hero).map((c) => c.seat))).toEqual(new Set(["S"]));
    expect(info.views.map((v) => v.n)).toEqual([1, 7, 9, 14, 17, 21]);
  });

  it("treats declarer's and dummy's cards as the user's when their side declares", () => {
    const declaring = buildInfo({
      board: { ...board, declarer: "N", contract: "1NT" },
      hero: "S",
      cards,
      read: [],
    });
    expect(new Set(declaring?.cards.filter((c) => c.hero).map((c) => c.seat))).toEqual(
      new Set(["N", "S"]),
    );
  });

  it("turns partner's return of the suit into the holdings it can come from", () => {
    // North won the DQ and returned the D5; the D9, D6 and D3 were still unseen.
    const claim = info.claims.find((c) => c.phase === "play");
    expect(claim).toMatchObject({ id: "I5", seat: "N", certainty: "inferred", n: 5 });
    expect(new Set(claim?.shows.holding?.anyOf)).toEqual(new Set(["Q5", "Q53", "Q965", "Q9653"]));
  });

  it("records what the user saw and knew at each decision", () => {
    const [lead, , switched, , cash] = info.views;
    // Before dummy comes down three hands are hidden and the lead agreements apply.
    expect(lead.hidden.map((h) => h.seat)).toEqual(["N", "E", "W"]);
    expect(lead.agreements.map((g) => [g.allowed, g.rule])).toEqual([
      [["S2"], "L3"],
      [["H9"], "L6"],
      [["D7"], "L1"],
      [["C2"], "L1"],
    ]);
    expect(lead.claims).toEqual(["I1", "I2", "I3", "I4"]);
    expect(switched.visible).toEqual([
      { seat: "S", hand: { S: "AT2", H: "95", D: "J7", C: "KQ32" } },
      { seat: "W", hand: { S: "QJ9", H: "KT72", D: "K", C: "984" } },
    ]);
    expect(switched.hidden).toEqual([
      { seat: "N", left: 11, played: ["DQ", "D5"], out: [] },
      { seat: "E", left: 11, played: ["DT", "D3"], out: [] },
    ]);
    expect(switched.unseen).toHaveLength(22);
    expect(switched.won).toEqual({ declarer: 0, defence: 2 });
    expect(switched.claims).toContain("I5");
    // North threw a spade on the second club.
    expect(cash.hidden[0].out).toEqual(["C"]);
  });
});

describe("analyseOdds", () => {
  it("draws the same deals for the same decision every time", async () => {
    const late = { ...info, views: info.views.slice(4) };
    expect([...(await analyseOdds(solver, late, "imp", 40)).values()]).toEqual(odds.slice(4));
  });

  it("draws more deals only while the played card's verdict is open, up to four times", () => {
    // Half of the deals before dummy is seen.
    expect(odds[0].deals).toBeGreaterThanOrEqual(20);
    expect(odds[0].deals).toBeLessThanOrEqual(80);
    for (const o of odds.slice(1)) {
      expect(o.unit).toBe("imp");
      expect(o.deals).toBeGreaterThanOrEqual(40);
      expect(o.deals).toBeLessThanOrEqual(160);
    }
  });

  it("says on which layout a card that loses does so", () => {
    // #17: South cashes the SA instead of going on with diamonds.
    const why = judgedAt(17)?.why;
    expect(why && judgedAt(17)?.indicated).toContain(why?.against);
    expect(why?.loss).toBeGreaterThan(Math.max(0, why?.otherwise ?? 0));
    expect(why?.share).toBeGreaterThan(0);
    expect(why?.example.best).toBeGreaterThan(why?.example.played ?? 13);
    expect(why?.example.hands.map((h) => h.seat).sort()).toEqual(["E", "N"]);
  });

  it("deals the hidden hands only cards that fit what was seen and claimed", () => {
    // After North showed out, the club North was dealt is the one already played.
    const north = odds[4].seats.find((s) => s.seat === "N");
    expect(north?.lengths.find((l) => l.suit === "C")).toEqual({ suit: "C", length: 1, chance: 1 });
    // East opened and has 12-14 of the 17 missing points: the club ace is almost always there.
    expect(odds[2].honors.find((h) => h.card === "CA")).toMatchObject({ seat: "E" });
    expect(odds[2].honors.find((h) => h.card === "CA")?.chance).toBeGreaterThan(0.85);
    expect(odds[2].seats.find((s) => s.seat === "E")?.hcp[0]).toBeGreaterThanOrEqual(12);
  });

  it("values every legal card of each decision", () => {
    info.views.forEach((v, i) => {
      expect(odds[i].options.map((o) => o.card).sort()).toEqual(
        [...info.cards[v.n - 1].legal].sort(),
      );
    });
  });

  it("values a decision whose legal cards are all equivalent", async () => {
    // 3NT by North; East leads the C7 and South (dummy, the user) follows from C43. The solver
    // scores such a decision -2 without searching.
    const forced = {
      boardNo: 5,
      vulnerable: "NS",
      deal: "W:J976.A42.AQ9.962 A5.KJ75.J876.KQJ T83.98.T52.AT875 KQ42.QT63.K43.43",
      declarer: "N",
      contract: "3NT",
      auction: "W\nPass 1NT Pass 3NT\nPass Pass Pass",
      play: "E\nC7 C3 C9 CK\nCA C4 C6 CQ",
    };
    const played = analysePlay(solver, {
      deal: forced.deal,
      trump: "NT",
      declarer: "N",
      tricks: parsePlay(forced.play, "NT"),
    });
    const built = buildInfo({ board: forced, hero: "S", cards: played, read: [] });
    const hands = parseDeal(forced.deal);
    if (!built || !hands) {
      throw new Error("forced board has nothing to review");
    }
    hands.E.C = hands.E.C.replace("7", "");
    // Every hand shown, so the one deal drawn is the real one.
    const view = {
      ...built.views[0],
      visible: SEATS.map((seat) => ({ seat, hand: hands[seat] })),
      hidden: [],
      unseen: [],
    };
    expect(view).toMatchObject({ n: 2, seat: "S" });
    const [solved] = (await analyseOdds(solver, { ...built, views: [view] }, "imp", 1)).values();
    expect(Object.fromEntries(solved.options.map((o) => [o.card, o.tricks]))).toEqual({
      C3: played[1].before,
      C4: played[1].before,
    });
  });
});

const option = (card: string, loss: number, sure: number) => ({
  card,
  tricks: 6 - loss,
  goal: 0.5,
  loss,
  sure,
});

const judgedAt = (n: number) => facts.cards[n - 1].judged;

const pointsOf = (contract: string, vulnerable: boolean, tricks: number) => {
  const c = parseContract(contract);
  return c ? contractScore(c, vulnerable, tricks) : Number.NaN;
};

// A hidden hand of spades only, with every card dealt still held.
const spadesOnly = (spades: string): Drawn => {
  const h = { S: spades, H: "", D: "", C: "" };
  return { left: h, dealt: h };
};

describe("scoring", () => {
  it.each([
    ["4S", false, 10, 420],
    ["4S", true, 10, 620],
    ["3NT", false, 10, 430],
    ["2H", false, 10, 170],
    ["4SX", true, 8, -500],
    ["4SX", false, 7, -500],
    ["1NTXX", true, 7, 760],
    ["2HX", false, 9, 570],
    ["6NT", true, 12, 1440],
    ["7C", false, 13, 1440],
    ["3NT", true, 8, -100],
  ])("scores %s (vulnerable: %s) with %i tricks as %i", (contract, vulnerable, tricks, points) => {
    expect(pointsOf(contract, vulnerable, tricks)).toBe(points);
  });

  it("turns a difference in points into IMPs", () => {
    expect([10, 20, 50, 420, -620, 4000].map(imps)).toEqual([0, 1, 2, 9, -12, 24]);
  });

  it("counts only who did better at matchpoints", () => {
    expect([against("mp", 430, 420), against("mp", -50, 400), against("mp", 90, 90)]).toEqual([
      1, -1, 0,
    ]);
    expect(against("imp", 400, -50)).toBe(10);
  });
});

// Whether the king is with the first hand, as a point.
const kings = (count: number, king: (i: number) => boolean) =>
  Array.from({ length: count }, (_, i) => [king(i) ? 3 : 0]);
const share = (all: Array<Array<number>>, at: Array<number>) =>
  at.filter((i) => all[i][0] === 3).length / at.length;

describe("sampler", () => {
  it("解くディールを、全体の割合どおりに選ぶ", () => {
    const all = kings(200, (i) => i % 4 > 0);
    const sample = sampler(pointLikeness(), 200);
    sample.add(all);
    const found = sample.choose(20);
    expect(new Set(found).size).toBe(20);
    expect(share(all, found)).toBeCloseTo(0.75);
  });

  it("続けて選ぶときは足りない分を選び、残った偏りは平均で直す", () => {
    const all = [...kings(20, () => true), ...kings(180, (i) => i % 18 < 13)];
    const sample = sampler(pointLikeness(), 200);
    sample.add(all.slice(0, 20));
    const found = sample.choose(10);
    sample.add(all.slice(20));
    const value = (i: number) => (all[i][0] === 3 ? 10 : 0);
    found.push(...sample.choose(2));
    expect(share(all, found.slice(10))).toBe(0);
    // Ten with the king and two without, where three in four have it.
    expect(meanOf(found.map(value)).mean).toBeCloseTo(8.33);
    expect(Math.abs(sample.mean()(found.map(value)).mean - 7.5)).toBeLessThan(0.1);
  });

  it("選び方と関係のない値は、ただの平均とほぼ同じになる", () => {
    const sample = sampler(pointLikeness(), 200);
    sample.add(kings(100, (i) => i % 4 > 0));
    sample.choose(20);
    const values = Array.from({ length: 20 }, (_, i) => (i * 7) % 5);
    const found = sample.mean()(values);
    expect(Math.abs(found.mean - 2)).toBeLessThan(0.3);
    expect(found.error).toBeGreaterThan(0.2);
  });
});

describe("rankCards", () => {
  // 3NT not vulnerable: the safe card always takes nine tricks; the other takes ten on eight
  // deals in ten and goes down on the rest.
  const per = new Map([
    ["HA", Array.from({ length: 10 }, (_, d) => (d < 8 ? 10 : 8))],
    ["H2", Array.from({ length: 10 }, () => 9)],
  ]);
  const game = parseContract("3NT");
  const score = (won: number) => (game ? contractScore(game, false, won) : 0);

  const at = (unit: "imp" | "mp") => (first: number, second: number) =>
    against(unit, score(first), score(second));

  it("prefers the safety play at IMPs although it takes fewer tricks", () => {
    const { options } = rankCards(per, at("imp"), 9);
    expect(options.map((o) => o.card)).toEqual(["H2", "HA"]);
    expect(options[0]).toMatchObject({ tricks: 9, goal: 1, loss: 0 });
    // -1 IMP on eight deals, +10 on two.
    expect(options[1].loss).toBeCloseTo(1.2);
    expect(options[1]).toMatchObject({ tricks: 9.6, goal: 0.8 });
  });

  it("prefers the overtrick at matchpoints", () => {
    const { options, given } = rankCards(per, at("mp"), 9);
    expect(options.map((o) => o.card)).toEqual(["HA", "H2"]);
    // Worse on eight deals, better on two.
    expect(options[1].loss).toBeCloseTo(0.6);
    expect(given.get("H2")).toEqual([1, 1, 1, 1, 1, 1, 1, 1, -1, -1]);
  });
});

/** The user's side's scores by declarer's tricks. */
const scoresOf = (text: string, side: 1 | -1 = 1) => {
  const contract = parseContract(text);
  return Array.from({ length: 14 }, (_, tricks) =>
    contract ? side * contractScore(contract, false, tricks) : 0,
  );
};

describe("ほかの卓", () => {
  it("見積もりのまわりに、実際の成績と同じくらい散らばる", () => {
    const field = fieldAround("S", 10);
    expect(field.reduce((a, b) => a + b)).toBeCloseTo(1);
    expect(field.indexOf(Math.max(...field))).toBe(10);
    expect(field[9]).toBeGreaterThan(field[8]);
    // Nobody takes more tricks than there are.
    expect(fieldAround("NT", 13).reduce((a, b) => a + b)).toBeCloseTo(1);
  });

  it("得点率は、下の卓の割合と、同点の卓の半分", () => {
    // A quarter of the tables on nine tricks, half on ten, a quarter on eleven.
    const field = Array.from({ length: 14 }, (_, t) => ({ 9: 0.25, 10: 0.5, 11: 0.25 })[t] ?? 0);
    const worth = worthIn(field, scoresOf("4S"), "pct");
    expect([8, 9, 10, 11, 12].map((t) => worth[t])).toEqual([0, 0.125, 0.5, 0.875, 1]);
    // For the defenders the same results are worth the rest.
    const defence = worthIn(field, scoresOf("4S", -1), "pct");
    expect([8, 9, 10, 11, 12].map((t) => defence[t])).toEqual([1, 0.875, 0.5, 0.125, 0]);
  });

  it("損したトリックが多いほど損失は大きく、もともと下位なら小さい", () => {
    const worth = worthIn(fieldAround("S", 10), scoresOf("4S"), "pct");
    const lost = (from: number, to: number) => worth[from] - worth[to];
    expect(lost(10, 8)).toBeGreaterThan(lost(10, 9));
    expect(lost(7, 6)).toBeLessThan(lost(10, 9) / 5);
  });

  it("IMP では、会場の平均点との差を IMP にする", () => {
    const field = Array.from({ length: 14 }, (_, t) => (t === 10 ? 1 : 0));
    const worth = worthIn(field, scoresOf("4S"), "imp");
    expect([worth[9], worth[10], worth[11]]).toEqual([-10, 0, 1]);
  });
});

describe("explain", () => {
  // West holds the spade king on the first four deals, East on the others.
  const drawn = Array.from({ length: 10 }, (_, d) =>
    d < 4 ? [spadesOnly("K"), spadesOnly("2")] : [spadesOnly("2"), spadesOnly("K")],
  );
  const base = {
    hidden: ["W", "E"] as const,
    drawn,
    unseen: ["SK", "S2"],
    against: "SQ",
    played: Array.from({ length: 10 }, () => 8),
  };

  it("names the holding the loss comes with", () => {
    const given = drawn.map((_, d) => (d < 4 ? 5 : 0));
    const why = explain({
      ...base,
      hidden: [...base.hidden],
      given,
      best: given.map((g) => (g > 0 ? 9 : 8)),
    });
    expect(why).toMatchObject({
      against: "SQ",
      when: { seat: "W", card: "SK", holds: true },
      share: 0.4,
      loss: 5,
      otherwise: 0,
      example: { played: 8, best: 9 },
    });
    expect(why?.example.hands).toEqual([
      { seat: "W", hand: { S: "K", H: "", D: "", C: "" } },
      { seat: "E", hand: { S: "2", H: "", D: "", C: "" } },
    ]);
  });

  it("names the other hand when the loss comes with the card being there", () => {
    const given = drawn.map((_, d) => (d < 4 ? 0 : 5));
    const why = explain({ ...base, hidden: [...base.hidden], given, best: base.played });
    expect(why).toMatchObject({ when: { seat: "E", card: "SK", holds: true }, share: 0.6 });
  });

  it("names nothing when the card loses the same everywhere", () => {
    const given = drawn.map(() => 2);
    expect(explain({ ...base, hidden: [...base.hidden], given, best: base.played })).toBeNull();
  });
});

describe("simulateCall", () => {
  it("bids on after each call and compares where the auctions end, the same way every time", async () => {
    // South passed 1NT out with 11 points after overcalling nothing (call 6).
    const { settled, others } = choiceAt(info, 6);
    const sim = await simulateCall(solver, info, 6, "imp", 12);
    expect(settled).toBe(sim === null);
    expect(sim?.options.map((o) => o.bid)).toEqual(settled ? undefined : others);
    expect(await simulateCall(solver, info, 6, "imp", 12)).toEqual(sim);
  }, 60_000);
});

describe("the field", () => {
  const rows = parseContractGroups("1,4S,S,11,450,90,3;2,4S,S,10,420,50,5;3,3NT,N,9,400,20,2");

  it("sums the final contracts whatever the tricks", () => {
    expect(fieldContracts(rows)).toEqual([
      { contract: "4S", declarer: "S", count: 8, share: 0.8 },
      { contract: "3NT", declarer: "N", count: 2, share: 0.2 },
    ]);
  });

  it("counts the declarers of the same contract with more and fewer tricks", () => {
    expect(fieldTricks(rows, "4S", "S", 10)).toEqual({ players: 8, more: 3, fewer: 0 });
    expect(fieldTricks(rows, "4S", "S", 11)).toEqual({ players: 8, more: 0, fewer: 5 });
    expect(fieldTricks(rows, "4H", "S", 10)).toEqual({ players: 0, more: 0, fewer: 0 });
  });
});

describe("judge", () => {
  const sample: Odds = {
    deals: 100,
    loose: 0,
    options: [
      option("D7", 0, 0),
      option("D8", 0, 0),
      option("H9", 0.12, 0),
      option("SA", 0.4, 0.3),
    ],
    seats: [],
    honors: [],
  };

  const verdictAt = (unit: "imp" | "mp" | "pct", sure: number) =>
    judge({ ...sample, unit, options: [option("D7", 0, 0), option("SA", sure, sure)] }, "SA", [])
      .verdict;

  it("calls a card that clearly gives up tricks a mistake", () => {
    expect(judge(sample, "SA", [])).toMatchObject({
      verdict: "mistake",
      indicated: ["D7", "D8", "H9"],
    });
  });

  it("does not hold a loss against a card when it is within the sampling error, but says so", () => {
    expect(judge(sample, "H9", [])).toMatchObject({ verdict: "fine", unsettled: true });
    expect(judge(sample, "D8", []).unsettled).toBe(false);
    expect(judge(sample, "SA", []).unsettled).toBe(false);
  });

  it("compares the chance of the contract with the best card's, not with the highest", () => {
    const risky: Odds = {
      ...sample,
      options: [
        { ...option("D7", 0, 0), goal: 0.4 },
        { ...option("SA", 0.4, 0.3), goal: 0.7 },
      ],
    };
    expect(judge(risky, "SA", [])).toMatchObject({
      chance: { played: 0.7, best: 0.4 },
      tricks: { played: 5.6, best: 6 },
      unit: "tricks",
    });
  });

  it("judges odds at IMPs and at matchpoints by their own bands", () => {
    expect([verdictAt("imp", 0.2), verdictAt("imp", 0.4), verdictAt("imp", 1.5)]).toEqual([
      "fine",
      "questionable",
      "mistake",
    ]);
    expect([verdictAt("pct", 0.01), verdictAt("pct", 0.05), verdictAt("pct", 0.08)]).toEqual([
      "fine",
      "questionable",
      "mistake",
    ]);
    // As reviews were written before there was a field.
    expect([verdictAt("mp", 0.04), verdictAt("mp", 0.1), verdictAt("mp", 0.25)]).toEqual([
      "fine",
      "questionable",
      "mistake",
    ]);
  });

  it("questions a card that costs nothing but breaks the carding agreement", () => {
    const agreements = [
      { suit: "D" as const, allowed: ["D7"], rule: "L1" },
      { suit: "H" as const, allowed: ["H9"], rule: "L6" },
    ];
    expect(judge(sample, "D8", agreements)).toMatchObject({
      verdict: "questionable",
      indicated: ["D7", "H9"],
      rule: { id: "L1", kept: false },
    });
    expect(judge(sample, "D7", agreements).rule).toEqual({ id: "L1", kept: true });
  });

  it.each([
    ["no loss at IMPs", 0, "imp", "none"],
    ["a fraction of an IMP", 0.5, "imp", "small"],
    ["two IMPs", 2, "imp", "medium"],
    ["a contract put at risk", 3.7, "imp", "medium"],
    ["a game given away", 5, "imp", "large"],
    ["a few deals at matchpoints", 0.1, "mp", "small"],
    ["a quarter of the deals at matchpoints", 0.3, "mp", "medium"],
    ["half the deals at matchpoints", 0.5, "mp", "large"],
    ["a loss an older review kept in tricks", 0.1, "tricks", "small"],
  ] as const)("rates %s", (_, sure, unit, severity) => {
    expect(sizeOf(sure, unit)).toBe(severity);
  });

  it.each([
    ["a card no other beats", { verdict: "fine", loss: 0, sure: 0, unit: "imp" }, "best"],
    ["a card a little worse", { verdict: "fine", loss: 0.2, sure: 0, unit: "imp" }, "fine"],
    [
      "a card worse only within the error",
      { verdict: "fine", loss: 0.5, sure: 0.2, unit: "imp", unsettled: true },
      "close",
    ],
    [
      "a card that breaks an agreement at no cost",
      { verdict: "questionable", loss: 0, sure: 0, unit: "imp" },
      "questionable",
    ],
    [
      "a contract put at risk",
      { verdict: "mistake", loss: 4.2, sure: 3.7, unit: "imp" },
      "mistake",
    ],
    ["a game given away", { verdict: "mistake", loss: 6, sure: 5, unit: "imp" }, "blunder"],
    [
      "a trick given up for certain",
      { verdict: "mistake", loss: 0.3, sure: 0.25, unit: "pct" },
      "blunder",
    ],
    ["a near bottom", { verdict: "mistake", loss: 0.6, sure: 0.55, unit: "mp" }, "blunder"],
    ["a trick an older review lost", { verdict: "mistake", loss: 0.5, sure: 0.45 }, "blunder"],
  ] as const)("grades %s", (_, card, grade) => {
    expect(gradeOfCard(card)).toBe(grade);
  });

  it("grades a call's mistake by its stake, and reviews written before stakes", () => {
    expect(gradeOfCall({ verdict: "mistake", stake: { level: "large", text: "t" } })).toBe(
      "blunder",
    );
    expect(gradeOfCall({ verdict: "mistake", stake: { level: "medium", text: "t" } })).toBe(
      "mistake",
    );
    expect(gradeOfCall({ verdict: "mistake" })).toBe("mistake");
    expect(gradeOfCall({ verdict: "good" })).toBe("good");
  });

  it.each([
    ["nothing to compare it with", null, "best"],
    ["no other call gains", -0.4, "best"],
    ["another gains less than the band", 0.2, "fine"],
    ["another gains more on average", 0.9, "close"],
  ])("grades a sound call by the others: %s", (_, gain, grade) => {
    const sim =
      gain === null ? undefined : { ...close, options: [{ ...close.options[0], gain, sure: 0 }] };
    expect(gradeOfCall({ verdict: "fine", sim })).toBe(grade);
  });

  it("grades a card by what it gives up", () => {
    expect(gradeOfLoss(0, 0, "imp")).toBe("best");
    expect(gradeOfLoss(2, 1.6, "imp")).toBe("mistake");
    expect(gradeOfLoss(9, 8, "imp")).toBe("blunder");
    expect(gradeOfLoss(0.6, 0.2, "imp")).toBe("close");
  });

  it("judges the fixture's cards from the odds", () => {
    expect(judgedAt(1)).toMatchObject({ verdict: "questionable" });
    expect(judgedAt(1)?.indicated).toContain("D7");
    expect(judgedAt(1)?.indicated).not.toContain("D8");
    expect(judgedAt(14)?.verdict).toBe("fine");
    expect(judgedAt(14)?.indicated).toContain("CQ");
    expect(judgedAt(9)?.indicated).not.toContain("CK");
    // #17 gives up a trick that never decides the contract: about an IMP.
    expect(judgedAt(17)).toMatchObject({ verdict: "questionable", unit: "imp" });
    expect(judgedAt(17)?.indicated.sort()).toEqual(["D7", "DJ"]);
    expect(judgedAt(2)).toBeNull();
  });

  it("holds the same overtrick a mistake at matchpoints", async () => {
    const view = info.views.find((v) => v.n === 17);
    if (!view) {
      throw new Error("no decision at card 17");
    }
    const [solved] = (await analyseOdds(solver, { ...info, views: [view] }, "mp", 40)).values();
    expect(judge(solved, "SA", view.agreements)).toMatchObject({
      verdict: "mistake",
      unit: "pct",
      indicated: expect.arrayContaining(["D7", "DJ"]),
    });
  });
});

describe("buildFacts", () => {
  it("tags the situation", () => {
    expect(facts.tags).toEqual(
      expect.arrayContaining(["defense", "opening-lead", "notrump", "partscore", "imp"]),
    );
  });

  it("shows the hands the user saw and never the hidden ones", () => {
    // North's spades and East's clubs as dealt: neither hand was visible to South.
    expect(facts.sheet).not.toContain("7543");
    expect(facts.sheet).not.toContain("AJT76");
    // Dummy appears only after the opening lead.
    expect(facts.sheet.indexOf("#1 DECIDE")).toBeLessThan(
      facts.sheet.indexOf("Dummy W comes down"),
    );
  });

  it("names what was known at the decision, and writes a claim out again when the play narrows it", () => {
    const at = facts.sheet.slice(facts.sheet.indexOf("#9 DECIDE"), facts.sheet.indexOf("#10 "));
    expect(at).toContain("the user S S:AT2 H:95 D:J7 C:KQ32 | dummy W S:QJ9 H:KT72 D:K C:984");
    expect(facts.sheet).toContain("N and E started with 17 HCP");
    // The auction has written East's opening out; here it is only named.
    expect(facts.sheet.split("I3 [agreed] E: HCP 12〜14")).toHaveLength(2);
    expect(at).toMatch(/Known: N .*I5.* \| E .*I3/);
    // East has followed with the D3 since, so North's Q53 and Q9653 are gone.
    expect(facts.sheet.slice(0, facts.sheet.indexOf("#10 "))).toContain(
      "I5 [inferred] N: ♦\uFE0Eの持ち札は Q5 / Q965 (",
    );
    expect(at).toContain("played CK (1st of KQ32). COMPUTED: ");
  });

  it("states each card's loss in IMPs and where a losing card loses", () => {
    const at = facts.sheet.slice(facts.sheet.indexOf("#17 DECIDE"), facts.sheet.indexOf("#18 "));
    expect(facts.sheet).toContain("IMPs it gives up on average against the best card");
    expect(at).toMatch(
      /COMPUTED: questionable; against the best card D[J7] it gives up \d+\.\d\d IMPs/,
    );
    expect(at).toMatch(/Where it loses: when [NE] /);
  });

  it("lays a simulation out under the call it is about", () => {
    const { sheet } = buildFacts({ info, scoring: "IMP", odds, sims: [close] });
    const at = sheet.slice(sheet.indexOf("6 S DECIDE"), sheet.indexOf("PLAY"));
    expect(at).toContain("SIMULATION at this call, over 100 deals");
    expect(at).toContain("as bid (Pass) -> mostly ends in 1NT by E, which makes 55%");
    expect(at).toContain(
      "X instead -> mostly ends in 1NTX by E, which makes 55%; the user's side scores -40 on average; against Pass it gains 0.40 IMPs on average, which is within the sampling error: no clear difference",
    );
  });

  it("says when the user's hand does not fit what their own call shows", () => {
    const pass: ReadCard = {
      call: 2,
      certainty: "inferred",
      note: "pass",
      shows: { hcp: [0, 11] },
    };
    const built = buildInfo({ board, hero: "S", cards: [], read: [pass] });
    const sheet = built && buildFacts({ info: built, scoring: "IMP", odds: [], sims: [] }).sheet;
    expect(sheet).toContain(
      "I1 [inferred] S: HCP 11以下 (コール2 Pass: pass) | the user's hand does NOT fit",
    );
  });
});

// South's final pass against doubling 1NT: no clear difference.
const line = { declarer: "E" as const, make: 0.55, tricks: 7.1 };
const close: Sim = {
  call: 6,
  deals: 100,
  loose: 0,
  unit: "imp",
  played: { ...line, contract: "1NT", score: -60 },
  options: [{ ...line, contract: "1NTX", score: -40, bid: "X", gain: 0.4, sure: 0 }],
};

const entry = (id: string, tags: LearnedEntry["tags"]): LearnedEntry => ({
  id,
  title: id,
  body: "",
  tags,
  source: null,
});

describe("parseReview", () => {
  const said = {
    reasoning: { known: "k", follows: "f", conflict: "c" },
    because: [] as Array<string>,
    knowledge: [] as Array<string>,
  };
  const sound = { stake: { level: "none", text: "" }, knowledge: ["S12-1"] };
  const bidding = [
    { call: 2, ...said, ...sound, because: ["I1"], indicated: ["Pass"], verdict: "fine" },
    { call: 6, ...said, ...sound, indicated: ["Pass", "X"], verdict: "fine" },
  ];
  const play = [1, 7, 9, 14, 17, 21].map((card) => ({ card, ...said }));
  const answer = (o: { bidding?: Array<object>; play?: Array<object> }) =>
    JSON.stringify({
      summary: { bidding: "b", play: "p" },
      bidding,
      play,
      lessons: [{ when: "w", then: "t" }],
      ...o,
    });
  const withCard = (card: number, o: Partial<typeof said>) =>
    play.map((p) => (p.card === card ? { ...p, ...o } : p));

  it("accepts a review of every decision and fills in the computed verdicts and the facts", () => {
    const text = answer({ play: withCard(17, { because: ["I3", "I5"], knowledge: ["F9"] }) });
    const r = parseReview(`\`\`\`json\n${text}\n\`\`\``, facts, SAYC.rules);
    expect(r.ok && r.review.bidding[1]).toMatchObject({ call: 6, seat: "S", text: "Pass" });
    expect(r.ok && r.review.play[4]).toMatchObject({
      card: 17,
      trick: 5,
      seat: "S",
      played: "SA",
      verdict: "questionable",
      unit: "imp",
      because: ["I3", "I5"],
      dd: { cost: 1 },
    });
    expect(r.ok && r.review.play[4].dd.kept.sort()).toEqual(["D7", "DJ"]);
  });

  it.each([
    ["a card the user did not choose", [...play, { card: 5, ...said }]],
    ["a decision left out", play.slice(1)],
    ["a claim that was not known yet", withCard(1, { because: ["I5"] })],
    ["a claim that does not exist", withCard(9, { because: ["I9"] })],
    ["a knowledge id it was not given", withCard(9, { knowledge: ["K7"] })],
  ])("rejects %s", (_, items) => {
    expect(parseReview(answer({ play: items }), facts, SAYC.rules).ok).toBe(false);
  });

  it.each([
    ["someone else's call", [...bidding, { call: 3, ...said, indicated: ["1H"], verdict: "fine" }]],
    ["a call of the user left out", bidding.slice(1)],
    [
      "an indicated call that is not a call",
      [bidding[0], { ...bidding[1], indicated: ["Pass", "2 clubs"] }],
    ],
    [
      "an indicated call the laws forbid there",
      [bidding[0], { ...bidding[1], indicated: ["Pass", "XX"] }],
    ],
    [
      "a questionable call that is itself indicated",
      [bidding[0], { ...bidding[1], verdict: "questionable" }],
    ],
    ["a claim from a later call", [{ ...bidding[0], because: ["I3"] }, bidding[1]]],
    ["a call that cites no rule", [bidding[0], { ...bidding[1], knowledge: [] }]],
    [
      "a call that cites a section, not a rule",
      [bidding[0], { ...bidding[1], knowledge: ["S12"] }],
    ],
    [
      "a doubtful call without a stake",
      [bidding[0], { ...bidding[1], indicated: ["X"], verdict: "questionable" }],
    ],
    [
      "a sound call with a stake",
      [bidding[0], { ...bidding[1], stake: { level: "small", text: "t" } }],
    ],
  ])("rejects %s", (_, items) => {
    expect(parseReview(answer({ bidding: items }), facts, SAYC.rules).ok).toBe(false);
  });

  it("asks what is wrong with a doubtful card, and nothing of a sound one", () => {
    const silent = { reasoning: { ...said.reasoning, conflict: "" } };
    const of = (card: number) =>
      parseReview(answer({ play: withCard(card, silent) }), facts, SAYC.rules);
    expect(of(17)).toMatchObject({ ok: false, issues: [expect.stringContaining("conflict")] });
    const sound = facts.cards.find((c) => c.judged?.verdict === "fine");
    expect(of(sound?.n ?? 0).ok).toBe(true);
  });

  it("takes what is left out as empty", () => {
    const brief = { reasoning: { follows: "f" } };
    const { stake: _s, because: _b, ...pass } = bidding[1];
    const r = parseReview(
      answer({
        bidding: [bidding[0], { ...pass, ...brief }],
        play: play.map((p) =>
          facts.cards[p.card - 1].judged?.verdict === "fine" ? { card: p.card, ...brief } : p,
        ),
      }),
      facts,
      SAYC.rules,
    );
    expect(r.ok && r.review.bidding[1]).toMatchObject({
      stake: { level: "none", text: "" },
      because: [],
      reasoning: { known: "", follows: "f", conflict: "" },
    });
  });

  it("needs nothing written about a choice between equal cards, but keeps it in the review", () => {
    const at = info.views.findIndex((v) => v.n === 21);
    const level = odds.map((o, i) =>
      i === at
        ? { ...o, options: o.options.map((x) => ({ ...o.options[0], card: x.card, loss: 0 })) }
        : o,
    );
    const views = info.views.map((v, i) => (i === at ? { ...v, agreements: [] } : v));
    const same = buildFacts({ info: { ...info, views }, scoring: "IMP", odds: level, sims: [] });
    expect(same.sheet).not.toContain("#21 DECIDE");
    const r = parseReview(answer({ play: play.slice(0, -1) }), same, SAYC.rules);
    expect(r.ok && r.review.play.map((p) => p.card)).toEqual([1, 7, 9, 14, 17, 21]);
    expect(r.ok && r.review.play[5].verdict).toBe("fine");
  });

  it("accepts a learned entry's id once it is passed in", () => {
    const learned = [entry("K7", ["defense"])];
    expect(
      parseReview(answer({ play: withCard(9, { knowledge: ["K7"] }) }), facts, [
        ...SAYC.rules,
        ...learned,
      ]).ok,
    ).toBe(true);
  });

  it("accepts a doubtful call with its stake", () => {
    const doubtful = {
      ...bidding[1],
      indicated: ["X"],
      verdict: "questionable",
      stake: { level: "medium", text: "t" },
    };
    const r = parseReview(answer({ bidding: [bidding[0], doubtful] }), facts, SAYC.rules);
    expect(r.ok && r.review.bidding[1].stake).toEqual({ level: "medium", text: "t" });
  });

  it("keeps a call's simulation, and no mistake stands that it does not bear out", () => {
    const simulated = buildFacts({ info, scoring: "IMP", odds, sims: [close] });
    const doubtful = {
      ...bidding[1],
      indicated: ["X"],
      verdict: "questionable",
      stake: { level: "small", text: "t" },
    };
    const r = parseReview(answer({ bidding: [bidding[0], doubtful] }), simulated, SAYC.rules);
    expect(r.ok && r.review.bidding[1].sim).toEqual(close);
    expect(r.ok && r.review.bidding[0].sim).toBeUndefined();
    const wrong = { ...doubtful, verdict: "mistake" };
    expect(
      parseReview(answer({ bidding: [bidding[0], wrong] }), simulated, SAYC.rules),
    ).toMatchObject({ ok: false, issues: [expect.stringContaining("no clear gain for X")] });
    // A mistake stands when the indicated call gains clear of the sampling error.
    const clear = { ...close, options: [{ ...close.options[0], gain: 2, sure: 1.2 }] };
    expect(
      parseReview(
        answer({ bidding: [bidding[0], wrong] }),
        buildFacts({ info, scoring: "IMP", odds, sims: [clear] }),
        SAYC.rules,
      ).ok,
    ).toBe(true);
  });
});

describe("selectKnowledge", () => {
  it("returns the entries that share tags with the board, best match first", () => {
    const picked = selectKnowledge(
      [entry("K1", ["slam"]), entry("K2", ["defense"]), entry("K3", ["defense", "notrump"])],
      ["defense", "notrump", "imp"],
      5,
    );
    expect(picked.map((e) => e.id)).toEqual(["K3", "K2"]);
  });
});

describe("parseIngest", () => {
  it("rejects entries tagged outside the known situations", () => {
    const text = JSON.stringify({ entries: [{ title: "t", tags: ["poker"], body: "b" }] });
    expect(parseIngest(text).ok).toBe(false);
  });
});
