// The bidding systems as rules a program can apply: at any point of an auction, the calls a seat
// can make in the order a player considers them, and what each shows. One table says three things:
// what a call that was made tells the others (readCalls), whether a hand fits what its own call
// showed, and what a hand would call (chooseCall), which is how the simulations go on bidding.
// The user's side plays SAYC (the ids are SAYC's in knowledge.ts), the opponents the robots'
// French system. Written out for the first rounds; after that the bids are natural, sized by what
// the two hands have shown. Checked against the hands the robots held. Pure.
import type { Seat, Strain, Suit } from "../bridge";
import {
  bidRank,
  isLegalCall,
  nextSeat,
  parseContract,
  partner,
  sameSide,
  SEATS,
  SUITS,
} from "../bridge";
import type { Certainty, Hand, ReadCard, Shows } from "./info";
import { fits, handHcp } from "./info";

type Range = [number, number];
interface Said {
  seat: Seat;
  text: string;
}

/** A call a seat can make, and what it shows. */
export interface Option {
  call: string;
  shows: Shows;
  /** The rule of the system card it follows. */
  rule: string | null;
  /** In a few words, in Japanese, ending in a noun. */
  note: string;
  certainty: Exclude<Certainty, "seen">;
  /** Partner may not pass. */
  forcing: boolean;
  /** What a hand that fits also needs for the call to be chosen. */
  when?: (hand: Hand) => boolean;
}

/** What the calls of a hand add up to. */
interface Known {
  hcp: Range;
  length: Record<Suit, Range>;
}

/** An auction so far: what everyone has shown and what the next seat can call. */
interface State {
  known: Record<Seat, Known>;
  menu: Array<Option>;
  /** Partner of the seat to call made a forcing call. */
  forced: boolean;
}

const MAJORS: Array<Suit> = ["S", "H"];
const MINORS: Array<Suit> = ["D", "C"];
const UP: Array<Suit> = ["C", "D", "H", "S"];
const NAME: Record<Strain, string> = { S: "♠", H: "♥", D: "♦", C: "♣", NT: "NT" };
const MAX = 37;

const but = (us: Array<Suit>, not: Strain) => us.filter((u) => u !== not);
const strainOf = (text: string): Strain | null => parseContract(text)?.strain ?? null;
const levelOf = (text: string) => parseContract(text)?.level ?? 0;
const suitOf = (text: string): Suit | null => {
  const s = strainOf(text);
  return s === null || s === "NT" ? null : s;
};
const shape = (h: Hand) => SUITS.map((u) => h[u].length).sort((a, b) => b - a);
/** The rule of 20: the points and the two longest suits. */
const opens = (h: Hand) => {
  const [a, b] = shape(h);
  return handHcp(h) >= 12 || (handHcp(h) === 11 && 11 + a + b >= 20);
};
/** A suit worth naming on its own strength. */
const good = (ranks: string) =>
  ranks.split("").filter((r) => "AKQ".includes(r)).length > 1 ||
  ranks.split("").filter((r) => "AKQJT".includes(r)).length > 2;
const short = (h: Hand) => shape(h)[3] <= 1;
const aces = (h: Hand) => SUITS.filter((u) => h[u].includes("A")).length;
const stopped = (h: Hand, u: Suit) =>
  h[u].includes("A") ||
  (h[u].includes("K") && h[u].length > 1) ||
  (h[u].includes("Q") && h[u].length > 2);

const make =
  (certainty: Option["certainty"]) =>
  (
    call: string,
    shows: Shows,
    note: string,
    more: { rule?: string; forcing?: boolean; when?: (hand: Hand) => boolean } = {},
  ): Option => ({
    call,
    shows,
    note,
    rule: more.rule ?? null,
    forcing: more.forcing ?? false,
    certainty,
    ...(more.when && { when: more.when }),
  });
const agreed = make("agreed");
const inferred = make("inferred");

// --- The first call of the auction ---------------------------------------------------------------

function openings(sayc: boolean): Array<Option> {
  const one: Range = [11, 21];
  const weak: Range = [5, sayc ? 11 : 10];
  return [
    agreed("2C", { hcp: [16, MAX] }, "強い人工的なオープン", {
      rule: "S3-1",
      forcing: true,
      when: (h) => handHcp(h) > (shape(h)[0] > 6 ? 18 : 21),
    }),
    agreed("2NT", { hcp: [20, 21], balanced: true }, "強いバランス型", { rule: "S2-1" }),
    agreed("1NT", { hcp: [15, 17], balanced: true }, "バランス型", {
      rule: "S2-1",
      when: (h) => MAJORS.every((u) => h[u].length < 5),
    }),
    agreed(
      "1S",
      {
        hcp: one,
        length: { S: [5, 13] },
        compare: [
          ["S", ">=", "H"],
          ["S", ">=", "D"],
          ["S", ">=", "C"],
        ],
      },
      "5枚メジャー",
      { rule: "S1-1", when: opens },
    ),
    agreed(
      "1H",
      {
        hcp: one,
        length: { H: [5, 13] },
        compare: [
          ["H", ">", "S"],
          ["H", ">=", "D"],
          ["H", ">=", "C"],
        ],
      },
      "5枚メジャー",
      { rule: "S1-1", when: opens },
    ),
    agreed(
      "1D",
      {
        hcp: one,
        either: [
          { length: { D: [4, 13] }, compare: [["D", ">=", "C"]] },
          { length: { S: [4, 4], H: [4, 4], D: [3, 3], C: [2, 2] } },
        ],
      },
      "5枚メジャーなし、♦が長い",
      { rule: "S1-2", when: opens },
    ),
    agreed(
      "1C",
      {
        hcp: one,
        length: { C: [3, 13] },
        either: [{ compare: [["C", ">", "D"]] }, { length: { D: [3, 3], C: [3, 3] } }],
      },
      "5枚メジャーなし、♣が長いか3-3",
      { rule: "S1-2", when: opens },
    ),
    ...(sayc
      ? []
      : [
          agreed("2D", { hcp: [16, MAX] }, "ゲームフォーシングの強い手", {
            forcing: true,
            when: (h) => handHcp(h) > 23,
          }),
        ]),
    ...(sayc ? (["S", "H", "D"] as const) : (["S", "H"] as const)).map((u) =>
      agreed(`2${u}`, { hcp: weak, length: { [u]: [6, 7] } }, "ウィーク2", {
        rule: "S3-2",
        when: (h) => good(h[u]) && handHcp(h) > 5,
      }),
    ),
    ...SUITS.map((u) =>
      agreed(`3${u}`, { hcp: [4, 11], length: { [u]: [6, 13] } }, "プリエンプト", {
        rule: "S3-3",
        when: (h) => h[u].length === 7,
      }),
    ),
    ...SUITS.map((u) =>
      agreed(`4${u}`, { hcp: [4, 12], length: { [u]: [7, 13] } }, "プリエンプト", {
        rule: "S3-3",
        when: (h) => h[u].length > 7,
      }),
    ),
    inferred("Pass", { hcp: [0, 12] }, "オープンの強さなし"),
  ];
}

// --- Partner opened ------------------------------------------------------------------------------

const noMajor = (h: Hand) => h.S.length < 4 && h.H.length < 4;

/** Suits in the order a hand names them: the longest first, of four-card suits the cheapest. */
const firstOf = (h: Hand, among: Array<Suit>): Suit | null => {
  const most = Math.max(...among.map((u) => h[u].length));
  const same = new Set(among.filter((u) => h[u].length === most));
  const order = most >= 5 ? SUITS : UP;
  return order.find((u) => same.has(u)) ?? null;
};

/** A new suit a level higher than it takes. */
const jumpShifts = (m: Suit, sayc: boolean): Array<Option> =>
  sayc
    ? but(UP, m).map((u) =>
        agreed(
          `${UP.indexOf(u) > UP.indexOf(m) ? 2 : 3}${u}`,
          { hcp: [15, MAX], length: { [u]: [5, 13] } },
          "強いジャンプシフト",
          { rule: "S5-9", forcing: true, when: (h) => handHcp(h) > 18 && h[u].length > 5 },
        ),
      )
    : [];

