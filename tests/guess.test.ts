import { describe, expect, it } from "vite-plus/test";
import type { Replay } from "../src/lib/replay";
import { buildReplay, goneAt, seen } from "../src/lib/replay";
import type { HandGuess } from "../src/lib/review/guess";
import { guessBoard, strays } from "../src/lib/review/guess";
import type { Claim, Hand, Shows } from "../src/lib/review/info";
import { fits } from "../src/lib/review/info";

// South plays 1NT; the cards of a trick are written from West on. East shows out of clubs at the second trick.
const DEAL = "N:AK2.543.A432.432 QJT98.AK2.K765.7 543.QJT9.QJT.AKQ 76.876.98.JT9865";
const replay = (): Replay => {
  const r = buildReplay(
    {
      deal: DEAL,
      contract: "1NT",
      declarer: "S",
      auction: "S\n1NT Pass Pass Pass",
      play: "W\nCJ C2 C7 CQ\nC5 C3 SQ CK\nD8 D2 DK DQ",
    },
    "S",
  );
  if (!r) {
    throw new Error("no replay");
  }
  return r;
};
const about = (seat: "E" | "W", shows: Shows, id = "I1"): Claim => ({
  id,
  seat,
  phase: "auction",
  n: 2,
  shows,
  certainty: "agreed",
  note: "",
});
const handOf = (hands: Array<HandGuess> | undefined, seat: string): HandGuess => {
  const h = hands?.find((x) => x.seat === seat);
  if (!h) {
    throw new Error(`no ${seat}`);
  }
  return h;
};

describe("strays", () => {
  it("情報に合う手だけが0になる", () => {
    const hands: Array<Hand> = [
      { S: "AKQ32", H: "K32", D: "432", C: "32" },
      { S: "AK", H: "K2", D: "Q5432", C: "5432" },
      { S: "", H: "KQJ32", D: "Q5432", C: "432" },
      { S: "5432", H: "KQ2", D: "A32", C: "432" },
    ];
    const claims: Array<Shows> = [
      { hcp: [12, 14] },
      { length: { S: [5, 13], C: [0, 2] } },
      { balanced: true },
      { compare: [["H", ">=", "D"]] },
      { compare: [["D", ">", "S"]] },
      { compare: [["D", "=", "C"]] },
      { holding: { suit: "H", anyOf: ["K32", "KQ2"] } },
      { either: [{ hcp: [0, 8], length: { H: [5, 5] } }, { hcp: [12, 13] }] },
    ];
    for (const h of hands) {
      for (const s of claims) {
        expect(strays(h, s) === 0).toBe(fits(h, s));
      }
    }
    expect(strays(hands[1], { hcp: [15, 17] })).toBe(3);
  });
});

describe("guessBoard", () => {
  it("見えていない手だけを、毎回同じに推定する", () => {
    const r = replay();
    const guesses = guessBoard(r, [], DEAL);
    for (const m of r.moments) {
      const hidden = ["N", "E", "S", "W"].filter((s) => !seen(r, m).some((x) => x === s));
      expect(guesses[m.key]?.map((h) => h.seat)).toEqual(hidden);
    }
    expect(guessBoard(r, [], DEAL)).toEqual(guesses);
  });

  it("情報に合う手が大半になる", () => {
    const shows: Shows = { hcp: [12, 14], length: { S: [5, 5] } };
    const e = handOf(guessBoard(replay(), [about("E", shows)], DEAL)["card:2"], "E");
    expect(e.hcp[0]).toBeGreaterThanOrEqual(11);
    expect(e.hcp[1]).toBeLessThanOrEqual(15);
    expect(e.length.S.each[0][0]).toBe(5);
    expect(e.length.S.each[0][1]).toBeGreaterThan(75);
  });

  it("フォローできなかったスートは、出した枚数に決まる", () => {
    const guesses = guessBoard(replay(), [], DEAL);
    const [e, w] = ["E", "W"].map((s) => handOf(guesses["card:9"], s).length.C.each);
    expect(e).toEqual([[1, 100]]);
    expect(w).toEqual([[6, 100]]);
  });

  it("情報が食い違っても、見えたカードには必ず合う", () => {
    const r = replay();
    const claims = [
      about("E", { length: { C: [5, 13] }, hcp: [0, 2] }),
      about("E", { hcp: [30, 37] }, "I2"),
    ];
    const guesses = guessBoard(r, claims, DEAL);
    expect(handOf(guesses["card:9"], "E").length.C.each).toEqual([[1, 100]]);
    for (const m of r.moments) {
      for (const h of guesses[m.key] ?? []) {
        const gone = goneAt(r, m, h.seat);
        expect(h.honors.filter(([card]) => gone.includes(card))).toEqual([]);
      }
    }
  });

  it("見えていないオナーは、どれかの手にある", () => {
    const hands = guessBoard(replay(), [], DEAL)["card:2"] ?? [];
    for (const [card] of hands[0].honors) {
      const sum = hands.reduce((n, h) => n + (h.honors.find(([c]) => c === card)?.[1] ?? 0), 0);
      expect(Math.abs(sum - 100)).toBeLessThanOrEqual(1);
    }
  });
});
