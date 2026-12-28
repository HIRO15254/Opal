import { describe, expect, it } from "vite-plus/test";
import type { Seat } from "../src/lib/bridge";
import { localSolver } from "../scripts/solver";
import { nextSeat } from "../src/lib/bridge";
import { judgeCall } from "../src/lib/review/calls";
import { gradeOfCall, gradesOf, tallyOf } from "../src/lib/review/grade";
import type { Hand, Info } from "../src/lib/review/info";
import type { Sim } from "../src/lib/review/sim";
import { simulateCall } from "../src/lib/review/sim";
import type { Odds } from "../src/lib/review/odds";
import { autoReview, readBoard, sameOdds, solveBoard } from "../src/lib/review/solved";
import { chooseCall, menuAt, readCalls } from "../src/lib/review/system";

const auction = (dealer: Seat, calls: string) =>
  calls
    .split(" ")
    .filter(Boolean)
    .map((c, i) => ({ seat: nextSeat(dealer, i), text: c === "-" ? "Pass" : c }));
const hand = (text: string): Hand => {
  const [S, H, D, C] = text.split(".");
  return { S, H, D, C };
};
/** What South calls next with a hand; South's side plays SAYC. */
const bids = (dealer: Seat, calls: string, cards: string) =>
  chooseCall(menuAt(auction(dealer, calls), "S", "S"), hand(cards))?.call ?? null;

describe("SAYC のビッド", () => {
  it.each([
    ["15〜17点のバランスは 1NT", "AQ5.K74.KJ83.Q92", "1NT"],
    ["5枚メジャー", "AQ753.K7.KJ83.92", "1S"],
    ["4-4 のマイナーは 1♦", "A5.K74.KJ83.QT92", "1D"],
    ["3-3 のマイナーは 1♣", "AQ75.K74.K83.J92", "1C"],
    ["4-4-3-2 は3枚でも 1♦", "AQ75.KJ74.832.Q9", "1D"],
    ["ウィーク2", "KQJ853.74.83.J92", "2S"],
    ["弱い手はパス", "K5.Q74.J8632.Q92", "Pass"],
  ])("オープン: %s", (_, cards, call) => {
    expect(bids("S", "", cards)).toBe(call);
  });

  it.each([
    ["1S -", "K74.Q5.KT832.J92", "2S"],
    ["1S -", "7.KQ5.KT832.J932", "1NT"],
    ["1NT -", "KQ742.Q5.832.J92", "2H"],
    ["1NT -", "KQ74.Q5.K832.J92", "2C"],
    ["1NT -", "K74.Q52.832.J932", "Pass"],
    ["1D 1H", "KQ74.52.832.KJ32", "X"],
    ["1D 1H", "KQ742.52.832.KJ3", "1S"],
  ])("パートナーの %s のあと", (calls, cards, call) => {
    expect(bids("N", calls, cards)).toBe(call);
  });
});

describe("readCalls", () => {
  it("約束のとおりに読み、できないことを約束とは読まない", () => {
    const [open, pass, raise] = readCalls(auction("N", "1H - 2H"), "S");
    expect(open).toMatchObject({ call: 1, certainty: "agreed" });
    expect(open.shows.length?.H).toEqual([5, 13]);
    expect(pass.certainty).toBe("inferred");
    expect(raise.shows).toMatchObject({ length: { H: [3, 13] } });
  });

  it("相手のスートのビッドを、そのスートを持つとは読まない", () => {
    // North raises hearts by bidding the opponents' spades.
    const cards = readCalls(auction("S", "1H 1S 2S"), "S");
    expect(cards.find((c) => c.call === 3)?.shows.length?.S).toBeUndefined();
  });
});

const about = (
  cards: string,
  dealer: Seat,
  calls: string,
): Pick<Info, "calls" | "hero" | "mine"> => ({
  calls: auction(dealer, calls).map((c, i) => ({ ...c, n: i + 1, hero: c.seat === "S" })),
  hero: "S",
  mine: hand(cards),
});