function answersToMajor(m: Suit, sayc: boolean, passed: boolean): Array<Option> {
  const other: Array<Option> =
    m === "H"
      ? [
          agreed("1S", { hcp: [5, MAX], length: { S: [4, 13] } }, "4枚以上の♠", {
            rule: "S5-1",
            forcing: !passed,
            when: (h) => h.H.length < 3 || handHcp(h) > 11,
          }),
        ]
      : [];
  const lower = UP.slice(0, UP.indexOf(m));
  const raise: Range = [3, 13];
  return [
    ...(sayc
      ? [
          agreed(
            "2NT",
            { hcp: [13, MAX], length: { [m]: [4, 13] } },
            "ゲームフォーシングのレイズ",
            {
              rule: "S5-6",
              forcing: true,
            },
          ),
          agreed(`4${m}`, { hcp: [0, 10], length: { [m]: [5, 13] } }, "切り札の長い弱い手", {
            rule: "S5-8",
            when: short,
          }),
          agreed(`3${m}`, { hcp: [10, 12], length: { [m]: raise } }, "リミットレイズ", {
            rule: "S5-5",
          }),
          agreed(`2${m}`, { hcp: [5, 10], length: { [m]: raise } }, "シングルレイズ", {
            rule: "S5-4",
            when: (h) => handHcp(h) > 5 || short(h),
          }),
        ]
      : [
          agreed(`4${m}`, { hcp: [0, 10], length: { [m]: [5, 13] } }, "切り札の長い弱い手", {
            when: short,
          }),
          agreed(`3${m}`, { hcp: [9, 12], length: { [m]: [4, 13] } }, "4枚サポートのインバイト"),
          agreed("2NT", { hcp: [10, 12], length: { [m]: [3, 3] } }, "3枚サポートのインバイト", {
            forcing: true,
          }),
          agreed(`2${m}`, { hcp: [5, 10], length: { [m]: raise } }, "シングルレイズ", {
            when: (h) => handHcp(h) > 5 || short(h),
          }),
        ]),
    ...other,
    ...lower.map((u) =>
      agreed(
        `2${u}`,
        { hcp: [sayc ? 10 : 11, MAX], length: { [u]: [u === "H" ? 5 : 4, 13] } },
        "2レベルの新しいスート",
        { rule: "S5-3", forcing: true, when: (h) => firstOf(h, lower) === u },
      ),
    ),
    agreed(
      "3NT",
      { hcp: [13, 17], balanced: true, length: { [m]: [2, 3] } },
      "ゲームの強さのバランス型",
      { rule: "S5-7" },
    ),
    agreed(
      "1NT",
      { hcp: [6, 10], length: { [m]: [0, 2], ...(m === "H" && { S: [0, 3] }) } },
      "サポートのない弱めの手",
      { rule: "S5-2" },
    ),
    ...jumpShifts(m, sayc),
    inferred("Pass", { hcp: [0, 6] }, "応答の強さなし"),
  ];
}

function answersToMinor(m: Suit, sayc: boolean, passed: boolean): Array<Option> {
  const ones = m === "C" ? (["D", "H", "S"] as const) : (["H", "S"] as const);
  const none = { S: [0, 3] satisfies Range, H: [0, 3] satisfies Range };
  const support = m === "C" ? 5 : 4;
  return [
    ...ones.map((u) =>
      agreed(`1${u}`, { hcp: [5, MAX], length: { [u]: [4, 13] } }, `4枚以上の${NAME[u]}`, {
        rule: "S6-2",
        forcing: !passed,
        when: (h) => firstOf(h, [...ones]) === u && (handHcp(h) > 5 || h[u].length > 4),
      }),
    ),
    ...(m === "D"
      ? [
          agreed("2C", { hcp: [10, MAX], length: { C: [4, 13] } }, "2レベルの新しいスート", {
            forcing: true,
            when: (h) => h.C.length > 4 || h.D.length < 4,
          }),
        ]
      : []),
    agreed(
      "3NT",
      { hcp: sayc ? [13, 18] : [13, 15], balanced: true, length: none },
      "ゲームの強さのバランス型",
      { rule: "S6-4", when: (h) => handHcp(h) > 15 || !sayc },
    ),
    agreed(
      "2NT",
      { hcp: sayc ? [11, 15] : [11, 12], balanced: true, length: none },
      sayc ? "ゲームフォーシングのバランス型" : "インバイトのバランス型",
      { rule: "S6-4", forcing: sayc && !passed, when: (h) => handHcp(h) > 12 || !sayc || passed },
    ),
    agreed(`3${m}`, { hcp: [10, 12], length: { ...none, [m]: [support, 13] } }, "リミットレイズ", {
      rule: "S6-3",
    }),
    agreed(`2${m}`, { hcp: [6, 10], length: { ...none, [m]: [support, 13] } }, "シングルレイズ", {
      rule: "S6-3",
      when: (h) => noMajor(h) && shape(h)[3] < 3,
    }),
    agreed("1NT", { hcp: [6, 11], length: none }, "4枚メジャーのない弱めの手", { rule: "S6-4" }),
    ...jumpShifts(m, sayc),
    inferred("Pass", { hcp: [0, 6] }, "応答の強さなし"),
  ];
}

/**
 * Over partner's 1NT (level 1) or 2NT (level 2). `more`: the points partner has beyond what the
 * call shows as an opening.
 */
function answersToNT(level: 1 | 2, sayc: boolean, more = 0): Array<Option> {
  const at = level + 1;
  const [invite, game] = level === 1 ? [8, 10] : [4 - more, 5 - more];
  const slam = (level === 1 ? 17 : 13) - more;
  const id = (rule: string) => ({ rule: level === 1 ? rule : "S4-7" });
  const flat = { S: [0, 4] satisfies Range, H: [0, 4] satisfies Range };
  return [
    ...MAJORS.map((u) =>
      agreed(
        `4${u}`,
        { hcp: [level === 1 ? 9 : 4 - more, 15], length: { [u]: [6, 13] } },
        "メジャーでのゲーム",
        { when: () => false },
      ),
    ),
    agreed(`${at}D`, { length: { H: [5, 13] } }, "♥へのトランスファー", {
      ...id("S4-2"),
      forcing: true,
      when: (h) => h.H.length >= h.S.length && h.S.length < 5,
    }),
    agreed(`${at}H`, { length: { S: [5, 13] } }, "♠へのトランスファー", {
      ...id("S4-2"),
      forcing: true,
    }),
    agreed(
      `${at}C`,
      { hcp: [invite, MAX], either: MAJORS.map((u): Shows => ({ length: { [u]: [4, 4] } })) },
      "ステイマン、4枚メジャー",
      { ...id("S4-1"), forcing: true, when: (h) => shape(h)[3] < 3 || handHcp(h) > game + 4 },
    ),
    ...(level === 1
      ? [
          sayc
            ? agreed(
                "2S",
                { hcp: [0, 8], either: MINORS.map((u): Shows => ({ length: { [u]: [6, 13] } })) },
                "マイナーでのサインオフ",
                { rule: "S4-3", forcing: true },
              )
            : agreed("2S", { length: { C: [5, 13] } }, "♣へのトランスファー", { forcing: true }),
          agreed("2NT", { hcp: [8, 9], length: flat }, "インバイト"),
        ]
      : []),
    ...(level === 1
      ? [
          ...MINORS.map((u) =>
            agreed(`3${u}`, { hcp: [6, 13], length: { [u]: [6, 13] } }, "6枚スートのインバイト", {
              rule: "S4-4",
              when: (h) => handHcp(h) > 6 && handHcp(h) < 9,
            }),
          ),
          ...MAJORS.map((u) =>
            agreed(`3${u}`, { hcp: [13, MAX], length: { [u]: [6, 13] } }, "スラムを探る6枚スート", {
              rule: "S4-4",
              forcing: true,
              when: () => false,
            }),
          ),
        ]
      : []),
    agreed("6NT", { hcp: [slam, MAX], length: flat }, "スラム", {
      when: (h) => handHcp(h) > slam,
    }),
    agreed(
      "4NT",
      { hcp: level === 1 ? [15, 17] : [11 - more, 12 - more], length: flat },
      "6NTへのインバイト",
      { rule: "S4-5" },
    ),
    agreed("3NT", { hcp: [game - 1, slam - 1], length: flat }, "ゲーム", {
      when: (h) => handHcp(h) >= game,
    }),
    inferred("Pass", { hcp: [0, invite] }, "ゲームの見込みなし"),
  ];
}

function answersToStrong(sayc: boolean): Array<Option> {
  return [
    ...(sayc
      ? [
          ...MAJORS.map((u) =>
            agreed(`2${u}`, { hcp: [7, MAX], length: { [u]: [5, 13] } }, "良い5枚スート", {
              rule: "S9-1",
              forcing: true,
            }),
          ),
          ...MINORS.map((u) =>
            agreed(`3${u}`, { hcp: [7, MAX], length: { [u]: [5, 13] } }, "良い5枚スート", {
              rule: "S9-1",
              forcing: true,
            }),
          ),
        ]
      : []),
    ...(sayc
      ? [
          agreed("2NT", { hcp: [8, MAX], balanced: true as const }, "良いバランス型", {
            rule: "S9-1",
            forcing: true,
            when: () => false,
          }),
        ]
      : []),
    agreed("2D", {}, "ウェイティング", { rule: "S9-1", forcing: true }),
  ];
}

