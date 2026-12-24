import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Dds, loadDds } from "bridge-dds";
import { describe, expect, it } from "vite-plus/test";
import { startSolver } from "../src/lib/review/solver";

const file = new URL("../src/lib/review/dds.wasm", import.meta.url);
const wasm = readFileSync(file);
const ours = startSolver(new WebAssembly.Module(wasm));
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

  it("どの切り札でも、bridge-dds と同じ答えを出す", () => {
    for (const trump of [0, 1, 2, 3, 4]) {
      const d = { ...deal, trump };
      expect(ours.SolveBoardPBN(d, -1, 3, 0)).toEqual(theirs.SolveBoardPBN(d, -1, 3, 0));
    }
    const cards = "S2ST";
    expect(ours.AnalysePlayPBN(deal, { cards }).tricks).toEqual(
      theirs.AnalysePlayPBN(deal, { cards }).tricks,
    );
  });

  it("トリックの途中からも解く", () => {
    const d = {
      ...deal,
      currentTrickSuit: [0, 0, 0],
      currentTrickRank: [2, 0, 0],
      remainCards: deal.remainCards.replace("J852", "J85"),
    };
    expect(ours.SolveBoardPBN(d, -1, 3, 0)).toEqual(theirs.SolveBoardPBN(d, -1, 3, 0));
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
