import { describe, expect, it } from "vite-plus/test";
import type { Seat } from "../src/lib/bridge";
import type { Moment } from "../src/lib/replay";
import {
  boundsAt,
  buildReplay,
  goneAt,
  knownAt,
  placesFrom,
  seen,
  unseenAt,
} from "../src/lib/replay";
import type { Claim } from "../src/lib/review/info";

// South plays 1NT; the play is claimed after five cards.
const BOARD = {
  deal: "N:AK2.543.A432.432 QJT9.AK2.K65.765 543.QJT9.QJT.AKQ 876.876.987.JT98",
  contract: "1NT",
  declarer: "S",
  auction: "S\n1NT Pass Pass Pass",
  play: "W\nCJ C2 C5 CQ\nD9 D2 D5 DQ",
};
const replayFor = (hero: Seat, board = BOARD) => {
  const r = buildReplay(board, hero);
  if (!r) {
    throw new Error("no replay");
  }
  return r;
};
const at = (moments: Array<Moment>, key: string) => {
  const m = moments.find((x) => x.key === key);
  if (!m) {
    throw new Error(`no ${key}`);
  }
  return m;
};
const claim = (id: string, seat: Seat, phase: Claim["phase"], n: number): Claim => ({
  id,
  seat,
  phase,
  n,
  shows: { hcp: [0, 5] },
  certainty: "agreed",
  note: "",
});

describe("buildReplay", () => {
  it("コールとカードを順に並べ、自分側がディクレアラーなら両手の選択を自分の判断にする", () => {
    const { moments } = replayFor("S");
    expect(moments.map((m) => m.key)).toEqual([
      "call:1",
      "call:2",
      "call:3",
      "call:4",
      "card:1",
      "card:2",
      "card:3",
      "card:4",
      "card:5",
      "card:6",
      "card:7",
      "card:8",
    ]);
    expect(moments.flatMap((m) => (m.kind === "card" && m.own ? [m.card] : []))).toEqual([
      "C2",
      "CQ",
      "DQ",
      "D2",
    ]);
    expect(at(moments, "call:1").own).toBe(true);
    expect(at(moments, "call:3").own).toBe(false);
  });

  it("カードの直前の卓を、残りの手札・場のカード・取ったトリック数で示す", () => {
    const { moments } = replayFor("S");
    const m = at(moments, "card:5");
    if (m.kind !== "card") {
      throw new Error("not a card");
    }
    expect(m.trick).toBe(2);
    expect(m.before.won).toEqual({ declarer: 1, defence: 0 });
    expect(m.before.trick).toEqual([]);
    expect(m.before.hands.N.C).toBe("43");
    expect(m.before.played.W).toEqual(["CJ"]);
  });

  it("トリックは、4枚目が出たところで取った側に数える", () => {
    const { moments } = replayFor("S");
    const won = moments.flatMap((m) => (m.kind === "card" ? [m.won] : []));
    expect(won.slice(0, 5)).toEqual([
      { declarer: 0, defence: 0 },
      { declarer: 0, defence: 0 },
      { declarer: 0, defence: 0 },
      { declarer: 1, defence: 0 },
      { declarer: 1, defence: 0 },
    ]);
    // Also the last one, after which no card comes.
    expect(won.at(-1)).toEqual({ declarer: 2, defence: 0 });
  });

  it("出せるカードが1枚だけなら判断にしない", () => {
    const { moments } = replayFor("S", {
      ...BOARD,
      deal: "N:AK32.543.A5432.2 QJT9.AK2.K6.7643 54.QJT9.QJT.AKQ5 876.876.987.JT98",
      play: "W\nCJ C2 C3 CQ",
    });
    const dummy = at(moments, "card:2");
    expect(dummy.own).toBe(false);
  });

  it("読めない配り札なら null", () => {
    expect(buildReplay({ ...BOARD, deal: "" }, "S")).toBeNull();
  });
});