function answersToWeak(u: Suit, level: number, sayc: boolean): Array<Option> {
  const game = UP.indexOf(u) > 1 ? `4${u}` : `5${u}`;
  return [
    agreed(game, { length: { [u]: [2, 13] } }, "ゲーム", {
      when: (h) => handHcp(h) > 14 && h[u].length >= (level === 2 ? 2 : 1),
    }),
    ...(level === 2
      ? [
          agreed("2NT", { hcp: [14, MAX] }, "オープナーの手への問い", {
            ...(sayc && { rule: "S10-1" }),
            forcing: true,
          }),
          agreed(`3${u}`, { hcp: [0, 14], length: { [u]: [3, 13] } }, "押し上げるレイズ", {
            ...(sayc && { rule: "S10-2" }),
          }),
        ]
      : []),
    inferred("3NT", { hcp: [15, MAX] }, "ゲーム", { when: (h) => handHcp(h) > 16 }),
    inferred("Pass", { hcp: [0, 15] }, "ゲームの見込みなし"),
  ];
}

// --- The opener's second call, nobody else in ----------------------------------------------------

function rebids(open: string, reply: string, sayc: boolean): Array<Option> | null {
  const x = suitOf(open);
  const y = strainOf(reply);
  const level = levelOf(reply);
  if (open === "1NT" || open === "2NT") {
    return rebidsOfNT(open, reply, open === "1NT" ? 17 : 21);
  }
  if (!x || y === null || levelOf(open) !== 1) {
    return null;
  }
  const major = MAJORS.includes(x);
  if (y === x) {
    const game = major ? `4${x}` : "3NT";
    return level === 2
      ? [
          agreed(game, { hcp: [17, 21] }, "ゲームの強さ", {
            rule: "S7-3",
            when: (h) => handHcp(h) > 18,
          }),
          agreed(`3${x}`, { hcp: [15, 18], length: { [x]: [5, 13] } }, "インバイト", {
            rule: "S7-2",
            when: (h) => handHcp(h) > 15,
          }),
          inferred("2NT", { hcp: [16, 19] }, "インバイト", { when: () => !major }),
          ...but(UP, x).map((u) =>
            inferred(
              `${UP.indexOf(u) > UP.indexOf(x) ? 2 : 3}${u}`,
              { hcp: [14, 21], length: { [u]: [3, 13] } },
              "ゲームを探る新しいスート",
              { forcing: true, when: () => false },
            ),
          ),
          inferred("Pass", { hcp: [11, 16] }, "ミニマム"),
        ]
      : level === 3
        ? [
            agreed(game, { hcp: [13, 21] }, "インバイトを受けた手", {
              when: (h) => handHcp(h) > 13 || (major && short(h)),
            }),
            inferred("Pass", { hcp: [11, 14] }, "ミニマム"),
          ]
        : null;
  }
  if (major && reply === "2NT") {
    return sayc
      ? [
          ...but(UP, x).map((u) =>
            agreed(`3${u}`, { length: { [u]: [0, 1] } }, `${NAME[u]}がショート`, {
              rule: "S5-6",
              forcing: true,
            }),
          ),
          agreed(`3${x}`, { hcp: [17, 21] }, "ショートのない強い手", {
            rule: "S5-6",
            forcing: true,
          }),
          agreed("3NT", { hcp: [14, 17] }, "ショートのない中くらいの手", { rule: "S5-6" }),
          agreed(`4${x}`, { hcp: [11, 15] }, "ミニマム", { rule: "S5-6" }),
        ]
      : [
          agreed(`4${x}`, { hcp: [13, 19] }, "インバイトを受けた手", {
            when: (h) => handHcp(h) > 13,
          }),
          agreed(`3${x}`, { hcp: [11, 14] }, "ミニマム"),
        ];
  }
  const long = (n: number): Shows["length"] => ({ [x]: [n, 13] });
  if (y === "NT") {
    if (level !== 1) {
      return null;
    }
    return [
      agreed("3NT", { hcp: [18, 21], balanced: true }, "強いバランス型", {
        rule: "S7-3",
        when: (h) => handHcp(h) > 18,
      }),
      agreed("2NT", { hcp: [17, 19] }, "強いバランス型", {
        rule: "S7-3",
        when: (h) => shape(h)[3] > 1,
      }),
      agreed(`3${x}`, { hcp: [15, 19], length: long(6) }, "強い6枚スート", {
        rule: "S7-2",
        when: (h) => handHcp(h) > 15,
      }),
      agreed(
        `2${x}`,
        { hcp: [11, 16], length: long(major ? 6 : 5) },
        "オープニングスートのリビッド",
        {
          rule: "S7-1",
          when: (h) => h[x].length > 5,
        },
      ),
      ...UP.slice(0, UP.indexOf(x)).map((u) =>
        agreed(`2${u}`, { hcp: [11, 18], length: { [u]: [major ? 3 : 4, 13] } }, "2つ目のスート", {
          rule: "S7-1",
          when: (h) => h[u].length > 3 && shape(h)[3] < 2,
        }),
      ),
      ...UP.slice(UP.indexOf(x) + 1).map((u) =>
        agreed(`2${u}`, { hcp: [16, 21], length: { [u]: [4, 13] } }, "リバース", {
          rule: "S7-2",
          forcing: true,
        }),
      ),
      ...UP.slice(0, UP.indexOf(x)).map((u) =>
        agreed(`3${u}`, { hcp: [16, 21], length: { [u]: [4, 13] } }, "ジャンプシフト", {
          rule: "S7-3",
          forcing: true,
          when: (h) => handHcp(h) > 18,
        }),
      ),
      inferred("Pass", { hcp: [11, 16], length: { [x]: [major ? 5 : 3, 6] } }, "ミニマム"),
    ];
  }
  const raise: Range = [y === "S" || y === "H" ? 4 : 4, 13];
  if (level === 1) {
    const between = UP.slice(UP.indexOf(y) + 1);
    const cheap = UP.slice(0, UP.indexOf(x));
    const dear = UP.slice(UP.indexOf(x) + 1).filter((u) => UP.indexOf(u) < UP.indexOf(y));
    return [
      agreed(
        MAJORS.includes(y) ? `4${y}` : "3NT",
        { hcp: [18, 21], length: { [y]: raise } },
        "強いレイズ",
        {
          rule: "S7-3",
          when: (h) => handHcp(h) > 18,
        },
      ),
      agreed(`3${y}`, { hcp: [15, 18], length: { [y]: raise } }, "ジャンプレイズ", {
        rule: "S7-2",
        when: (h) => handHcp(h) > 15,
      }),
      agreed(`2${y}`, { hcp: [11, 16], length: { [y]: [3, 13] } }, "シングルレイズ", {
        rule: "S7-1",
        when: (h) => h[y].length > 3,
      }),
      agreed("2NT", { hcp: [18, 19], balanced: true }, "強いバランス型", { rule: "S7-3" }),
      ...between.map((u) =>
        agreed(`1${u}`, { hcp: [11, 18], length: { [u]: [4, 13] } }, "1レベルの新しいスート", {
          rule: "S7-1",
        }),
      ),
      ...between.map((u) =>
        agreed(`2${u}`, { hcp: [18, 21], length: { [u]: [4, 13] } }, "ジャンプシフト", {
          rule: "S7-3",
          forcing: true,
          when: () => false,
        }),
      ),
      agreed("1NT", { hcp: [11, 15], balanced: true }, "ミニマムのバランス型", { rule: "S7-1" }),
      agreed(`3${x}`, { hcp: [15, 19], length: long(6) }, "強い6枚スート", {
        rule: "S7-2",
        when: (h) => handHcp(h) > 15,
      }),
      agreed(`2${x}`, { hcp: [11, 16], length: long(5) }, "オープニングスートのリビッド", {
        rule: "S7-1",
        when: (h) => h[x].length > 5,
      }),
      ...dear.map((u) =>
        agreed(`2${u}`, { hcp: [16, 21], length: { [u]: [4, 13], [x]: [4, 13] } }, "リバース", {
          rule: "S7-2",
          forcing: true,
        }),
      ),
      ...but(cheap, y).map((u) =>
        agreed(`2${u}`, { hcp: [11, 18], length: { [u]: [4, 13] } }, "2つ目のスート", {
          rule: "S7-1",
        }),
      ),
      ...but(cheap, y).map((u) =>
        agreed(`3${u}`, { hcp: [17, 21], length: { [u]: [4, 13] } }, "ジャンプシフト", {
          rule: "S7-3",
          forcing: true,
          when: () => false,
        }),
      ),
      agreed("1NT", { hcp: [11, 15] }, "ミニマム", {
        rule: "S7-1",
        when: (h) => shape(h)[3] > 0 && handHcp(h) < 15,
      }),
      inferred(`2${x}`, { hcp: [11, 18], length: long(5) }, "オープニングスートのリビッド"),
    ];
  }
  if (level !== 2) {
    return null;
  }
  // After a new suit at the two level.
  const others = SUITS.filter((u) => u !== x && u !== y);
  return [
    agreed(`4${y}`, { hcp: [15, 21], length: { [y]: raise } }, "強いレイズ", {
      rule: "S7-2",
      when: (h) => MAJORS.includes(y) && handHcp(h) > 15,
    }),
    agreed(`3${y}`, { hcp: [11, 21], length: { [y]: raise } }, "レイズ", { rule: "S7-1" }),
    agreed(`3${x}`, { hcp: [15, 21], length: long(6) }, "強い6枚スート", {
      rule: "S7-2",
      forcing: true,
      when: (h) => handHcp(h) > 15,
    }),
    agreed(`2${x}`, { hcp: [11, 17], length: long(5) }, "オープニングスートのリビッド", {
      rule: "S7-1",
      forcing: true,
      when: (h) => h[x].length > 5,
    }),
    agreed("3NT", { hcp: [17, 20] }, "強いバランス型", {
      rule: "S7-3",
      when: (h) => shape(h)[3] > 1 && handHcp(h) > 17,
    }),
    ...others.map((u) => {
      const low = UP.indexOf(u) > UP.indexOf(y) ? 2 : 3;
      const reverse = low === 3 || UP.indexOf(u) > UP.indexOf(x);
      return agreed(
        `${low}${u}`,
        { hcp: [reverse ? 14 : 11, 21], length: { [u]: [4, 13] } },
        reverse ? "強さのある2つ目のスート" : "2つ目のスート",
        { rule: reverse ? "S7-2" : "S7-1", forcing: true },
      );
    }),
    agreed("2NT", { hcp: [12, 17] }, "バランス型", {
      rule: "S7-1",
      forcing: true,
      when: (h) => shape(h)[3] > 1,
    }),
    inferred(`2${x}`, { hcp: [11, 21], length: long(5) }, "オープニングスートのリビッド", {
      forcing: true,
    }),
  ];
}

