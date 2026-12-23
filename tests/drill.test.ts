import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { parseDeal } from "../src/lib/bridge";
import { dealFor } from "../src/lib/drill/deal";
import { askCall, askLead, followCall, isOpen, isWorth, withCall } from "../src/lib/drill/make";
import { answerOf } from "../src/lib/drill/question";
import { SPEC } from "../src/lib/drill/schema";
import type { BidSpec, LeadSpec } from "../src/lib/drill/spec";
import { canonical, isWhole, nameOf, PRESETS } from "../src/lib/drill/spec";
import type { PlaySolver } from "../src/lib/review/dd";
import { DOUBTFUL_GRADES } from "../src/lib/review/grade";
import { handHcp } from "../src/lib/review/info";
import { mulberry } from "../src/lib/review/odds";
import { startSolver } from "../src/lib/review/solver";

let solver: PlaySolver;
beforeAll(() => {
  solver = startSolver(
    new WebAssembly.Module(readFileSync(new URL("../src/lib/review/dds.wasm", import.meta.url))),
  );
});

const bid = (more: Partial<BidSpec> = {}): BidSpec => ({
  kind: "bid",
  opener: "N",
  calls: [["1NT"], ["Pass"]],
  hand: {},
  unit: "imp",
  vulnerable: "any",
  ...more,
});
const lead = (more: Partial<LeadSpec> = {}): LeadSpec => ({
  kind: "lead",
  contracts: ["3nt"],
  partner: "any",
  hand: {},
  unit: "imp",
  vulnerable: "None",
  ...more,
});

const hands = (south: string, north: string, east: string, west: string) => {
  const found = parseDeal(`N:${north} ${east} ${south} ${west}`);
  if (!found) {
    throw new Error("No deal");
  }
  return found;
};

const opening = (south: string) => ({
  hands: hands(south, "AK5.KQ4.K96.J432", "QJ98.AJ.754.KT97", "76432.T5.A32.AQ5"),
  dealer: "S" as const,
  vulnerable: "None",
  calls: [],
});

describe("練習の条件", () => {
  it("オークションは、あなたの番で終わるものだけを受け付ける", () => {
    expect(isWhole(bid())).toBe(true);
    expect(isWhole(bid({ calls: [["1NT"]] }))).toBe(false);
    expect(isWhole(bid({ opener: null, calls: [] }))).toBe(true);
    expect(SPEC.safeParse(bid({ calls: [["Pass"], ["Pass"]] })).success).toBe(false);
    expect(SPEC.safeParse(bid({ hand: { hcp: [10, 8] } })).success).toBe(false);
    for (const p of PRESETS) {
      expect(SPEC.safeParse(p.spec).success, p.name).toBe(true);
    }
  });

  it("並べ方が違うだけの条件は、同じ練習になる", () => {
    const a = bid({ calls: [["1H", "1S"], ["Pass"]], hand: { length: { S: [4, 13] } } });
    const b = bid({ calls: [["1S", "1H"], ["Pass"]], hand: { length: { S: [4, 13] } } });
    expect(canonical(a)).toBe(canonical(b));
    expect(nameOf(a)).toMatch(/^メジャーのオープンへの応答・/);
  });
});

