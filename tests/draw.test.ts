import { describe, expect, it } from "vite-plus/test";
import type { Suit } from "../src/lib/bridge";
import { SUITS } from "../src/lib/bridge";
import { drawer } from "../src/lib/review/draw";
import type { Claim, Shows, View } from "../src/lib/review/info";
import { fits } from "../src/lib/review/info";
import { ORDER } from "../src/lib/review/leads";
import { mulberry } from "../src/lib/review/odds";

const SURE = { seen: 1, agreed: 1, inferred: 1 };
const claim = (id: string, seat: "E" | "W", shows: Shows): Claim => ({
  id,
  phase: "auction",
  n: 1,
  seat,
  certainty: "agreed",
  note: "",
  shows,
});
const view = (
  unseen: Array<string>,
  left: [number, number],
  claims: Array<string>,
  out: Array<Suit> = [],
): Pick<View, "unseen" | "hidden" | "claims"> => ({
  unseen,
  hidden: [
    { seat: "E", left: left[0], played: [], out: [] },
    { seat: "W", left: left[1], played: [], out },
  ],
  claims,
});
/** That many deals: the hidden hands, and how many do not meet the claims. */
function drawnBy({ more, handsOf }: ReturnType<typeof drawer>, deals: number) {
  const all = more(deals);
  return { drawn: all.map(handsOf), loose: all.filter((d) => d.loose).length };
}
const DECK = SUITS.flatMap((suit) => ORDER.split("").map((rank) => suit + rank));

describe("見えない2人の手を配る", () => {
  it("条件に合う配り方を、どれも同じ割合で配る", () => {
    // Four spades and two hearts, three cards each: East has exactly two spades with the ace or
    // with the king and not the ace, and a heart. That leaves (3 + 2) * 2 deals.
    const unseen = ["SA", "SK", "S3", "S2", "H5", "H4"];
    const claims = [claim("a", "E", { length: { S: [2, 2] } }), claim("b", "E", { hcp: [3, 7] })];
    const { drawn, loose } = drawnBy(
      drawer(view(unseen, [3, 3], ["a", "b"]), claims, SURE, mulberry(3)),
      5000,
    );
    expect(loose).toBe(0);
    const times = new Map<string, number>();
    for (const [east, west] of drawn) {
      expect(SUITS.map((s) => (east.left[s] + west.left[s]).length)).toEqual([4, 2, 0, 0]);
      const key = SUITS.map((s) => east.left[s]).join(".");
      times.set(key, (times.get(key) ?? 0) + 1);
    }
    expect(times.size).toBe(10);
    // 500 each, with a standard error of 21.
    for (const n of times.values()) {
      expect(Math.abs(n - 500)).toBeLessThan(90);
    }
  });

  it("めったにない手でも、条件を外さずに配る", () => {
    // One shuffle in tens of thousands has a hand like this one.
    const shows: Shows = { hcp: [20, 21], holding: { suit: "S", anyOf: ["AKQ"] } };
    const claims = [claim("a", "W", shows)];
    const { drawn, loose } = drawnBy(
      drawer(
        view(DECK.slice(0, 26).concat(DECK.slice(39)), [26, 13], ["a"]),
        claims,
        SURE,
        mulberry(4),
      ),
      50,
    );
    expect(loose).toBe(0);
    expect(drawn.every(([, west]) => fits(west.dealt, shows))).toBe(true);
  });

  it("両立しない推測は諦めても、見えた事実と残りの推測は守る", () => {
    // West is out of spades, so East has all four of them; that West has five hearts still holds.
    const unseen = DECK.filter((c) => c[0] === "H" || ["SA", "SK", "S3", "S2"].includes(c)).concat(
      DECK.slice(26, 35),
    );
    const claims = [
      claim("a", "E", { length: { S: [0, 1] } }),
      claim("b", "W", { length: { H: [9, 9] } }),
    ];
    const { drawn, loose } = drawnBy(
      drawer(
        view(unseen, [13, 13], ["a", "b"], ["S"]),
        claims,
        { seen: 1, agreed: 1, inferred: 0.5 },
        mulberry(5),
      ),
      60,
    );
    expect(loose).toBe(60);
    for (const [east, west] of drawn) {
      expect(east.left.S).toBe("AK32");
      expect(Math.abs(west.left.H.length - 9)).toBeLessThanOrEqual(1);
    }
  });
});
