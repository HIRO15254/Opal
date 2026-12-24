import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { figuresOf } from "../src/lib/review/figures";
import { startSolver } from "../src/lib/review/solver";

const wasm = readFileSync(new URL("../src/lib/review/dds.wasm", import.meta.url));
const solver = startSolver(new WebAssembly.Module(wasm));
const board = {
  boardNo: 1,
  dealer: "S",
  vulnerable: "None",
  deal: "N:AK2.543.A432.432 QJT98.AK2.K765.7 543.QJT9.QJT.AKQ 76.876.98.JT9865",
  contract: "1NT",
  declarer: "S",
  auction: "S\n1NT Pass Pass Pass",
  play: "W\nCJ C2 C7 CQ\nC5 C3 SQ CK",
};

describe("figuresOf", () => {
  it("全員のトリック数と、カードごとのトリック数の移り変わりを出す", () => {
    const double = figuresOf(solver, board, "S", [])?.double;
    expect(Object.keys(double?.table ?? {}).sort()).toEqual(["C", "D", "H", "NT", "S"]);
    // Before the lead the play stands where the table puts it; then one entry per card.
    expect(double?.playTricks?.[0]).toBe(double?.table.NT.S);
    expect(double?.playTricks).toHaveLength(9);
  });

  it("ビッドもプレイもないボードでも、ダブルダミーは出す", () => {
    const bare = { ...board, contract: null, declarer: null, auction: null, play: null };
    const figures = figuresOf(solver, bare, "S", []);
    expect(figures?.double.playTricks).toBeNull();
    expect(figures?.double.table).toEqual(figuresOf(solver, board, "S", [])?.double.table);
    expect(figures?.guesses).toEqual({});
  });

  it("読めない配り札なら null", () => {
    expect(figuresOf(solver, { ...board, deal: "" }, "S", [])).toBeNull();
  });
});
