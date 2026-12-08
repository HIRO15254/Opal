import { readFileSync } from "node:fs";
import { Dds, loadDds } from "bridge-dds";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { parseContract, parsePlay, toSeat } from "../src/lib/bridge";
import { parsePbn } from "../src/lib/pbn";
import type { DdCard } from "../src/lib/review/dd";
import { analysePlay } from "../src/lib/review/dd";
import type { Hand, Info, ReadCard, Shows } from "../src/lib/review/info";
import { buildInfo, fits } from "../src/lib/review/info";
import { leadFrom, returnFrom } from "../src/lib/review/leads";
import type { Odds } from "../src/lib/review/odds";
import { analyseOdds, judge } from "../src/lib/review/odds";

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
});

const option = (card: string, loss: number, sure: number) => ({
  card,
  tricks: 6 - loss,
  goal: 0.5,
  loss,
  sure,
});

// The verdict on the card played at a decision; null for a card that was no decision.
const judgedAt = (n: number) => {
  const i = info.views.findIndex((v) => v.n === n);
  return i < 0 ? null : judge(odds[i], info.cards[n - 1].card, info.views[i].systemic);
};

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
