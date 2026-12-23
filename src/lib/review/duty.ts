// When the system leaves a hand no choice: a call that describes it to partner as agreed. The system
// card says what a call shows; which of two that fit comes first is what the courses teach
// (docs/bridge.md, 2). Where the card allows another call, the courses disagree or the hand is on
// the border of a range, there is a choice. Pure.
import type { Strain, Suit } from "../bridge";
import { parseContract, partner, SUITS } from "../bridge";
import type { Hand, Info, Shows } from "./info";
import { fits, handHcp } from "./info";
import type { Option } from "./system";

/** The system card itself makes the call; an answer to an ask for aces is read by judgement only. */
export const isRuled = (o: Option): boolean =>
  o.certainty === "agreed" || Boolean(o.rule?.startsWith("S11-"));

const wide = (r: [number, number]): [number, number] => [r[0] - 1, r[1] + 1];

/** A hand a point away from what it showed is a matter of taste, not a wrong call. */
export const near = (h: Hand, s: Shows): boolean => {
  // Two doubletons are as good as balanced.
  const flat = SUITS.every((u) => h[u].length > 1);
  return fits(h, { ...s, hcp: s.hcp && wide(s.hcp), balanced: flat ? undefined : s.balanced });
};

/** The hand is what the call shows with a point to spare. */
const clearly = (h: Hand, s: Shows): boolean =>
  fits(h, {
    ...s,
    hcp: s.hcp && [s.hcp[0] > 0 ? s.hcp[0] + 1 : 0, s.hcp[1] < 37 ? s.hcp[1] - 1 : 37],
  });

const strainOf = (text: string): Strain | null => parseContract(text)?.strain ?? null;
const isMajor = (s: Strain | null) => s === "S" || s === "H";
const hasMajor = (h: Hand) => h.S.length > 3 || h.H.length > 3;
const long = (h: Hand, s: Strain | null) => (s === null || s === "NT" ? 0 : h[s].length);

/** Below this an opening may be passed: twelve points without shape (the rule of 20 and a bit). */
const mayPass = (h: Hand) => {
  const [a, b] = SUITS.map((u) => h[u].length).sort((x, y) => y - x);
  return handHcp(h) < 13 && handHcp(h) + a + b < 22;
};

interface Rule {
  /** Why the call comes first, a sentence without its full stop. */
  why: string;
  /** Another call that describes the hand as well. */
  allows: (o: Option) => boolean;
}

/** What asks for the call `want` of this hand; null where the rules only permit it. */
function ruleOf(want: Option, h: Hand, support: Suit | null): Rule | null {
  const [section] = (want.rule ?? "").split("-");
  const strain = strainOf(want.call);
  const nt = (o: Option) => strainOf(o.call) === "NT" && near(h, o.shows);
  switch (want.rule === "S3-1" ? "S1" : section) {
    case "S1":
    case "S2": {
      return {
        why: "オープンは、点数といちばん大事な形を約束どおりに伝えます",
        allows: (o) =>
          o.call === "Pass"
            ? mayPass(h)
            : // Teachers differ over a five-card major in a balanced hand, not over a 5-4-2-2.
              nt(o) && (isMajor(strain) ? fits(h, { balanced: true }) : true),
      };
    }
    case "S4": {
      const majors = [h.S.length, h.H.length].sort((x, y) => y - x);
      return {
        why: "1NTや2NTのあとは、メジャーのフィットを先に探します",
        allows: (o) =>
          o.rule?.startsWith("S4-3") || o.rule?.startsWith("S4-4")
            ? near(h, o.shows)
            : // Five and four: a transfer or Stayman. A flat hand has nothing to ruff.
              (majors[0] > 4 && majors[1] > 3 && /^[23][CDH]$/.test(o.call)) ||
              (isMajor(strainOf(o.call)) && near(h, o.shows) && long(h, strainOf(o.call)) > 5) ||
              (nt(o) && majors[0] === 4 && SUITS.every((u) => h[u].length > 2)),
      };
    }
    case "S5": {
      if (support !== null && (strain === support || want.rule === "S5-6")) {
        return {
          why: "パートナーのメジャーのサポートは、ほかの特徴より先に伝えます",
          allows: (o) =>
            want.rule === "S5-6" &&
            near(h, o.shows) &&
            (strainOf(o.call) === support || o.rule === "S5-3"),
        };
      }
      return {
        why: "サポートがなければ、点数に合うレベルでいちばん長いスートを伝えます",
        allows: (o) =>
          near(h, o.shows) &&
          (strainOf(o.call) === "NT"
            ? // A four-card major at the one level comes before 1NT.
              want.call !== "1S"
            : strain === "NT" || long(h, strainOf(o.call)) > long(h, strain)),
      };
    }
    case "S6": {
      return {
        why: "メジャーをNTやマイナーのレイズより先に、長いほうから（4枚どうしなら下から）伝えます",
        allows: (o) => {
          if (!near(h, o.shows)) {
            return false;
          }
          const other = strainOf(o.call);
          return !hasMajor(h)
            ? true
            : isMajor(other)
              ? // Courses differ over passing by diamonds; a strong hand has time to bid both.
                strain === "D" && (handHcp(h) < 12 || long(h, other) >= h.D.length)
              : o.call === "2C" && handHcp(h) > 11 && h.C.length > long(h, strain);
        },
      };
    }
    case "S7": {
      if (support !== null && strain === support) {
        return {
          why: "パートナーのスートのサポートは、ほかの特徴より先に伝えます",
          allows: () => false,
        };
      }
      if (want.call.startsWith("1") && strain !== "NT") {
        return {
          why: "1レベルで言える4枚スートは、NTや自分のスートの繰り返しより先に伝えます",
          allows: () => false,
        };
      }
      return {
        why: "オープナーの2回目のビッドは、点数の幅と形を約束どおりに伝えます",
        allows: (o) =>
          near(h, o.shows) &&
          (!want.shows.balanced || strainOf(o.call) === "NT" || long(h, strainOf(o.call)) > 5),
      };
    }
    case "S9": {
      return {
        why: "2♣オープンのあとは、点数と長いスートを約束どおりに伝えます",
        allows: (o) => near(h, o.shows),
      };
    }
    case "S11": {
      return { why: "聞かれたエースの枚数を、そのまま答えます", allows: () => false };
    }
    default: {
      return null;
    }
  }
}

/** The call a hand had to be described with, and why, when the user made another. */
export interface Broken {
  want: Option;
  why: string;
}

/** Whether call `n` broke a rule that left no choice, given what the system has the hand make. */
export function brokenAt(
  info: Pick<Info, "calls" | "hero" | "mine">,
  n: number,
  { menu, want }: { menu: Array<Option>; want: Option | null },
): Broken | null {
  const { text } = info.calls[n - 1];
  const h = info.mine;
  if (!want || want.call === text || !isRuled(want) || !clearly(h, want.shows)) {
    return null;
  }
  const theirs = info.calls
    .slice(0, n - 1)
    .filter((c) => c.seat === partner(info.hero) && parseContract(c.text))
    .at(-1);
  const named = theirs ? strainOf(theirs.text) : null;
  const rule = ruleOf(want, h, named === "NT" ? null : named);
  if (!rule) {
    return null;
  }
  const allowed = menu.some(
    (o) =>
      o.call === text &&
      // The same strain at another level differs in strength alone.
      ((strainOf(text) !== null &&
        strainOf(text) === strainOf(want.call) &&
        want.rule !== "S4-1" &&
        near(h, o.shows)) ||
        rule.allows(o)),
  );
  return allowed ? null : { want, why: rule.why };
}