/** `top`: the most points opener can have. */
function rebidsOfNT(open: "1NT" | "2NT", reply: string, top: number): Array<Option> | null {
  const at = levelOf(open) + 1;
  if (levelOf(reply) === 4 && strainOf(reply) === "NT") {
    return [
      agreed("6NT", { hcp: [top - 1, top] }, "インバイトを受けた手", {
        when: (h) => handHcp(h) === top,
      }),
      inferred("Pass", { hcp: [top - 2, top - 1] }, "ミニマム"),
    ];
  }
  if (levelOf(reply) !== at) {
    return null;
  }
  const id = (rule: string) => ({ rule: open === "1NT" ? rule : "S4-7" });
  switch (strainOf(reply)) {
    case "C": {
      return [
        agreed(`${at}H`, { length: { H: [4, 5] } }, "4枚の♥", id("S4-1")),
        agreed(`${at}S`, { length: { S: [4, 5], H: [2, 3] } }, "4枚の♠、4枚の♥なし", id("S4-1")),
        agreed(`${at}D`, { length: { S: [2, 3], H: [2, 3] } }, "4枚メジャーなし", id("S4-1")),
        // Not in the booklet; Funbridge's robots answer so.
        inferred(`${at}NT`, { length: { S: [4, 4], H: [4, 4] } }, "両方の4枚メジャー", {
          when: () => false,
        }),
        ...MAJORS.map((u) =>
          inferred(
            `${at + 1}${u}`,
            { hcp: [top - 2, top], length: { [u]: [5, 5] } },
            "5枚メジャー",
            {
              when: () => false,
            },
          ),
        ),
      ];
    }
    case "D":
    case "H": {
      const m = strainOf(reply) === "D" ? "H" : "S";
      return [
        agreed(
          `${at + 1}${m}`,
          { hcp: [top - 1, top], length: { [m]: [4, 5] } },
          "4枚サポートの強い手",
          {
            ...id("S4-2"),
            when: (h) => at === 2 && handHcp(h) === top,
          },
        ),
        agreed(`${at}${m}`, { length: { [m]: [2, 5] } }, "トランスファーの受け", id("S4-2")),
      ];
    }
    case "S": {
      return at === 2 ? [agreed("3C", {}, "マイナーのリレー", { rule: "S4-3" })] : null;
    }
    default: {
      return [
        agreed("3NT", { hcp: [top - 1, top] }, "インバイトを受けた手"),
        inferred("Pass", { hcp: [top - 2, top - 1] }, "ミニマム"),
      ];
    }
  }
}

// --- They opened, or came in ---------------------------------------------------------------------

/** Five cards or more in each suit. */
const both = (us: Array<Suit>): Shows["length"] => Object.fromEntries(us.map((u) => [u, [5, 13]]));

/** Our side has only passed and an opponent opened. */
function overcalls(
  open: string,
  last: string,
  sayc: boolean,
  balancing: boolean,
  passed: boolean,
): Array<Option> {
  const theirs = suitOf(open);
  const top = parseContract(last);
  const level = levelOf(open);
  if (!top) {
    return [];
  }
  const cheapest = (u: Strain) => {
    const n =
      top.level + (bidRank({ level: top.level, strain: u, doubled: "" }) > bidRank(top) ? 0 : 1);
    return n;
  };
  // A hand that could not open has less to come in with, and everybody knows.
  const less = balancing || passed ? 3 : 0;
  // Only the balancing seat comes in lighter for it.
  const light = balancing ? 3 : 0;
  if (!theirs) {
    // Over their notrump.
    return [
      agreed("X", { hcp: [15, MAX] }, "強い手", { when: (h) => handHcp(h) > 15 }),
      ...SUITS.map((u) =>
        inferred(
          `${cheapest(u)}${u}`,
          { hcp: [7, 16], length: { [u]: [5, 13] } },
          `長い${NAME[u]}`,
          { when: (h) => handHcp(h) > 9 && h[u].length > 5 },
        ),
      ),
      inferred("Pass", { hcp: [0, 16] }, "入る手なし"),
    ];
  }
  const rest = SUITS.filter((u) => u !== theirs);
  const majors = rest.filter((u) => MAJORS.includes(u));
  const minors = rest.filter((u) => MINORS.includes(u));
  const suits = rest.map((u) => ({ u, n: cheapest(u) }));
  const best = (h: Hand, u: Suit) =>
    rest.every(
      (v) =>
        h[v].length < h[u].length ||
        (h[v].length === h[u].length && SUITS.indexOf(u) <= SUITS.indexOf(v)),
    );
  const notrump = cheapest("NT");
  return [
    ...(level === 1 && last === open && !balancing
      ? [
          agreed(
            `2${theirs}`,
            MINORS.includes(theirs)
              ? { hcp: [6, MAX], length: both(majors) }
              : {
                  hcp: [6, MAX],
                  either: minors.map((u): Shows => ({ length: both([...majors, u]) })),
                },
            "マイケルズ、5-5",
            { rule: "S12-5", forcing: true, when: (h) => handHcp(h) > 7 },
          ),
          agreed(
            "2NT",
            { hcp: [6, MAX], length: both(UP.filter((u) => u !== theirs).slice(0, 2)) },
            "アンユージュアル、下の2スートの5-5",
            { rule: "S12-4", forcing: true, when: (h) => handHcp(h) > 7 },
          ),
        ]
      : []),
    agreed(
      `${notrump}NT`,
      {
        hcp: notrump === 1 ? (balancing ? [10, 15] : [15, 18]) : [15, 20],
        ...(notrump < 3 && { balanced: true as const }),
      },
      "ストッパーのあるバランス型",
      { rule: balancing ? "S12-6" : "S12-2", when: (h) => stopped(h, theirs) && notrump < 4 },
    ),
    ...(passed
      ? []
      : [
          agreed("X", { hcp: [18 - less, MAX] }, "強い手のダブル", {
            rule: "S12-1",
            forcing: true,
          }),
        ]),
    ...suits.map(({ u, n }) =>
      agreed(
        `${n}${u}`,
        {
          hcp: [(n === 1 ? 7 : n === 2 ? 9 : 11) - less, sayc ? 17 : 18],
          length: { [u]: [5, 13] },
        },
        `5枚以上の${NAME[u]}のオーバーコール`,
        {
          rule: "S12-1",
          when: (h) =>
            best(h, u) &&
            (n === 1
              ? handHcp(h) > (good(h[u]) ? 7 : 9) - light
              : handHcp(h) > (n === 2 ? 10 : 12) - light &&
                (h[u].length > 5 || (handHcp(h) > 13 && good(h[u])))),
        },
      ),
    ),
    agreed(
      "X",
      {
        hcp: [11 - less, MAX],
        length: {
          [theirs]: [0, 3],
          ...Object.fromEntries(majors.map((u) => [u, [3, 5]])),
        },
      },
      "テイクアウト・ダブル",
      {
        rule: level > 1 ? "S12-7" : "S12-1",
        forcing: true,
        when: (h) =>
          handHcp(h) > 11 - light + (top.level > 2 ? 1 : 0) &&
          rest.every((u) => h[u].length > 2) &&
          h[theirs].length < 3,
      },
    ),
    ...suits.map(({ u, n }) =>
      agreed(
        `${n + 1}${u}`,
        { hcp: [3, 11], length: { [u]: [6, 13] } },
        "弱いジャンプ・オーバーコール",
        {
          rule: "S12-3",
          when: (h) =>
            good(h[u]) && level === 1 && (n === 1 ? handHcp(h) > 4 : n < 3 && h[u].length > 6),
        },
      ),
    ),
    ...suits.flatMap(({ u, n }) =>
      level === 1 && n + 2 < 5
        ? [
            agreed(`${n + 2}${u}`, { hcp: [3, 12], length: { [u]: [7, 13] } }, "プリエンプト", {
              rule: "S12-3",
              when: (h) => h[u].length === (n === 1 ? 7 : 8),
            }),
          ]
        : [],
    ),
    inferred("Pass", { hcp: [0, 15] }, "入る手なし"),
  ];
}

