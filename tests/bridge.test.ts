import { describe, expect, it } from "vite-plus/test";
import { isLegalCall, SEATS } from "../src/lib/bridge";

// The calls from North on; the next to call is the seat after them.
const may = (calls: string, text: string) => {
  const before = calls
    .split(" ")
    .filter(Boolean)
    .map((t, i) => ({ seat: SEATS[i % 4], text: t }));
  return isLegalCall(before, SEATS[before.length % 4], text);
};

describe("isLegalCall", () => {
  it("相手のビッドにだけダブルできる", () => {
    expect(may("1S", "X")).toBe(true);
    expect(may("1S Pass Pass", "X")).toBe(true);
    // パートナーのビッド、自分のビッド、ビッドのないとき、もうダブルされているとき
    expect(may("6NT Pass", "X")).toBe(false);
    expect(may("1S Pass Pass Pass", "X")).toBe(false);
    expect(may("Pass", "X")).toBe(false);
    expect(may("1S X", "X")).toBe(false);
    expect(may("1S X Pass", "X")).toBe(false);
  });

  it("相手のダブルにだけリダブルできる", () => {
    expect(may("1S X", "XX")).toBe(true);
    expect(may("1S X Pass Pass", "XX")).toBe(true);
    expect(may("1S X Pass", "XX")).toBe(false);
    expect(may("1S", "XX")).toBe(false);
    expect(may("1S X XX", "XX")).toBe(false);
  });

  it("ビッドは前のビッドより高くなければならない", () => {
    expect(may("1S", "1NT")).toBe(true);
    expect(may("1S X", "2C")).toBe(true);
    expect(may("1S", "1S")).toBe(false);
    expect(may("1NT Pass", "1S")).toBe(false);
    expect(may("7NT", "Pass")).toBe(true);
  });
});
