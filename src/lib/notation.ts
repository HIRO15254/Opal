// Reads the notation of the review's texts, so that prose can show it as the rest of the app does:
// cards ("SK", "HQ95"), bids and contracts ("3NT", "4SX"), calls, references to what a judgement
// rests on ("[I3]", "[S5-4]", "[#14]") and changes ("56% → 41%"). The review's prompt prescribes
// these forms (WRITING in review/prompt.ts); the ones older reviews and rules use ("1♣", "♥KT5",
// "（I5）") are read as well. Pure.
import type { Suit } from "./bridge";
import { isSuit } from "./bridge";

export type Piece =
  | { kind: "text"; text: string }
  /** With how many of it when that follows, such as "4枚" or "5〜7枚". */
  | { kind: "suit"; suit: Suit; count: string }
  /** One card or several of a suit, ranks high to low as written. */
  | { kind: "cards"; suit: Suit; ranks: string }
  | { kind: "contract"; contract: string }
  /** "Pass", "X" or "XX". */
  | { kind: "call"; call: string }
  /** A claim ("I3"), a rule ("S5-4", "D2"), or a card of the play by its number ("#14"). */
  | { kind: "ref"; id: string }
  | { kind: "change"; from: string; to: string };

const SYMBOLS = new Map<string, Suit>([
  ["♠", "S"],
  ["♥", "H"],
  ["♦", "D"],
  ["♣", "C"],
]);
const toSuit = (s: string): Suit | null => (isSuit(s) ? s : (SYMBOLS.get(s[0]) ?? null));

const NAMED = new Map([
  ["スペード", "♠"],
  ["ハート", "♥"],
  ["ダイヤモンド", "♦"],
  ["ダイヤ", "♦"],
  ["クラブ", "♣"],
  ["エース", "A"],
  ["キング", "K"],
  ["クイーン", "Q"],
  ["ジャック", "J"],
]);
const SYMBOL_OF: Record<Suit, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const tens = (ranks: string) => ranks.replace("10", "T");
const lettered = (call: string) => call.replace(/[♠♥♦♣]\uFE0E?/, (s) => toSuit(s) ?? s);

/**
 * Texts are asked for in the notation, and stray from it now and then: a suit by its name
 * ("スペードのA"), a card explained by itself ("ST（スペード）"), a ten in figures ("KJ10"), a
 * suit's letter as a word ("Cを切る"), a call given twice. The same said in the notation.
 */