/** Partner doubled for takeout. */
function answersToDouble(open: string, last: string, free: boolean): Array<Option> {
  const theirs = suitOf(open);
  const top = parseContract(last);
  if (!theirs || !top) {
    return [];
  }
  const rest = SUITS.filter((u) => u !== theirs);
  const at = (u: Strain) =>
    top.level + (bidRank({ level: top.level, strain: u, doubled: "" }) > bidRank(top) ? 0 : 1);
  const pick = (h: Hand) => {
    const long = Math.max(...rest.map((u) => h[u].length));
    return (
      rest.find((u) => h[u].length === long || (MAJORS.includes(u) && h[u].length >= 4)) ?? rest[0]
    );
  };
  const low = free ? 6 : 0;
  return [
    agreed(`${at(theirs)}${theirs}`, { hcp: [11, MAX] }, "強い手のキュービッド", {
      rule: "S12-8",
      forcing: true,
      when: (h) => handHcp(h) > 11,
    }),
    ...rest.map((u) =>
      agreed(
        `${at(u) + 1}${u}`,
        // A jump to game is made to play it.
        { hcp: [8, MAJORS.includes(u) && at(u) === 3 ? 17 : 12], length: { [u]: [4, 13] } },
        "インバイトのジャンプ",
        {
          rule: "S12-8",
          when: (h) => pick(h) === u && handHcp(h) > 8 && at(u) < 3,
        },
      ),
    ),
    inferred(`${at("NT")}NT`, { hcp: [6, 12] }, "ストッパーのある手", {
      when: (h) =>
        stopped(h, theirs) && MAJORS.every((u) => u === theirs || h[u].length < 4) && at("NT") < 3,
    }),
    ...rest.map((u) =>
      agreed(`${at(u)}${u}`, { hcp: [low, 11], length: { [u]: [3, 13] } }, "いちばん長いスート", {
        rule: "S12-8",
        when: (h) => pick(h) === u && at(u) < (free ? 3 : 5),
      }),
    ),
    inferred(
      "Pass",
      free ? { hcp: [0, 9] } : { hcp: [4, MAX], length: { [theirs]: [4, 13] } },
      free ? "弱い手" : "ペナルティのパス",
    ),
  ];
}

/** Partner overcalled in a suit. */
function answersToOvercall(theirs: Suit | null, p: string, last: string): Array<Option> {
  const u = suitOf(p);
  const top = parseContract(last);
  if (!u || !top) {
    return [];
  }
  const at = (s: Strain) =>
    top.level + (bidRank({ level: top.level, strain: s, doubled: "" }) > bidRank(top) ? 0 : 1);
  const game = MAJORS.includes(u) ? `4${u}` : `5${u}`;
  const up = at(u);
  return [
    ...(theirs
      ? [
          agreed(
            `${at(theirs)}${theirs}`,
            { hcp: [11, MAX], length: { [u]: [3, 13] } },
            "強いレイズのキュービッド",
            { rule: "S12-1", forcing: true, when: (h) => handHcp(h) > 11 && at(theirs) < 4 },
          ),
        ]
      : []),
    inferred(game, { length: { [u]: [3, 13] } }, "ゲーム", {
      when: (h) => (h[u].length > 4 && short(h)) || (handHcp(h) > 13 && h[u].length > 2),
    }),
    ...(up < 4
      ? [
          inferred(
            `${up + 1}${u}`,
            { hcp: [3, 10], length: { [u]: [4, 13] } },
            "押し上げるレイズ",
            {
              when: (h) => up < 3 && h[u].length > 3 && handHcp(h) < 8 && short(h),
            },
          ),
          inferred(`${up}${u}`, { hcp: [5, 12], length: { [u]: [3, 13] } }, "レイズ", {
            when: (h) => handHcp(h) > (up > 2 ? 7 : 5),
          }),
        ]
      : []),
    ...SUITS.filter((v) => v !== u && v !== theirs).map((v) =>
      inferred(`${at(v)}${v}`, { hcp: [8, MAX], length: { [v]: [5, 13] } }, `5枚以上の${NAME[v]}`, {
        when: (h) => handHcp(h) > (at(v) > 1 ? 10 : 8) && at(v) < 3,
      }),
    ),
    inferred(`${at("NT")}NT`, { hcp: [8, at("NT") === 1 ? 12 : 15] }, "ストッパーのある手", {
      when: (h) =>
        (theirs === null || stopped(h, theirs)) &&
        handHcp(h) > (at("NT") === 1 ? 8 : 11) &&
        at("NT") < 3,
    }),
    inferred("Pass", { hcp: [0, 11] }, "進む手なし"),
  ];
}