describe("その時点で見えていたもの", () => {
  it("ビッド中は自分の手だけ、ダミーはオープニングリードのあとに見える", () => {
    const r = replayFor("E");
    expect(seen(r, at(r.moments, "call:2"))).toEqual(["E"]);
    expect(seen(r, at(r.moments, "card:1"))).toEqual(["E"]);
    expect(seen(r, at(r.moments, "card:2"))).toEqual(["E", "N"]);
  });

  it("後のコールやカードから分かることと、見えている手についての情報は含めない", () => {
    const r = replayFor("S");
    const claims = [
      claim("I1", "W", "auction", 2),
      claim("I2", "E", "auction", 4),
      claim("I3", "N", "auction", 3),
      claim("I4", "W", "play", 1),
    ];
    const ids = (key: string) => knownAt(claims, r, at(r.moments, key)).map((c) => c.id);
    expect(ids("call:3")).toEqual(["I1"]);
    expect(ids("call:4")).toEqual(["I1", "I3"]);
    expect(ids("card:1")).toEqual(["I1", "I2"]);
    expect(ids("card:2")).toEqual(["I1", "I2", "I4"]);
  });

  it("見えない手が持てないカードは、見えている手と他の席が出したカード", () => {
    const r = replayFor("S");
    const gone = goneAt(r, at(r.moments, "card:5"), "E");
    expect(gone).toContain("CJ");
    expect(gone).toContain("SA");
    expect(gone).not.toContain("SQ");
  });
});

// What West's hand looks like to South before the opening lead.
const boundsOf = (...shows: Array<Claim["shows"]>) => {
  const r = replayFor("S");
  const claims = shows.map((s, i) => ({ ...claim(`I${i}`, "W", "auction", 2), shows: s }));
  return boundsAt(r, at(r.moments, "card:1"), claims).get("W");
};

describe("boundsAt", () => {
  it("点数と枚数は、どの情報にも合う範囲まで絞る", () => {
    expect(
      boundsOf(
        { hcp: [0, 11], length: { S: [0, 5], H: [2, 5] } },
        { hcp: [8, 18], length: { H: [5, 11] } },
      ),
    ).toMatchObject({ hcp: [8, 11], length: { S: [0, 5], H: [5, 5] } });
  });

  it("バランス型なら、どのスートも2〜5枚で、合わせて13枚になる", () => {
    expect(boundsOf({ balanced: true, length: { S: [5, 13], H: [0, 3] } })?.length).toEqual({
      S: [5, 5],
      H: [2, 3],
      D: [2, 4],
      C: [2, 4],
    });
  });

  it("いくつかの型のどれかなら、すべての型を含む範囲を採る", () => {
    expect(
      boundsOf({ either: [{ length: { S: [4, 5] } }, { length: { S: [6, 7] } }] })?.length.S,
    ).toEqual([4, 7]);
  });

  it("食い違うときは後の情報を採る", () => {
    expect(boundsOf({ hcp: [0, 3] }, { hcp: [6, 9] })?.hcp).toEqual([6, 9]);
  });

  it("見えていない点数より多くは持てない", () => {
    const r = replayFor("S");
    const all = boundsAt(r, at(r.moments, "card:2"), []);
    expect(all.get("W")?.hcp).toEqual([1, 14]);
    expect(all.get("E")?.hcp).toEqual([0, 13]);
  });

  it("フォローできなかったスートは出した枚数に決まり、残りは相手の手にある", () => {
    const r = replayFor("S", {
      ...BOARD,
      deal: "N:AK2.543.A432.432 QJT98.AK2.K765.7 543.QJT9.QJT.AKQ 76.876.98.JT9865",
      play: "W\nCJ C2 C7 CQ\nC5 C3 SQ CK\nD8 D2 DK DQ",
    });
    const all = boundsAt(r, at(r.moments, "card:9"), []);
    expect(all.get("E")?.length.C).toEqual([1, 1]);
    expect(all.get("W")?.length.C).toEqual([6, 6]);
  });
});

describe("unseenAt", () => {
  it("まだ見えていないカードを、出るたびに減らす", () => {
    const r = replayFor("S");
    expect(unseenAt(r, at(r.moments, "card:2"))).toEqual({
      S: "QJT9876",
      H: "AK8762",
      D: "K98765",
      C: "T98765",
    });
    expect(unseenAt(r, at(r.moments, "card:4")).C).toBe("T9876");
  });
});

it("自分の席を手前に置く", () => {
  expect(placesFrom("S")).toEqual({ bottom: "S", left: "W", top: "N", right: "E" });
});