function tidy(text: string): string {
  return text
    .replace(/^(コール\d+ (\S+): )(\S+): /, (whole, head: string, call: string, again: string) =>
      lettered(again) === call ? head : whole,
    )
    .replaceAll(
      /(スペード|ハート|ダイヤモンド|ダイヤ|クラブ)(?:の(エース|キング|クイーン|ジャック|(?:10|[AKQJT2-9])+(?![A-Za-z0-9]|-\d|枚|〜|～|以|トリック|つ|巡|回)))?/g,
      (_, suit: string, ranks: string = "") =>
        `${NAMED.get(suit) ?? suit}${NAMED.get(ranks) ?? ranks}`,
    )
    .replaceAll(
      /([♠♥♦♣]\uFE0E?|[SHDC])((?:10|[AKQJT2-9])*)\s*[（(]([♠♥♦♣]\uFE0E?|[SHDC](?=10|[AKQJT]))?((?:10|[AKQJT2-9])*)[）)]/g,
      (
        whole,
        suit: string,
        ranks: string,
        suit2: string | undefined,
        ranks2: string,
        at: number,
        all: string,
      ) => {
        const before = all[at - 1] ?? "";
        const same =
          (suit2 !== undefined || ranks2 !== "") &&
          (suit2 === undefined || toSuit(suit2) === toSuit(suit)) &&
          (ranks2 === "" || tens(ranks2) === tens(ranks));
        if (!same || /[A-Za-z]/.test(before)) {
          return whole;
        }
        // "1S（♠）" is a bid; elsewhere the symbol tells the card "♠5" from the rule S5.
        const s = toSuit(suit);
        return /\d/.test(before) || suit2 === undefined || !s ? suit + ranks : SYMBOL_OF[s] + ranks;
      },
    )
    .replaceAll(/(?<=[AKQJ])10(?![01]|枚|%)/g, "T")
    .replaceAll(
      /(?<![A-Za-z0-9#])[HDC](?=[をのはがにでも])/g,
      (s) => SYMBOL_OF[isSuit(s) ? s : "S"],
    );
}

const SYMBOL = String.raw`[♠♥♦♣]\uFE0E?`;
const END = "(?![A-Za-z0-9])";
const NOTATION = new RegExp(
  [
    // A reference in brackets of its own.
    String.raw`([\[(（])(I\d{1,2}|[SFLD]\d{1,2}(?:-\d{1,2})?|#\d{1,2})[\])）]`,
    // One without, where it cannot be anything else.
    `(I\\d{1,2}|[SFLD]\\d{1,2}-\\d{1,2}|[FL]\\d{1,2}|#\\d{1,2})(?![A-Za-z0-9-])`,
    // A level, then a strain.
    `([1-7])(NT|[SHDC]|${SYMBOL})(XX|X)?${END}`,
    // A suit, then its ranks: but "♥4枚" and "♠5〜7枚" count cards.
    `([SHDC]|${SYMBOL})((?:10|[AKQJT2-9])+)(?![A-Za-z0-9]|-\\d|枚|〜|～|以)`,
    `(${SYMBOL}|[SHDC](?=\\d{1,2}(?:枚|〜|～)))(\\d{1,2}(?:[〜～]\\d{1,2})?枚)?`,
    `(Pass|XX|X)${END}`,
    String.raw`(\d{1,3}(?:\.\d+)?%?) ?→ ?(\d{1,3}(?:\.\d+)?%?)`,
  ].join("|"),
  "g",
);

/**
 * The pieces of a text. `rules` are the ids of the rules it may speak of: "D2" is one of them as
 * well as a card, and outside square brackets it is the rule only when it is among them.
 */
export function readNotation(raw: string, rules: ReadonlySet<string>): Array<Piece> {
  const text = tidy(raw);
  const pieces: Array<Piece> = [];
  let from = 0;
  for (const m of text.matchAll(NOTATION)) {
    const [
      whole,
      bracket,
      held,
      bare,
      level,
      strain,
      doubled,
      suit,
      ranks,
      symbol,
      many,
      call,
      a,
      b,
    ] = m;
    const before = text[m.index - 1] ?? "";
    // Part of a longer word; a hyphen may join two bids but not two cards.
    if (!bracket && (/[A-Za-z0-9.]/.test(before) || (suit && before === "-"))) {
      continue;
    }
    const card = suit ? toSuit(suit) : null;
    const piece = ((): Piece | null => {
      if (held) {
        const either = /^[SD][2-9]$/.test(held) && bracket !== "[" && !rules.has(held);
        return either ? null : { kind: "ref", id: held };
      }
      if (bare) {
        return { kind: "ref", id: bare };
      }
      if (level) {
        const s = strain === "NT" ? "NT" : toSuit(strain);
        return s && { kind: "contract", contract: `${level}${s}${doubled ?? ""}` };
      }
      if (card) {
        return rules.has(whole)
          ? { kind: "ref", id: whole }
          : { kind: "cards", suit: card, ranks: tens(ranks) };
      }
      if (symbol) {
        const s = toSuit(symbol);
        return s && { kind: "suit", suit: s, count: many ?? "" };
      }
      return call ? { kind: "call", call } : { kind: "change", from: a, to: b };
    })();
    if (!piece) {
      // "(D4)" that is a card: the brackets stay, and what is in them is read on its own.
      const [first, ...rest] = readNotation(held, rules);
      pieces.push({ kind: "text", text: text.slice(from, m.index + 1) }, first, ...rest);
      from = m.index + whole.length - 1;
      continue;
    }
    if (m.index > from) {
      pieces.push({ kind: "text", text: text.slice(from, m.index) });
    }
    pieces.push(piece);
    from = m.index + whole.length;
  }
  if (from < text.length) {
    pieces.push({ kind: "text", text: text.slice(from) });
  }
  return pieces;
}