/** Partner opened one of a suit and the opponent came in with a bid. */
function answersOverBid(open: string, inWith: string, sayc: boolean): Array<Option> | null {
  const x = suitOf(open);
  const theirs = suitOf(inWith);
  const top = parseContract(inWith);
  if (!x || levelOf(open) !== 1 || !top || top.level > 3) {
    return null;
  }
  const at = (s: Strain) =>
    top.level + (bidRank({ level: top.level, strain: s, doubled: "" }) > bidRank(top) ? 0 : 1);
  if (!theirs) {
    return [
      agreed("X", { hcp: [9, MAX] }, "強い手のペナルティ・ダブル"),
      inferred(`2${x}`, { hcp: [4, 10], length: { [x]: [3, 13] } }, "レイズ"),
      ...but(UP, x).map((u) =>
        inferred(`2${u}`, { hcp: [4, 10], length: { [u]: [5, 13] } }, "長いスート", {
          when: (h) => h[u].length > 5,
        }),
      ),
      inferred("Pass", { hcp: [0, 9] }, "弱い手"),
    ];
  }
  const major = MAJORS.includes(x);
  const need = major ? 3 : x === "D" ? 4 : 5;
  const unbid = MAJORS.filter((u) => u !== x && u !== theirs);
  const news = SUITS.filter((u) => u !== x && u !== theirs);
  const up = at(x);
  const support: Range = [need, 13];
  return [
    agreed(
      `${at(theirs)}${theirs}`,
      { hcp: [10, MAX], length: { [x]: [need, 13] } },
      "ゲームの強さのキュービッド",
      { rule: "S13-3", forcing: true, when: (h) => handHcp(h) > 11 && at(theirs) < 4 },
    ),
    ...(major && up < 4
      ? [
          inferred(`4${x}`, { hcp: [3, 13], length: { [x]: [4, 13] } }, "ゲームへのレイズ", {
            when: (h) => h[x].length > 4 && short(h),
          }),
        ]
      : []),
    ...(up === 2
      ? [
          agreed(`3${x}`, { hcp: [sayc ? 9 : 5, 12], length: { [x]: support } }, "リミットレイズ", {
            rule: "S13-1",
            when: (h) => handHcp(h) > 9 && h[x].length > (major ? 2 : 4),
          }),
        ]
      : []),
    ...(up < 4 && major
      ? [
          agreed(`${up}${x}`, { hcp: [5, 11], length: { [x]: support } }, "レイズ", {
            rule: "S13-1",
            when: (h) => handHcp(h) > (up > 2 ? 7 : 5),
          }),
        ]
      : []),
    ...news
      .filter((u) => at(u) === 1)
      .map((u) =>
        agreed(
          `1${u}`,
          { hcp: [6, MAX], length: { [u]: [unbid.length === 1 && theirs === "H" ? 5 : 4, 13] } },
          `長い${NAME[u]}`,
          { rule: "S13-1", forcing: true, when: (h) => h[u].length > 4 || theirs !== "H" },
        ),
      ),
    ...(unbid.length > 0 && top.level < 4
      ? [
          agreed(
            "X",
            {
              hcp: [6, MAX],
              either: unbid.map((u): Shows => ({ length: { [u]: [4, 13] } })),
            },
            "ネガティブ・ダブル、ビッドされていないメジャー4枚",
            { rule: "S13-2", forcing: true, when: (h) => handHcp(h) > 5 + 2 * (top.level - 1) },
          ),
        ]
      : []),
    ...news
      .filter((u) => at(u) > 1 && at(u) < 4)
      .map((u) =>
        agreed(`${at(u)}${u}`, { hcp: [9, MAX], length: { [u]: [5, 13] } }, "新しい5枚スート", {
          rule: "S13-1",
          forcing: true,
          when: (h) => handHcp(h) > 10,
        }),
      ),
    ...(up < 4 && !major
      ? [
          agreed(`${up}${x}`, { hcp: [5, 11], length: { [x]: [4, 13] } }, "レイズ", {
            rule: "S13-1",
            when: (h) => handHcp(h) > (up > 2 ? 7 : 5),
          }),
        ]
      : []),
    ...(at("NT") < 4
      ? [
          inferred("3NT", { hcp: [12, 17] }, "ストッパーのあるゲームの強さ", {
            when: (h) => stopped(h, theirs) && handHcp(h) > 12,
          }),
          inferred(
            `${at("NT")}NT`,
            { hcp: at("NT") === 1 ? [6, 11] : [10, 13] },
            "ストッパーのある手",
            {
              when: (h) =>
                stopped(h, theirs) && handHcp(h) > (at("NT") === 1 ? 6 : 10) && at("NT") < 3,
            },
          ),
        ]
      : []),
    inferred("Pass", { hcp: [0, 11] }, "進む手なし"),
  ];
}

/** Partner opened one of a suit and the opponent doubled. */
function answersOverDouble(open: string): Array<Option> | null {
  const x = suitOf(open);
  if (!x || levelOf(open) !== 1) {
    return null;
  }
  const major = MAJORS.includes(x);
  const need = major ? 3 : 4;
  return [
    agreed("2NT", { hcp: [10, MAX], length: { [x]: [major ? 3 : 4, 13] } }, "リミットレイズ以上", {
      rule: "S13-4",
      forcing: true,
    }),
    agreed("XX", { hcp: [10, MAX] }, "10点以上", { rule: "S13-4", forcing: true }),
    ...(major
      ? [
          agreed(`4${x}`, { hcp: [0, 10], length: { [x]: [5, 13] } }, "押し上げるレイズ", {
            rule: "S13-4",
            when: short,
          }),
        ]
      : []),
    agreed(`3${x}`, { hcp: [0, 10], length: { [x]: [4, 13] } }, "押し上げるレイズ", {
      rule: "S13-4",
      when: (h) => h[x].length > (major ? 3 : 4) && handHcp(h) < 8,
    }),
    agreed(`2${x}`, { hcp: [4, 10], length: { [x]: [need, 13] } }, "レイズ", {
      rule: "S13-4",
      when: (h) => handHcp(h) > 4,
    }),
    ...UP.slice(UP.indexOf(x) + 1).map((u) =>
      agreed(`1${u}`, { hcp: [5, MAX], length: { [u]: [4, 13] } }, "新しいスート", {
        rule: "S13-4",
        forcing: true,
      }),
    ),
    ...UP.slice(0, UP.indexOf(x)).map((u) =>
      agreed(
        `2${u}`,
        { hcp: [4, 10], length: { [u]: [5, 13] } },
        "ノンフォーシングの新しいスート",
        {
          rule: "S13-4",
        },
      ),
    ),
    agreed("1NT", { hcp: [6, 10] }, "バランスのある手"),
    inferred("Pass", { hcp: [0, 9] }, "弱い手"),
  ];
}

// --- Later rounds: natural, sized by what the two hands have shown -------------------------------

const middle = ([lo, hi]: Range) => (lo + Math.min(hi, lo + 4)) / 2;

interface Later {
  said: Array<Said>;
  seat: Seat;
  known: Record<Seat, Known>;
  forced: boolean;
}

