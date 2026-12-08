import { readFileSync } from "node:fs";
import { Dds, loadDds } from "bridge-dds";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { parseContract, parseDeal, parsePlay, SEATS, toSeat } from "../src/lib/bridge";
import { parsePbn } from "../src/lib/pbn";
import type { DdCard } from "../src/lib/review/dd";
import { analysePlay } from "../src/lib/review/dd";
import type { BoardFacts } from "../src/lib/review/facts";
import { buildFacts } from "../src/lib/review/facts";
import type { Hand, Info, ReadCard, Shows } from "../src/lib/review/info";
import { buildInfo, fits } from "../src/lib/review/info";
import type { LearnedEntry } from "../src/lib/review/knowledge";
import { selectKnowledge } from "../src/lib/review/knowledge";
import { frenchLeadFrom, leadFrom, returnFrom } from "../src/lib/review/leads";
import { parseIngest } from "../src/lib/review/learn";
import type { Odds } from "../src/lib/review/odds";
import { analyseOdds, judge } from "../src/lib/review/odds";
import { parseReview } from "../src/lib/review/prompt";
import { parseRead } from "../src/lib/review/read";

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
let solver: Dds;

beforeAll(async () => {
  solver = new Dds(await loadDds());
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
  odds = [...analyseOdds(solver, info, 40).values()];
  facts = buildFacts({ info, scoring: tournament.scoring, odds });
}, 120_000);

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
    ["AJ87", false, "7"], // fourth best with an honor
    ["9532", false, "5"], // second highest without one
    ["KQ52", true, "K"], // top of touching honors against a suit
    ["KQ52", false, "2"], // two honors are not a sequence against notrump
    ["KQT5", false, "K"],
    ["KJT3", false, "J"], // top of an interior sequence
    ["QJ5", false, "Q"],
    ["Q52", false, "2"],
    ["852", true, "2"],
    ["852", false, "8"],
    ["AK5", true, "A"],
    ["95", false, "9"],
  ])("leads from %s (suit contract: %s) the %s", (holding, suitContract, rank) => {
    expect(leadFrom(holding, suitContract)).toBe(rank);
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
    expect(lead.systemic).toEqual(["S2", "H9", "D7", "C2"]);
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
  it("draws the same deals for the same decision every time", () => {
    const late = { ...info, views: info.views.slice(4) };
    expect([...analyseOdds(solver, late, 40).values()]).toEqual(odds.slice(4));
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

  it("values a decision whose legal cards are all equivalent", () => {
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
    const [solved] = analyseOdds(solver, { ...built, views: [view] }, 1).values();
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

  it("calls a card that clearly gives up tricks a mistake", () => {
    expect(judge(sample, "SA", [])).toMatchObject({
      verdict: "mistake",
      indicated: ["D7", "D8", "H9"],
    });
  });

  it("does not hold a loss against a card when it is within the sampling error", () => {
    expect(judge(sample, "H9", []).verdict).toBe("fine");
  });

  it("questions a card that costs nothing but breaks the lead agreement", () => {
    expect(judge(sample, "D8", ["D7", "H9"])).toMatchObject({
      verdict: "questionable",
      indicated: ["D7", "H9"],
    });
  });

  it("judges the fixture's cards from the odds", () => {
    expect(judgedAt(1)).toMatchObject({ verdict: "questionable" });
    expect(judgedAt(1)?.indicated).toContain("D7");
    expect(judgedAt(1)?.indicated).not.toContain("D8");
    expect(judgedAt(14)).toMatchObject({ verdict: "fine", indicated: ["CQ"] });
    expect(judgedAt(9)?.indicated).not.toContain("CK");
    expect(judgedAt(17)?.verdict).toBe("mistake");
    expect(judgedAt(17)?.indicated.sort()).toEqual(["D7", "DJ"]);
    expect(judgedAt(2)).toBeNull();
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

  it("restates what was known at the decision, without holdings the play has ruled out", () => {
    const at = facts.sheet.slice(facts.sheet.indexOf("#9 DECIDE"), facts.sheet.indexOf("#10 "));
    expect(at).toContain("the user S S:AT2 H:95 D:J7 C:KQ32 | dummy W S:QJ9 H:KT72 D:K C:984");
    expect(at).toContain("N and E started with 17 HCP");
    expect(at).toContain(
      "Known: I3 [agreed] E: HCP 12〜14、バランス型、♠\uFE0E3枚以下、♥\uFE0E3枚以下",
    );
    // East has followed with the D3 since, so North's Q53 and Q9653 are gone.
    expect(at).toContain("Known: I5 [inferred] N: ♦\uFE0Eの持ち札は Q5 / Q965 (");
    expect(at).toContain("played CK (1st of KQ32). COMPUTED: ");
  });

  it("says when the user's hand does not fit what their own call shows", () => {
    const pass: ReadCard = {
      call: 2,
      certainty: "inferred",
      note: "pass",
      shows: { hcp: [0, 11] },
    };
    const built = buildInfo({ board, hero: "S", cards: [], read: [pass] });
    const sheet = built && buildFacts({ info: built, scoring: "IMP", odds: [] }).sheet;
    expect(sheet).toContain(
      "I1 [inferred] S: HCP 11以下 (コール2 Pass: pass) | the user's hand does NOT fit",
    );
  });
});

const entry = (id: string, tags: LearnedEntry["tags"]): LearnedEntry => ({
  id,
  title: id,
  body: "",
  tags,
  source: null,
});

describe("parseReview", () => {
  const said = { reasoning: "r", because: [] as Array<string>, knowledge: [] as Array<string> };
  const bidding = [
    { call: 2, ...said, because: ["I1"], indicated: ["Pass"], verdict: "fine" },
    { call: 6, ...said, indicated: ["Pass", "X"], verdict: "fine" },
  ];
  const play = [1, 7, 9, 14, 17, 21].map((card) => ({ card, ...said }));
  const answer = (o: { bidding?: Array<object>; play?: Array<object> }) =>
    JSON.stringify({ summary: "s", bidding, play, lessons: ["l"], ...o });
  const withCard = (card: number, o: Partial<typeof said>) =>
    play.map((p) => (p.card === card ? { ...p, ...o } : p));

  it("accepts a review of every decision and fills in the computed verdicts and the facts", () => {
    const text = answer({ play: withCard(17, { because: ["I3", "I5"], knowledge: ["F9"] }) });
    const r = parseReview(`\`\`\`json\n${text}\n\`\`\``, facts, []);
    expect(r.ok && r.review.bidding[1]).toMatchObject({ call: 6, seat: "S", text: "Pass" });
    expect(r.ok && r.review.play[4]).toMatchObject({
      card: 17,
      trick: 5,
      seat: "S",
      played: "SA",
      verdict: "mistake",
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
    expect(parseReview(answer({ play: items }), facts, []).ok).toBe(false);
  });

  it.each([
    ["someone else's call", [...bidding, { call: 3, ...said, indicated: ["1H"], verdict: "fine" }]],
    ["a call of the user left out", bidding.slice(1)],
    [
      "an indicated call that is not a call",
      [bidding[0], { ...bidding[1], indicated: ["Pass", "2 clubs"] }],
    ],
    [
      "a questionable call that is itself indicated",
      [bidding[0], { ...bidding[1], verdict: "questionable" }],
    ],
    ["a claim from a later call", [{ ...bidding[0], because: ["I3"] }, bidding[1]]],
  ])("rejects %s", (_, items) => {
    expect(parseReview(answer({ bidding: items }), facts, []).ok).toBe(false);
  });

  it("accepts a learned entry's id once it is passed in", () => {
    const learned = [entry("K7", ["defense"])];
    expect(
      parseReview(answer({ play: withCard(9, { knowledge: ["K7"] }) }), facts, learned).ok,
    ).toBe(true);
  });
});

// `shows` is JSON text, so that shapes outside the vocabulary can be sent too.
const cardsOf = (shows: string, call = 1) =>
  `{"cards":[{"call":${call},"shows":${shows},"certainty":"agreed","note":"n"}]}`;

describe("parseRead", () => {
  const calls = [{ n: 1 }, { n: 2 }, { n: 3 }];

  it("accepts cards in the vocabulary", () => {
    const shows: Shows = {
      hcp: [12, 21],
      either: [{ compare: [["C", ">", "D"]] }, { balanced: true }],
    };
    const r = parseRead(cardsOf(JSON.stringify(shows)), calls);
    expect(r.ok && r.cards[0].shows).toEqual(shows);
  });

  it.each([
    ["a call that is not in the auction", cardsOf('{"hcp":[0,5]}', 9)],
    ["a range with its minimum above its maximum", cardsOf('{"length":{"S":[5,3]}}')],
    ["a reversed range inside an alternative", cardsOf('{"either":[{"hcp":[9,2]},{"hcp":[0,1]}]}')],
    ["a comparison it cannot check", cardsOf('{"compare":[["C","<","D"]]}')],
  ])("rejects %s", (_, text) => {
    expect(parseRead(text, calls).ok).toBe(false);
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
