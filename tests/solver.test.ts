import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Dds, loadDds } from "bridge-dds";
import { describe, expect, it } from "vite-plus/test";
import { localSolver } from "../scripts/solver";
import type { Seat, Suit } from "../src/lib/bridge";
import { SEATS, SUITS } from "../src/lib/bridge";
import type { Hand } from "../src/lib/review/info";
import { ORDER } from "../src/lib/review/leads";
import { mulberry } from "../src/lib/review/odds";
import { meanOf } from "../src/lib/review/sample";

const file = new URL("../src/lib/review/dds.wasm", import.meta.url);
const ours = localSolver();
const theirs = new Dds(await loadDds());

const deal = {
  trump: 4,
  first: 1,
  currentTrickSuit: [0, 0, 0],
  currentTrickRank: [0, 0, 0],
  remainCards: "N:AK4.QJ5.KQ72.J93 J852.K93.J84.K62 QT6.A742.A53.T85 973.T86.T96.AQ74",
};

describe("サーバーのソルバー", () => {
  it("bridge-dds が持つ WebAssembly と同じものを使う", () => {
    // Fails when bridge-dds is updated: take the file from it again.
    const main = createRequire(import.meta.url).resolve("bridge-dds");
    const source = readFileSync(main.replace(/api\.js$/, "lib/dds.js"), "utf8");
    const text = /base64Decode\("([A-Za-z0-9+/=]+)"\)/.exec(source)?.[1] ?? "";
    expect(readFileSync(file, "base64")).toBe(text);
  });

  it("カードごとのトリック数の推移も、bridge-dds と同じ答えを出す", () => {
    const cards = "S2ST";
    expect(ours.AnalysePlayPBN(deal, { cards }).tricks).toEqual(
      theirs.AnalysePlayPBN(deal, { cards }).tricks,
    );
  });

  it("全員のトリック数とパーも、bridge-dds と同じ答えを出す", () => {
    const table = ours.CalcDDTablePBN({ cards: deal.remainCards });
    expect(table).toEqual(theirs.CalcDDTablePBN({ cards: deal.remainCards }));
    for (const dealer of [0, 1, 2, 3]) {
      for (const vulnerable of [0, 1, 2, 3]) {
        const par = ours.DealerPar(table, dealer, vulnerable);
        expect(par.contracts.length).toBeGreaterThan(0);
        expect(par).toEqual(theirs.DealerPar(table, dealer, vulnerable));
      }
    }
  });
});

const DECK = SUITS.flatMap((suit) => ORDER.split("").map((rank) => suit + rank));
const textOf = (hands: Record<Seat, Hand>) =>
  `N:${SEATS.map((seat) => SUITS.map((s) => hands[seat][s]).join(".")).join(" ")}`;
const cardsOf = (hand: Hand) => SUITS.flatMap((s) => hand[s].split("").map((r) => s + r));

describe("シミュレーションのソルバー", () => {
  it("どの場面のどのカードも、DDS と同じトリック数にする", () => {
    const random = mulberry(20);
    const pick = <T>(from: Array<T>) => from[Math.floor(random() * from.length)];
    for (let i = 0; i < 400; i++) {
      // Two to eleven cards each, and up to three of them on the table.
      const each = 2 + (i % 10);
      const deck = [...DECK];
      const hands: Record<Seat, Hand> = {
        N: { S: "", H: "", D: "", C: "" },
        E: { S: "", H: "", D: "", C: "" },
        S: { S: "", H: "", D: "", C: "" },
        W: { S: "", H: "", D: "", C: "" },
      };
      const dealt = Array.from({ length: 4 * each }, () =>
        deck.splice(Math.floor(random() * deck.length), 1),
      ).flat();
      dealt.forEach((card, k) => {
        const suit = SUITS.find((s) => s === card[0]) ?? "S";
        const hand = hands[SEATS[k % 4]];
        hand[suit] = ORDER.split("")
          .filter((r) => hand[suit].includes(r) || r === card[1])
          .join("");
      });
      const trump: Suit | null = pick([...SUITS, null]);
      const leader = pick(SEATS);
      const trick: Array<string> = [];
      for (let k = 0; k < i % 4; k++) {
        const hand = hands[SEATS[(SEATS.indexOf(leader) + k) % 4]];
        const held = cardsOf(hand);
        const follow = held.filter((c) => c[0] === trick[0]?.[0]);
        const card = pick(follow.length ? follow : held);
        const suit = SUITS.find((s) => s === card[0]) ?? "S";
        hand[suit] = hand[suit].replace(card[1], "");
        trick.push(card);
      }
      const theirsAt = theirs.SolveBoardPBN(
        {
          trump: trump ? SUITS.indexOf(trump) : 4,
          first: SEATS.indexOf(leader),
          currentTrickSuit: [0, 1, 2].map((k) => (trick[k] ? "SHDC".indexOf(trick[k][0]) : 0)),
          currentTrickRank: [0, 1, 2].map((k) => (trick[k] ? 14 - ORDER.indexOf(trick[k][1]) : 0)),
          remainCards: textOf(hands),
        },
        -1,
        3,
        1,
      );
      const want = new Map<string, number>();
      for (let k = 0; k < theirsAt.cards; k++) {
        const suit = SUITS[theirsAt.suit[k]];
        for (const rank of ORDER) {
          const down = 14 - ORDER.indexOf(rank);
          if (down === theirsAt.rank[k] || theirsAt.equals[k] & (1 << down)) {
            want.set(suit + rank, theirsAt.score[k]);
          }
        }
      }
      // Whatever it is told to start from, also with what it still knows of the deals before.
      const near = i % 3 === 0 ? undefined : i % 14;
      const got = ours.cardTricks({ trump, leader, trick, hands }, near);
      expect(new Map(got)).toEqual(want);
      if (trick.length === 0) {
        const most = Math.max(...want.values());
        expect(ours.leaderTricks({ trump, leader, hands }, near)).toBe(most);
      }
    }
  });

  it("estimates a whole deal to about a trick", () => {
    const random = mulberry(21);
    const off = Array.from({ length: 60 }, (_, i) => {
      const deck = [...DECK];
      const hands: Record<Seat, Hand> = {
        N: { S: "", H: "", D: "", C: "" },
        E: { S: "", H: "", D: "", C: "" },
        S: { S: "", H: "", D: "", C: "" },
        W: { S: "", H: "", D: "", C: "" },
      };
      while (deck.length) {
        const [card] = deck.splice(Math.floor(random() * deck.length), 1);
        const suit = SUITS.find((s) => s === card[0]) ?? "S";
        hands[SEATS[deck.length % 4]][suit] += card[1];
      }
      const at = { trump: [...SUITS, null][i % 5], leader: SEATS[i % 4], hands };
      return ours.leaderEstimate(at) - ours.leaderTricks(at);
    });
    expect(Math.abs(meanOf(off).mean)).toBeLessThan(0.4);
    expect(meanOf(off.map(Math.abs)).mean).toBeLessThan(0.9);
  });
});