function later({ said, seat, known, forced }: Later): Array<Option> {
  const pd = known[partner(seat)];
  const me = known[seat];
  const bids = said.filter((c) => parseContract(c.text));
  const last = bids.at(-1);
  const top = last ? parseContract(last.text) : null;
  if (!last || !top) {
    return [];
  }
  const ours = sameSide(last.seat, seat);
  const theirSuits = new Set(
    bids.filter((c) => !sameSide(c.seat, seat)).flatMap((c) => suitOf(c.text) ?? []),
  );
  // A transfer, Stayman or a cuebid names a suit without having it.
  const named = (c: Said): Suit | null => {
    const u = suitOf(c.text);
    return u && known[c.seat].length[u][0] > 2 ? u : null;
  };
  const ourSuits = new Set(
    bids.filter((c) => sameSide(c.seat, seat)).flatMap((c) => named(c) ?? []),
  );
  const at = (s: Strain) =>
    top.level + (bidRank({ level: top.level, strain: s, doubled: "" }) > bidRank(top) ? 0 : 1);
  // What the hand itself needs for the two together to reach a total.
  const need = (total: number) => Math.max(0, Math.ceil(total - middle(pd.hcp)));
  const span = (lo: number, hi = MAX): Range => [
    Math.min(Math.max(lo, 0), MAX),
    Math.max(Math.min(hi, MAX), Math.min(lo, MAX)),
  ];
  // Points go on being counted from what the hand has shown already.
  const options: Array<Option> = [];
  const add = (call: string, shows: Shows, note: string, more?: Parameters<typeof inferred>[3]) =>
    options.push(inferred(call, shows, note, more));

  const cards = (u: Suit): Range => [Math.max(8 - pd.length[u][0], 0), 13];
  // Suits the two hands can have eight cards in, the longest between them first.
  const fitting = SUITS.filter((u) => !theirSuits.has(u) && pd.length[u][0] + me.length[u][1] > 7)
    .filter((u) => pd.length[u][0] >= 3 || (pd.length[u][0] >= 2 && me.length[u][0] >= 6))
    .sort(
      (a, b) =>
        Number(MAJORS.includes(b)) - Number(MAJORS.includes(a)) ||
        pd.length[b][0] + me.length[b][0] - pd.length[a][0] - me.length[a][0],
    );
  const answer = said.at(-2)?.text ?? "";
  const asked = said.at(-4)?.text ?? "";

  // Aces.
  if (answer === "4NT" && sameSide(last.seat, seat) && asked !== "" && !/NT$/.test(asked)) {
    for (const [i, n] of [0, 1, 2, 3].entries()) {
      add(`5${UP[i]}`, {}, `エース${n === 0 ? "0か4" : n}枚`, {
        rule: "S11-1",
        forcing: true,
        when: (h) => aces(h) % 4 === n,
      });
    }
    return options;
  }

  const game = top.level >= 4 || (top.level === 3 && top.strain === "NT");
  const slam = need(33);
  if (ours && game && forced) {
    // The tries for slam and the aces are answered with the suit, at the least it takes.
    for (const u of [...fitting, ...SUITS.filter((v) => ourSuits.has(v) && !fitting.includes(v))]) {
      if (slam <= me.hcp[1]) {
        add(`6${u}`, { hcp: span(slam) }, "スラム", { when: (h) => handHcp(h) > slam });
      }
      if (at(u) < 6) {
        add(`${at(u)}${u}`, {}, "切り札に戻すビッド", {
          when: (h) => h[u].length + pd.length[u][0] > 6,
        });
      }
    }
    add(`${at("NT")}NT`, {}, "ほかに言うことのない手");
    return options;
  }
  if (ours && game) {
    const trump = top.strain;
    if (top.level < 6 && slam <= me.hcp[1]) {
      add(`6${trump}`, { hcp: span(slam) }, "スラム");
    }
    add("Pass", { hcp: [0, Math.max(slam, me.hcp[0])] }, "これ以上進まない手");
    return options;
  }

  for (const u of fitting) {
    const n = at(u);
    const major = MAJORS.includes(u);
    const goal = major ? 4 : 5;
    const total = major ? 25 : 28;
    const length = { [u]: cards(u) };
    if (slam <= me.hcp[1]) {
      add(`6${u}`, { hcp: span(slam), length }, "スラム", { when: (h) => handHcp(h) > slam });
    }
    if (n <= goal) {
      add(`${goal}${u}`, { hcp: span(need(total) - 3), length }, "ゲーム", {
        when: (h) => handHcp(h) >= need(total) - (short(h) ? 1 : 0) && (major || short(h)),
      });
    }
    if (n <= goal - 1) {
      const invite = need(total - 2);
      // The step below game, when it is above what merely agrees the suit.
      if (n < goal - 1 || ours) {
        add(`${goal - 1}${u}`, { hcp: span(invite, need(total)), length }, "インバイト", {
          when: (h) =>
            handHcp(h) >= invite &&
            (major || short(h)) &&
            !(top.strain === u && top.level >= goal - 1),
        });
      }
      const trumps = pd.length[u][0];
      add(
        `${n}${u}`,
        { hcp: span(need(n > 2 ? 21 : 17), need(total)), length },
        "競り合いのレイズ",
        {
          when: (h) =>
            (!ours || top.strain !== u) &&
            (ours ? n < 3 : h[u].length + trumps >= n + 6 || handHcp(h) >= need(23)) &&
            !(ours && top.strain === "NT"),
        },
      );
    }
  }

  const held = (h: Hand) => [...theirSuits].every((u) => stopped(h, u));
  if (at("NT") <= 3) {
    if (slam <= me.hcp[1]) {
      add("6NT", { hcp: span(slam) }, "スラム", { when: (h) => handHcp(h) > slam });
    }
    add("3NT", { hcp: span(need(25.5) - 1) }, "ゲーム", {
      when: (h) => handHcp(h) >= need(25.5) && held(h),
    });
    if (at("NT") <= 2) {
      add("2NT", { hcp: span(need(23.5), need(25.5)) }, "インバイト", {
        when: (h) => handHcp(h) >= need(23.5) && held(h) && shape(h)[3] > 0,
      });
    }
  }

  for (const u of MAJORS) {
    // A suit that needs no support.
    if (!theirSuits.has(u) && at(u) < 5 && me.length[u][1] > 5 && me.length[u][0] > 3) {
      add(
        `4${u}`,
        { hcp: span(need(25) - 5), length: { [u]: [6, 13] } },
        "長いメジャーでのゲーム",
        {
          when: (h) => handHcp(h) >= need(25) - (h[u].length > 6 ? 3 : 0),
        },
      );
    }
  }
  for (const u of SUITS) {
    if (theirSuits.has(u) || at(u) > 3) {
      continue;
    }
    const mine = bids.some((c) => c.seat === seat && named(c) === u);
    const jump = at(u) + 1;
    if (jump < 4) {
      if (mine) {
        add(`${jump}${u}`, { hcp: span(need(22)), length: { [u]: [6, 13] } }, "強い6枚スート", {
          when: (h) =>
            handHcp(h) >= need(23) && handHcp(h) < need(25) && !(ours && top.strain === u),
        });
      } else if (!ourSuits.has(u) && ours) {
        add(
          `${jump}${u}`,
          { hcp: span(need(24)), length: { [u]: [4, 13] } },
          "強い手の新しいスート",
          {
            forcing: true,
            when: () => false,
          },
        );
      }
    }
    if (mine) {
      add(
        `${at(u)}${u}`,
        { length: { [u]: [Math.max(5, me.length[u][0] + 1), 13] } },
        "長いスートのリビッド",
        {
          when: (h) =>
            h[u].length > 5 && (at(u) < 3 || handHcp(h) >= need(21)) && !(ours && top.strain === u),
        },
      );
    } else if (!ourSuits.has(u)) {
      add(`${at(u)}${u}`, { length: { [u]: [4, 13] } }, "新しいスート", {
        forcing: pd.hcp[1] > 16 || me.hcp[1] > 16,
        when: (h) =>
          h[u].length > (at(u) > 2 || !ours ? 4 : 3) &&
          handHcp(h) >= need(at(u) > 2 ? 24 : at(u) > 1 ? 21 : 17) &&
          shape(h)[3] < 3,
      });
    }
  }
  if (at("NT") === 1) {
    add("1NT", { hcp: span(need(18), need(24)) }, "バランスのある手", {
      when: (h) => held(h),
    });
  }
  // Back to partner's first suit rather than the second.
  const first = bids.find((c) => c.seat === partner(seat) && named(c) !== null);
  const home = first ? named(first) : null;
  if (home && ours && top.strain !== home && last.seat === partner(seat) && at(home) < 4) {
    add(
      `${at(home)}${home}`,
      { length: { [home]: [2, 13] } },
      "パートナーの最初のスートに戻すビッド",
      {
        when: (h) =>
          top.strain === "NT" ? false : h[home].length >= h[suitOf(last.text) ?? home].length,
      },
    );
  }
  if (!ours && top.doubled === "" && (top.level > 3 || last.text === "3NT")) {
    add("X", { hcp: span(Math.min(need(23) - 6, 10)) }, "ペナルティ・ダブル", {
      when: (h) => handHcp(h) >= need(25),
    });
  } else if (!ours) {
    add("X", { hcp: span(need(20) - 3) }, "力のあるダブル", { forcing: true, when: () => false });
  }
  if (forced) {
    // Something has to be said: the least of it.
    if (home && at(home) < 5) {
      add(`${at(home)}${home}`, { length: { [home]: [2, 13] } }, "パートナーのスートに戻すビッド");
    }
    for (const u of UP) {
      if (bids.some((c) => c.seat === seat && suitOf(c.text) === u) && at(u) < 4) {
        add(`${at(u)}${u}`, { length: { [u]: [5, 13] } }, "スートのリビッド");
      }
    }
    if (at("NT") < 4) {
      add(`${at("NT")}NT`, {}, "ほかに言うことのない手");
    }
  }
  const most = ours ? need(top.level >= 3 ? 26 : 24) : need(25);
  add(
    "Pass",
    { hcp: [0, Math.min(MAX, Math.max(most, me.hcp[0]))] },
    ours ? "これ以上進まない手" : "競らない手",
  );
  return options;
}

// --- The auction ---------------------------------------------------------------------------------

function menuFor(
  said: Array<Said>,
  seat: Seat,
  hero: Seat,
  known: Record<Seat, Known>,
  forced: boolean,
): Array<Option> {
  const sayc = sameSide(seat, hero);
  const bids = said.filter((c) => c.text !== "Pass");
  const opening = bids.at(0);
  if (!opening) {
    return openings(sayc);
  }
  const p = partner(seat);
  const ourBids = bids.filter((c) => sameSide(c.seat, seat));
  const theirBids = bids.filter((c) => !sameSide(c.seat, seat));
  const last = bids.filter((c) => parseContract(c.text)).at(-1) ?? opening;
  const mine = ourBids.filter((c) => c.seat === seat);
  const passed = said.slice(0, said.indexOf(opening)).some((c) => c.seat === seat);
  const contested = theirBids.length > 0;
  const found = ((): Array<Option> | null => {
    if (opening.seat === p && mine.length === 0 && ourBids.length === 1) {
      const u = suitOf(opening.text);
      if (contested) {
        const [first] = theirBids;
        return theirBids.length > 1
          ? null
          : first.text === "X"
            ? answersOverDouble(opening.text)
            : answersOverBid(opening.text, first.text, sayc);
      }
      switch (opening.text) {
        case "1H":
        case "1S": {
          return u && answersToMajor(u, sayc, passed);
        }
        case "1D":
        case "1C": {
          return u && answersToMinor(u, sayc, passed);
        }
        case "1NT": {
          return answersToNT(1, sayc);
        }
        case "2NT": {
          return answersToNT(2, sayc);
        }
        default: {
          return opening.text === "2C" || (opening.text === "2D" && !sayc)
            ? answersToStrong(sayc && opening.text === "2C")
            : u && answersToWeak(u, levelOf(opening.text), sayc);
        }
      }
    }
    if (
      sayc &&
      opening.seat === p &&
      !contested &&
      ourBids.map((c) => c.text).join(" ") === "1NT 2S 3C"
    ) {
      return [
        agreed("3D", { hcp: [0, 8], length: { D: [6, 13] } }, "♦でのサインオフ", {
          rule: "S4-3",
          when: (h) => h.D.length >= h.C.length,
        }),
        agreed("Pass", { hcp: [0, 8], length: { C: [6, 13] } }, "♣でのサインオフ", {
          rule: "S4-3",
        }),
      ];
    }
    const strong = !contested && opening.text === "2C" && ourBids[1]?.text === "2D";
    if (opening.seat === seat && !contested && ourBids.length === 2) {
      return strong ? strongRebids() : rebids(opening.text, ourBids[1].text, sayc);
    }
    // 2NT is two points more than as an opening, and is answered in the same way.
    if (strong && ourBids[2]?.text === "2NT") {
      if (ourBids.length === 3 && opening.seat === p) {
        return answersToNT(2, sayc, 2);
      }
      if (ourBids.length === 4 && opening.seat === seat) {
        return rebidsOfNT("2NT", ourBids[3].text, 24);
      }
    }
    if (!sameSide(opening.seat, seat) && ourBids.length === 0) {
      return theirBids.length < 3 && levelOf(last.text) < 4
        ? overcalls(
            opening.text,
            last.text,
            sayc,
            said.slice(-2).every((c) => c.text === "Pass"),
            said.some((c) => c.seat === seat && c.text === "Pass"),
          )
        : null;
    }
    if (
      !sameSide(opening.seat, seat) &&
      mine.length === 0 &&
      ourBids.length === 1 &&
      levelOf(last.text) < 4
    ) {
      const [came] = ourBids;
      const free = said.at(-1)?.text !== "Pass";
      if (came.text === "X" && bids.at(-1) !== came && !free) {
        return null;
      }
      if (came.text === "X") {
        return suitOf(opening.text) ? answersToDouble(opening.text, last.text, free) : null;
      }
      if (came.text === "1NT") {
        return contested && !free ? answersToNT(1, sayc) : null;
      }
      return suitOf(came.text) === suitOf(opening.text)
        ? null
        : answersToOvercall(suitOf(opening.text), came.text, last.text);
    }
    return null;
  })();
  return found ?? later({ said, seat, known, forced });
}