describe("judgeCall", () => {
  it("約束どおりのコールは、計算しなくても妥当とする", () => {
    const v = judgeCall(about("AQ5.K74.KJ83.Q92", "S", "1NT - - -"), 1, "imp", null);
    expect(v).toMatchObject({ verdict: "fine", indicated: ["1NT"], knowledge: ["S2-1"] });
    expect(v.reasoning).toMatchObject({ conflict: "" });
  });

  it("手が約束と違うコールは疑い、どこが違うかを書く", () => {
    // 1NT with 12 points: three short.
    const v = judgeCall(about("AQ5.K74.K983.J92", "S", "1NT - - -"), 1, "imp", null);
    expect(v.verdict).toBe("questionable");
    expect(v.indicated).toEqual(["1D"]);
    expect(v.reasoning).toMatchObject({ conflict: expect.stringContaining("13HCP") });
  });
});

/** The user's call `n` against others that gain so much, clear of the sampling error. */
const against = (
  n: number,
  options: Array<[bid: string, gain: number, sure: number]>,
  unit: Sim["unit"] = "imp",
): Sim => {
  const end = { contract: "3NT", declarer: "S" as const, make: 0.5, tricks: 9, score: 0 };
  return {
    call: n,
    deals: 80,
    loose: 0,
    unit,
    played: end,
    options: options.map(([bid, gain, sure]) => ({ ...end, bid, gain, sure })),
  };
};
const gradeAt = (
  dealer: Seat,
  calls: string,
  cards: string,
  options: Array<[bid: string, gain: number, sure: number]> = [],
) => {
  const n = calls.split(" ").length;
  const v = judgeCall(
    about(cards, dealer, calls),
    n,
    "imp",
    options.length > 0 ? against(n, options) : null,
  );
  return v.unread ? "unread" : gradeOfCall(v);
};

