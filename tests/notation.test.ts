import { describe, expect, it } from "vite-plus/test";
import type { Piece } from "../src/lib/notation";
import { readNotation } from "../src/lib/notation";

const NONE: ReadonlySet<string> = new Set();
const write = (p: Piece) => {
  switch (p.kind) {
    case "text": {
      return p.text;
    }
    case "suit": {
      return `<${p.suit}${p.count}>`;
    }
    case "cards": {
      return `{${p.suit} ${p.ranks}}`;
    }
    case "contract": {
      return `[${p.contract}]`;
    }
    case "call": {
      return `[${p.call}]`;
    }
    case "ref": {
      return `@${p.id}`;
    }
    default: {
      return `(${p.from}>${p.to})`;
    }
  }
};
const show = (text: string, rules = NONE) => readNotation(text, rules).map(write).join("");

describe("readNotation", () => {
  it("数字が先ならコントラクト、スートが先ならカードとして読む", () => {
    expect(show("2Cに対してC2を出した。3NTX、HTとS10")).toBe(
      "[2C]に対して{C 2}を出した。[3NTX]、{H T}と{S T}",
    );
  });

  it("同じスートの並びと、つないだビッドを読む", () => {
    expect(show("SKJ8を持つ。1C-1H-1NT、S6/S5")).toBe(
      "{S KJ8}を持つ。[1C]-[1H]-[1NT]、{S 6}/{S 5}",
    );
  });

  it("記号で書いたビッドとカードも同じに読み、枚数はカードにしない", () => {
    expect(show("1♣のあと♥KT54の4枚。♠5枚以上、♦2〜4枚、H4枚")).toBe(
      "[1C]のあと{H KT54}の4枚。<S5枚>以上、<D2〜4枚>、<H4枚>",
    );
  });

  it("情報・規則・手番の参照を、括弧の有無にかかわらず読む", () => {
    expect(show("約束です[I3]。[S5-4]と[#14]、（I5）、S12-1、L6")).toBe(
      "約束です@I3。@S5-4と@#14、@I5、@S12-1、@L6",
    );
  });

  it("D2 は、角括弧か、その文が引く規則のときだけ規則になる", () => {
    expect(show("D2とD9を出した", new Set(["D2"]))).toBe("@D2と{D 9}を出した");
    expect(show("[D2]に反する(D4)")).toBe("@D2に反する({D 4})");
  });

  it("コールと、確率の変化を読む", () => {
    expect(show("Passが自然。メイク率 56% → 41%")).toBe("[Pass]が自然。メイク率 (56%>41%)");
  });

  it("スート名やオナー名で書かれたカードも、記号で書いたものと同じに読む", () => {
    expect(show("スペードのAとハートの10、ダイヤのキングを使う")).toBe("{S A}と{H T}、{D K}を使う");
    expect(show("5枚のクラブ、ハートの4枚、スペードの3-3、Cを切る")).toBe(
      "5枚の<C>、<H>の4枚、<S>の3-3、<C>を切る",
    );
  });

  it("カードを言い直すだけの括弧は消し、ほかの括弧は残す", () => {
    expect(show("ST（スペード）、♠A（スペードのA）、HJ（J）、♥（ハート）4枚")).toBe(
      "{S T}、{S A}、{H J}、<H4枚>",
    );
    expect(show("1S（スペード）、S5（スペード）", new Set(["S5"]))).toBe("[1S]、{S 5}");
    expect(show("SA（HK）、♠K（ダミー）、D4（S5-4）")).toBe(
      "{S A}（{H K}）、{S K}（ダミー）、{D 4}@S5-4",
    );
  });

  it("10はどこでもTになり、点数や枚数の10はそのまま", () => {
    expect(show("KJ10からはJ、♠K109、HCP 10以上、10枚")).toBe(
      "KJTからはJ、{S KT9}、HCP 10以上、10枚",
    );
  });

  it("注記の頭で同じコールを繰り返さない", () => {
    expect(show("コール5 2H: 2♥: 3枚以上")).toBe("コール5 [2H]: 3枚以上");
    expect(show("コール8 Pass: Pass: 弱い手")).toBe("コール8 [Pass]: 弱い手");
  });

  it("点数や、ほかの語の一部は読まない", () => {
    const text = "12HCP、SAYC、16-18、4th best、2SA、Ax、3-4-1-5";
    expect(show(text)).toBe(text);
  });
});