function strongRebids(): Array<Option> {
  return [
    agreed("2NT", { hcp: [22, 24], balanced: true }, "22〜24点のバランス型", { rule: "S9-2" }),
    agreed("3NT", { hcp: [25, 27], balanced: true }, "25〜27点のバランス型"),
    ...SUITS.map((u) =>
      agreed(
        `${MAJORS.includes(u) ? 2 : 3}${u}`,
        { hcp: [19, MAX], length: { [u]: [5, 13] } },
        "強い手の長いスート",
        { rule: "S9-3", forcing: true, when: (h) => firstOf(h, SUITS) === u },
      ),
    ),
    // Stronger still, or without a suit of five.
    inferred("3NT", { hcp: [22, MAX] }, "強い手"),
  ];
}

const nothing = (): Known => ({
  hcp: [0, MAX],
  length: { S: [0, 13], H: [0, 13], D: [0, 13], C: [0, 13] },
});

const meet = (a: Range, b: Range): Range => {
  const both: Range = [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
  // What the later call says goes, when the two cannot both be.
  return both[0] <= both[1] ? both : b;
};

/** The least and the most a hand can have in a suit, or in points, under what it shows. */
function bounds(s: Shows): Known {
  const inner = (s.either ?? []).map(bounds);
  const join = (rs: Array<Range>): Range =>
    rs.length > 0 ? [Math.min(...rs.map((r) => r[0])), Math.max(...rs.map((r) => r[1]))] : [0, MAX];
  const flat: Range = s.balanced ? [2, 5] : [0, 13];
  const length = (u: Suit) =>
    [
      s.length?.[u] ?? flat,
      ...(inner.length > 0 ? [join(inner.map((x) => x.length[u]))] : []),
    ].reduce(meet);
  return {
    hcp: s.hcp ?? [0, MAX],
    length: { S: length("S"), H: length("H"), D: length("D"), C: length("C") },
  };
}

const add = (k: Known, s: Shows): Known => {
  const b = bounds(s);
  return {
    hcp: meet(k.hcp, b.hcp),
    length: {
      S: meet(k.length.S, b.length.S),
      H: meet(k.length.H, b.length.H),
      D: meet(k.length.D, b.length.D),
      C: meet(k.length.C, b.length.C),
    },
  };
};

/**
 * What a call no rule foresees is taken to show: its suit, support for a suit of partner's, and
 * nothing about a suit of the opponents'.
 */
function unforeseen(text: string, seat: Seat, known: State["known"]): Option {
  const u = suitOf(text);
  if (!u) {
    return inferred(text, {}, "ナチュラル");
  }
  const shown = (s: Seat) => known[s].length[u][0];
  if (SEATS.some((s) => !sameSide(s, seat) && shown(s) > 2)) {
    return inferred(text, {}, "相手のスートのキュービッド", { forcing: true });
  }
  if (levelOf(text) > 3 && shown(partner(seat)) < 4 && shown(seat) < 4) {
    return inferred(text, {}, "スラムを探るビッド", { forcing: true });
  }
  return shown(partner(seat)) > 3
    ? inferred(text, { length: { [u]: [2, 13] } }, "パートナーのスートのサポート")
    : inferred(text, { length: { [u]: [4, 13] } }, "ナチュラル");
}

const cache = new Map<string, State>();

/** The state of an auction. The dealer and the hero's side are part of the calls' seats. */
function stateOf(said: Array<Said>, seat: Seat, hero: Seat): State {
  const key = `${sameSide(hero, "N") ? "NS" : "EW"} ${seat} ${said.map((c) => c.text).join(" ")}`;
  const kept = cache.get(key);
  if (kept) {
    return kept;
  }
  const last = said.at(-1);
  let known: State["known"] = { N: nothing(), E: nothing(), S: nothing(), W: nothing() };
  if (last) {
    const before = stateOf(said.slice(0, -1), last.seat, hero);
    const meant = meaningsOf(before, last.seat, last.text);
    const shows = meant.length > 1 ? { either: meant.map((o) => o.shows) } : meant[0].shows;
    const hcp = meant.map((o) => o.shows.hcp ?? ([0, MAX] satisfies Range));
    known = {
      ...before.known,
      [last.seat]: add(before.known[last.seat], {
        ...shows,
        hcp: [Math.min(...hcp.map((r) => r[0])), Math.max(...hcp.map((r) => r[1]))],
      }),
    };
  }
  const asker = said.at(-2);
  const forced =
    asker !== undefined &&
    last?.text === "Pass" &&
    meaningsOf(stateOf(said.slice(0, -2), asker.seat, hero), asker.seat, asker.text).some(
      (o) => o.forcing,
    );
  const menu = menuFor(said, seat, hero, known, forced).filter((o) =>
    isLegalCall(said, seat, o.call),
  );
  const state = { known, menu, forced };
  if (cache.size > 20_000) {
    cache.clear();
  }
  cache.set(key, state);
  return state;
}

/** What a call means where it was made. */
function meaningsOf(state: State, seat: Seat, text: string): Array<Option> {
  const found = state.menu.filter((o) => o.call === text);
  return found.length > 0 ? found : [unforeseen(text, seat, state.known)];
}

/** The calls the system foresees for `seat` after `said`, in the order a player considers them. */
export const menuAt = (said: Array<Said>, seat: Seat, hero: Seat): Array<Option> =>
  stateOf(said, seat, hero).menu;

/** The call the system has a hand make. */
export function chooseCall(menu: Array<Option>, hand: Hand): Option | null {
  return menu.find((o) => fits(hand, o.shows) && (o.when?.(hand) ?? true)) ?? null;
}

const empty = (s: Shows) => Object.keys(s).length === 0;

/** What each call of an auction shows. A call that shows nothing checkable has no card. */
export function readCalls(said: Array<Said>, hero: Seat): Array<ReadCard> {
  return said.flatMap((c, i): Array<ReadCard> => {
    const meant = meaningsOf(stateOf(said.slice(0, i), c.seat, hero), c.seat, c.text);
    const shows: Shows = meant.length > 1 ? { either: meant.map((o) => o.shows) } : meant[0].shows;
    if (empty(shows) || shows.either?.some(empty)) {
      return [];
    }
    return [
      {
        call: i + 1,
        shows,
        certainty: meant.every((o) => o.certainty === "agreed") ? "agreed" : "inferred",
        note: [...new Set(meant.map((o) => o.note))].join("、または"),
      },
    ];
  });
}

/** What the calls of `seat` add up to. */
export function shownBy(said: Array<Said>, seat: Seat, hero: Seat): Known {
  const last = said.at(-1);
  return last ? stateOf(said, nextSeat(last.seat), hero).known[seat] : nothing();
}
