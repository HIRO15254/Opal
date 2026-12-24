import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import {
  mergeField,
  parseAuction,
  contractText,
  SEATS,
  endOf,
  parseContract,
  parseContractGroups,
  parseDeal,
  parsePlay,
  resultText,
} from "../src/lib/bridge";
import { declarerFromAuction, parseKnockoutRounds, parsePbn, writePbn } from "../src/lib/pbn";

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

describe("parsePbn", () => {
  it("reads a Daily tournament with its board results and field", () => {
    const [t] = parsePbn(fixture("daily.pbn"));
    expect(t).toMatchObject({
      sourceId: "7119",
      family: "DAILY",
      scoring: "IMP",
      region: "ASIA",
      date: "2025-09-04",
      participantCount: 283,
      rank: 99,
      score: -18,
      boardCount: 20,
    });
    const b = t.boards[0];
    expect(b).toMatchObject({
      boardNo: 1,
      status: "PLAYED",
      contract: "1NT",
      declarer: "E",
      tricks: 9,
      score: 2,
      rawScore: -150,
      lead: "D8",
    });
    expect(b.auction?.startsWith("E\n1C Pass 1H Pass")).toBe(true);
    expect(parseContractGroups(b.contractGroups)).toHaveLength(67);
  });

  it("reads whether Funbridge finished the tournament and the BIC event it belongs to", () => {
    // An export without the tag (older exporters) counts as not finished.
    const [old] = parsePbn(fixture("daily.pbn"));
    expect(old).toMatchObject({ completed: false, parentSourceId: null, stage: null });
    const [part] = parsePbn(
      fixture("daily.pbn").replaceAll(
        '[FunbridgeCompletion "COMPLETED"]',
        '[FunbridgeTournamentFinished "TRUE"]\n[FunbridgeParentEventId "9001"]\n[FunbridgeStage "FINAL"]',
      ),
    );
    expect(part).toMatchObject({ completed: true, parentSourceId: "9001", stage: "FINAL" });
    // Opal's own export keeps them.
    expect(parsePbn(writePbn(part))).toEqual([part]);
  });

  it("reads knockout rounds and treats a board with a contract as played", () => {
    const [t] = parsePbn(fixture("knockout.pbn"));
    expect(t.kind).toBe("KNOCKOUT");
    expect(t.coefficient).toBe("BP100");
    expect(t.matches).toEqual([
      {
        round: 1,
        sourceMatchId: "2000002",
        status: "FINISHED",
        boards: 5,
        opponentId: "2000002",
        ourScore: 0,
        theirScore: 21,
        winnerId: "2000002",
      },
    ]);
    const b = t.boards[0];
    // Exported as NO_CONTRACT_OR_PLAY with Declarer "?", but the contract and auction are there.
    expect(b).toMatchObject({
      status: "PLAYED",
      contract: "4H",
      declarer: "W",
      tricks: null,
      impDelta: -1,
      opponentContract: "4H",
      roundNumber: 1,
    });
  });
});

describe("bridge helpers", () => {
  it("parses deals, contracts and results", () => {
    const hands = parseDeal(
      "E:K86.A83.T3.AJT76 AT2.95.AJ87.KQ32 QJ9.KT72.K42.984 7543.QJ64.Q965.5",
    );
    expect(hands?.E.S).toBe("K86");
    expect(hands?.N.C).toBe("5");
    expect(parseContract("4HX")).toEqual({ level: 4, strain: "H", doubled: "X" });
    expect(parseContract("Pass")).toBeNull();
    expect(resultText(parseContract("3NT"), 8)).toBe("−1");
    expect(resultText(parseContract("2S"), 10)).toBe("+2");
  });

  it("finds the declarer from the auction", () => {
    expect(
      declarerFromAuction(
        "N\nPass Pass Pass 1H\nPass 2H 3D X =1=\nPass 3H Pass 4H\nPass Pass Pass",
      ),
    ).toBe("W");
    expect(declarerFromAuction("S\n1C Pass 1NT Pass\n3NT Pass Pass Pass")).toBe("N");
    expect(parseAuction("E\n1C Pass 1H Pass\n1NT Pass Pass Pass")?.calls).toHaveLength(8);
  });

  it("reads tricks in PBN column order and finds each winner", () => {
    const play = "S\nD8 D2 DQ DT\nDA D4 D5 D3\nCK C4 C5 CA";
    const tricks = parsePlay(play, "NT");
    expect(tricks[0].leader).toBe("S");
    expect(tricks[0].winner).toBe("N"); // DQ by N
    expect(tricks[1].leader).toBe("N");
    expect(tricks[1].cards.N).toEqual({ suit: "D", rank: "5" });
  });

  it("merges field rows that differ only by source row", () => {
    const rows = mergeField(
      parseContractGroups("1,1NT,E,6,100,7,2;1,1NT,E,6,100,7,1;2,2S,N,8,110,9,4"),
    );
    expect(rows).toEqual([
      { rank: 2, contract: "2S", declarer: "N", tricks: 8, score: 110, result: 9, count: 4 },
      { rank: 1, contract: "1NT", declarer: "E", tricks: 6, score: 100, result: 7, count: 3 },
    ]);
  });

  it("reads an empty knockout list", () => {
    expect(parseKnockoutRounds(undefined)).toEqual([]);
  });
});

const after = (...texts: Array<string>) => {
  const end = endOf(texts.map((text, i) => ({ seat: SEATS[i % 4], text })));
  return end && contractText(end.contract) + end.declarer;
};

describe("endOf", () => {
  it("tells the contract at any point of the auction, also right after a bid", () => {
    expect(after()).toBeNull();
    expect(after("Pass", "Pass")).toBeNull();
    expect(after("1S")).toBe("1SN");
    expect(after("1S", "Pass", "2H")).toBe("2HS");
    // Declarer is who named the strain first on the side.
    expect(after("1S", "2C", "2S")).toBe("2SN");
    expect(after("1S", "2C", "2S", "Pass")).toBe("2SN");
  });

  it("carries a double until the next bid", () => {
    expect(after("1NT", "X")).toBe("1NTXN");
    expect(after("1NT", "X", "XX", "Pass")).toBe("1NTXXN");
    expect(after("1NT", "X", "2C")).toBe("2CS");
  });
});