describe("規則が1つに決めるコール", () => {
  it("規則どおりなら、計算がほかを勧めても最善", () => {
    expect(gradeAt("S", "1S", "AK942.A.986.KT93", [["1C", 3, 2]])).toBe("best");
    // An ask for aces is answered, whatever the numbers make of it.
    const asked = "1D - 1H - 3H - 4D - 4S - 4NT -";
    expect(gradeAt("N", `${asked} 5H`, "AK76.KJ93.J72.AJ")).toBe("best");
    expect(gradeAt("N", `${asked} 5C`, "AK76.KJ93.J72.AJ", [["5H", -4.2, -3.1]])).toBe(
      "questionable",
    );
  });

  it.each([
    ["5枚メジャーを隠す", "S", "1C", "AK942.A.986.KT93", "1S"],
    ["16点のバランスを 1NT にしない", "S", "1D", "32.AKQ.KJ65.K954", "1NT"],
    ["5-4-2-2 の5枚メジャーを 1NT にする", "S", "1NT", "AQ753.K7.KJ83.A2", "1S"],
    ["オープンの手でパス", "S", "Pass", "AQ9653.J.KQ986.2", "1S"],
    ["メジャーのサポートを隠す", "S", "1C - 1S - 1NT", "A652.K98.A4.QJ83", "2S"],
    ["1レベルの4枚スートを飛ばす", "S", "1C - 1D - 1NT", "J97.KT54.K75.AJ9", "1H"],
    ["4-4 のメジャーを上から言う", "N", "1D - 1S", "AJ98.J632.852.K9", "1H"],
    ["ステイマンを使わない", "N", "1NT - 3NT", "KQ42.QT63.K43.43", "2C"],
  ] as const)("%sと疑問、計算でも損ならミス", (_, dealer, calls, cards, right) => {
    expect(gradeAt(dealer, calls, cards)).toBe("questionable");
    expect(gradeAt(dealer, calls, cards, [[right, 2, 1]])).toBe("mistake");
    const n = calls.split(" ").length;
    const v = judgeCall(about(cards, dealer, calls), n, "imp", null);
    expect(v.indicated).toEqual([right]);
    expect(v.reasoning).toMatchObject({ conflict: expect.stringMatching(/\[S\d/) });
  });

  it.each([
    ["5-3-3-2 の5枚メジャーは 1NT でもよい", "S", "1NT", "A6543.KT5.KQ2.K8"],
    ["15点は 1NT の境目", "S", "1C", "K74.QT75.K63.AK7"],
    ["形のない12点はパスでもよい", "S", "Pass", "T6.Q96.AKJ4.Q643"],
    ["♦を飛ばして4枚メジャーを言ってもよい", "N", "1C - 1H", "Q82.QT84.KJT9.A2"],
    ["平らな手はステイマンを省いてもよい", "N", "1NT - 3NT", "KQ42.Q63.K43.J43"],
    ["オーバーコールは義務ではない", "E", "1H Pass", "AJ974.632.52.AJ9"],
  ] as const)("%s", (_, dealer, calls, cards) => {
    expect(gradeAt(dealer, calls, cards)).toBe("best");
  });

  it("規則で決まらない場面で、システムにない一番のコールは好判断", () => {
    // A pass with six good hearts behind the one who bid them.
    const hand = "875.AKJ872.A7.K4";
    expect(gradeAt("W", "2D - 2H Pass", hand, [["3H", -4, -3]])).toBe("good");
    const v = judgeCall(about(hand, "W", "2D - 2H Pass"), 4, "imp", against(4, [["3H", -4, -3]]));
    expect(v.reasoning).toMatchObject({
      follows: expect.stringContaining("3Hより、平均で4.00 IMP良い結果になる"),
    });
    expect(gradeAt("W", "2D - 2H Pass", hand, [["3H", -4, -1]])).toBe("best");
    // The system's own call is no more than right, however far ahead.
    expect(gradeAt("N", "1H - 3H", "K74.KJ85.832.KQ3", [["Pass", -5, -4]])).toBe("best");
  });
});

const dds = localSolver();
describe("規則の表が知らないこと", () => {
  it("意味を読めないコールには評価を付けない", () => {
    // 1H and then 5C: neither the card nor natural bidding says what it is.
    const v = judgeCall(about("AKQ85.A7.K94.T62", "N", "1H - 6D - - -"), 3, "imp", null);
    expect(v).toMatchObject({ unread: true, verdict: "fine" });
    expect(tallyOf({ bidding: [v], play: [] })).toEqual({
      blunder: 0,
      mistake: 0,
      questionable: 0,
    });
    expect(gradesOf({ bidding: [v], play: [] })).toEqual([]);
  });

  it("規則もその手に選ぶコールなら、約束と違っても疑わない", () => {
    // A reverse in a three-card suit is what is left for 17 points without a better bid.
    const v = judgeCall(about("A96.A87.KQ6.A865", "S", "1C - 1S - 2D - - -"), 5, "mp", null);
    expect(v.indicated).toEqual([v.text]);
    expect(v.verdict).toBe("fine");
  });

  it("パスした手のオーバーコールに、オープンの強さを求めない", () => {
    const shown = readCalls(auction("S", "- - - 1H - 2H 3D"), "S").find((c) => c.call === 7);
    expect(shown?.shows.hcp?.[0]).toBeLessThanOrEqual(8);
  });

  it("トランスファーやステイマンで言ったスートを、持っているスートと数えない", () => {
    // 3D after the transfer to hearts is a second suit: opener may not pass it.
    expect(bids("S", "1NT - 2D - 2H - 3D -", "A5.K62.K875.KQ32")).not.toBe("Pass");
    const shown = readCalls(auction("S", "1NT - 2D - 2H - 3D"), "S").find((c) => c.call === 7);
    expect(shown?.shows.length?.D?.[0] ?? shown?.shows.either?.[0].length?.D?.[0]).toBe(4);
  });

  it("2Sで♣を言わせたあと、♦の長い手は3Dに直して止まる", () => {
    expect(bids("N", "1NT - 2S - 3C -", "84.73.KT9842.J65")).toBe("3D");
    expect(bids("N", "1NT - 2S - 3C -", "84.73.J65.KT9842")).toBe("Pass");
    expect(bids("S", "1NT - 2S - 3C - 3D -", "AK5.KQ4.J96.K432")).toBe("Pass");
  });

  it.each([
    ["22〜24点のバランス", "AQ5.KQ4.AK73.KJ2", "2NT"],
    ["25点以上のバランス", "AQ5.AKQ.AK73.KJ2", "3NT"],
    ["5枚のないアンバランス", "AKQ5.AKQ4.AKJ3.2", "3NT"],
    ["長いほうのスート", "AKQ75.4.AKQJ73.A", "3D"],
    ["点の少ない7枚", "A.KQ.AKQJ973.J82", "3D"],
    ["22点より少し弱い5枚メジャー", "AKQ974.A7.AK9.T6", "2S"],
  ])("2C–2Dのあと、オープナーは手を見せる: %s", (_, cards, call) => {
    expect(bids("S", "2C - 2D -", cards)).toBe(call);
  });

  it("2C–2Dのあとのスートに、パートナーはパスしない", () => {
    for (const suit of ["2H", "2S", "3C", "3D"]) {
      expect(bids("N", `2C - 2D - ${suit} -`, "9752.843.J96.T62"), suit).not.toBe("Pass");
    }
  });

  it("2C–2D–2NTのあとも、ステイマンとトランスファーを使う", () => {
    const after = "2C - 2D - 2NT -";
    expect(bids("N", after, "Q653.JT96.32.875")).toBe("3C");
    expect(bids("N", after, "84.J9752.963.T83")).toBe("3D");
    expect(bids("N", after, "J74.Q82.J9653.84")).toBe("3NT");
    expect(bids("N", after, "974.982.J9653.84")).toBe("Pass");
    expect(bids("S", `${after} 3C -`, "A9.AKQ4.AJ7.AJT4")).toBe("3H");
    expect(bids("S", `${after} 3D -`, "A9.AKQ4.AJ7.AJT4")).toBe("3H");
    const shown = readCalls(auction("S", `${after} 3C`), "S").find((c) => c.call === 7);
    expect(shown?.shows.length?.C).toBeUndefined();
  });

  it("エースを聞かれた答えや、スラムを探るコールを最後のコントラクトにしない", () => {
    // After 4NT and the answer, the asker goes back to the hearts they agreed on.
    const next = bids("N", "1H - 3H - 4NT - 5D -", "K74.QJ85.832.KQ3");
    expect(next).not.toBe("Pass");
  });
});

describe("計算だけの評価", () => {
  // South overbids a balanced nine to a small slam; the play ends after the first trick.
  const board = {
    boardNo: 1,
    vulnerable: "None",
    deal: "N:AK4.QJ5.KQ72.J93 J852.K93.J84.K62 QT6.A742.A53.T85 973.T86.T96.AQ74",
    declarer: "N",
    contract: "6NT",
    auction: "N\n1NT Pass 6NT Pass\nPass Pass",
    play: null,
  };
  const read = readBoard(dds, board, "S");
  if (!read) {
    throw new Error("no board");
  }
  const { info } = read;

  it("着いたコントラクトの差から、大きな損を見つける", async () => {
    const atPairs = await simulateCall(dds, info, 3, "mp", 20);
    expect(atPairs?.unit).toBe("pct");
    // Nobody gives up more than all of the matchpoints, and a mistake here costs some of them.
    expect(atPairs?.options.every((o) => Math.abs(o.gain) <= 1)).toBe(true);
    expect(atPairs && judgeCall(info, 3, "mp", atPairs).stake?.text).toMatch(
      /得点率が平均\d+\.\d%下がります/,
    );
    const sim = await simulateCall(dds, info, 3, "imp", 20);
    expect(sim?.options[0].gain).toBeGreaterThan(5);
    const v = judgeCall(info, 3, "imp", sim);
    expect(v.verdict).toBe("mistake");
    expect(v.indicated).not.toContain("6NT");
  }, 60_000);

  it("前の版の確率は、前提も方式も同じときだけ引き継ぐ", () => {
    const [view] = info.views;
    const one: Odds = { deals: 1, loose: 0, unit: "imp", options: [], seats: [], honors: [] };
    const saved = { claims: info.claims, odds: [one] };
    const played = { ...info, views: [view] };
    expect(sameOdds(saved, played, "IMP")).toBe(true);
    expect(sameOdds(saved, played, "MP")).toBe(false);
    expect(sameOdds({ ...saved, claims: [] }, played, "IMP")).toBe(false);
    // A decision more than there was then.
    expect(sameOdds(saved, { ...info, views: [view, view] }, "IMP")).toBe(false);
  });

  it("途中で止めて続きから計算しても、同じ結果になる", async () => {
    const whole = await solveBoard({ solver: dds, info, scoring: "IMP" });
    // Stopped after every decision, as a Worker may be.
    let kept: Awaited<ReturnType<typeof solveBoard>> = null;
    let turns = 0;
    for (let done = null; !done && turns < 10; turns++) {
      done = await solveBoard({
        solver: dds,
        info,
        scoring: "IMP",
        from: kept,
        async goOn(solved) {
          kept = solved;
          return false;
        },
      });
    }
    expect(kept).toEqual(whole);
    expect(whole && autoReview(info, "IMP", whole).bidding).toMatchObject([
      { call: 3, text: "6NT", verdict: "mistake" },
    ]);
  }, 60_000);
});