describe("配り方", () => {
  it("オークションと手が、条件に合う", () => {
    const spec = bid({ hand: { hcp: [8, 9], length: { S: [4, 4] } }, vulnerable: "NS" });
    const rand = mulberry(1);
    for (let i = 0; i < 10; i++) {
      const d = dealFor(spec, rand, 100_000);
      expect(d?.calls.slice(-2)).toEqual([
        { seat: "N", text: "1NT" },
        { seat: "E", text: "Pass" },
      ]);
      expect(d?.calls.slice(0, -2).every((c) => c.text === "Pass")).toBe(true);
      expect(d?.hands.S.S).toHaveLength(4);
      expect([8, 9]).toContain(d && handHcp(d.hands.S));
      expect(d?.vulnerable).toBe("NS");
    }
  });

  it("リードでは、右の相手が条件のコントラクトを打つ", () => {
    const d = dealFor(lead({ partner: "silent" }), mulberry(2), 100_000);
    const bids = d?.calls.filter((c) => c.text !== "Pass") ?? [];
    expect(bids.at(-1)?.text).toBe("3NT");
    expect(bids.some((c) => c.seat === "N")).toBe(false);
    expect(bids.find((c) => c.text.endsWith("NT"))?.seat).toBe("E");
  });

  it("弱すぎる手のように、答えが見えている問題は選ばない", () => {
    expect(isOpen(opening("T743.QT5.T7.8762"))).toBe(false);
    expect(isOpen(opening("KT743.QT5.A7.Q87"))).toBe(true);
  });

  it("ありえない条件では、手が見つからない", () => {
    expect(dealFor(bid({ hand: { hcp: [30, 37] } }), mulberry(3), 2000)).toBeNull();
  });
});

describe("ビッドの問題", () => {
  const d = {
    hands: hands("T.987632.QJT8.86", "AK5.KQ4.K96.J432", "QJ98.AJ.754.KT97", "76432.T5.A32.AQ5"),
    dealer: "N" as const,
    vulnerable: "None",
    calls: [
      { seat: "N" as const, text: "1NT" },
      { seat: "E" as const, text: "Pass" },
    ],
  };

  it("規則のコールを正解にし、手と合わないコールは疑問以上にする", async () => {
    const q = await askCall(solver, d, "imp");
    if (!q) {
      throw new Error("No question");
    }
    expect(q.want).toBe("2D");
    expect(answerOf(q, "2D")?.grade).toBe("best");
    expect(DOUBTFUL_GRADES).toContain(answerOf(q, "2H")?.grade);
    expect(DOUBTFUL_GRADES).toContain(answerOf(q, "Pass")?.grade);
    // What is said of a doubtful call ends with the call to make instead.
    expect(q.options.find((o) => o.call === "2H")?.follows).toMatch(/^2D/);
    expect(isWorth(q)).toBe(true);

    // A call that was not compared is, once somebody makes it.
    expect(answerOf(q, "5D")).toBeNull();
    const more = await withCall(solver, q, "5D");
    expect(DOUBTFUL_GRADES).toContain(more && answerOf(more, "5D")?.grade);
    expect(await withCall(solver, q, "1S")).toBeNull();
  }, 60_000);

  it("答えたコールのあとを、次の判断か終わりまで続ける", async () => {
    const q = await askCall(solver, d, "imp");
    if (!q) {
      throw new Error("No question");
    }
    const next = await followCall(solver, q, "2D");
    expect(next?.calls.slice(0, 6)).toEqual(["1NT", "Pass", "2D", "Pass", "2H", "Pass"]);
    expect(next && "kind" in next).toBe(true);
    const over = await followCall(solver, q, "Pass");
    expect(over).toMatchObject({ contract: "1NT", declarer: "N" });
  }, 60_000);
});

describe("リードの問題", () => {
  it("13枚すべてを比べ、約束と違うカードは正解にしない", async () => {
    const d = {
      hands: hands("943.874.87.AKJ85", "QT6.QJT2.J965.73", "AJ2.K953.AKQ.T64", "K875.A6.T432.Q92"),
      dealer: "E" as const,
      vulnerable: "None",
      calls: ["1NT", "Pass", "3NT", "Pass", "Pass", "Pass"].map((text, i) => ({
        seat: (["E", "S", "W", "N"] as const)[i % 4],
        text,
      })),
    };
    const q = await askLead(solver, d, "imp");
    expect(q?.options).toHaveLength(13);
    expect(q).toMatchObject({ contract: "3NT", declarer: "E" });
    expect(q && answerOf(q, "CA")?.grade).not.toBe("blunder");
    expect(q?.indicated.every((c) => q.options.find((o) => o.card === c)?.rule?.kept)).toBe(true);
  }, 60_000);
});
