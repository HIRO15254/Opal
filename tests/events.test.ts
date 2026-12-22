import { describe, expect, it } from "vite-plus/test";
import { eventMatches, groupEvents, partNames } from "../src/lib/events";
import { LISTED } from "../src/lib/filters";

const row = (id: number, parentSourceId: string | null, stage: string | null = null) => ({
  id,
  parentSourceId,
  stage,
  // Older exports have the date alone.
  playedAt: id % 2 ? null : `2026-09-${String(id).padStart(2, "0")}T00:00:00.000Z`,
  date: `2026-09-${String(id).padStart(2, "0")}`,
});

describe("groupEvents", () => {
  it("同じ親を持つ部分を、最後に打ったものの位置に、打った順でまとめる", () => {
    // Newest first, as listTournaments returns them.
    const rows = [row(9, null), row(8, "cup"), row(7, null), row(6, "cup"), row(5, "other")];
    expect(groupEvents(rows).map((e) => e.map((r) => r.id))).toEqual([[9], [6, 8], [7], [5]]);
  });

  it("本戦は、届いた順や日付にかかわらず予選のあとに置く", () => {
    // The exporter sends an event's latest tournament first.
    const rows = [row(3, "cup", "QUALIFIER"), row(2, "cup", "FINAL"), row(1, "cup", "QUALIFIER")];
    expect(groupEvents(rows)[0].map((r) => r.id)).toEqual([1, 3, 2]);
  });

  it("親のないものどうしはまとめない", () => {
    expect(groupEvents([row(2, null), row(1, null)])).toHaveLength(2);
  });
});

const names = (...stages: Array<string | null>) => partNames(stages.map((stage) => ({ stage })));

describe("partNames", () => {
  it("同じステージが複数あるときだけ番号を付ける", () => {
    expect(names("QUALIFIER", "FINAL")).toEqual(["予選", "本戦"]);
    expect(names("QUALIFIER", "QUALIFIER", "FINAL")).toEqual(["予選 1", "予選 2", "本戦"]);
  });

  it("ステージが分からなければ何戦目かだけを示し、1つだけなら何も付けない", () => {
    expect(names(null, null)).toEqual(["第1戦", "第2戦"]);
    expect(names(null)).toEqual([""]);
  });
});

describe("eventMatches", () => {
  const part = { family: "BP_CIRCUIT", kind: "BIC", scoring: "MP", allPlayed: true };

  it("途中の部分があれば、大会全体を途中とみなす", () => {
    const parts = [part, { ...part, allPlayed: false }];
    expect(eventMatches(parts, LISTED)).toBe(false);
    expect(eventMatches(parts, { ...LISTED, boards: "partial" })).toBe(true);
    expect(eventMatches([part, part], LISTED)).toBe(true);
  });

  it("得点方式は、どれか1つの部分が合えば残す", () => {
    const parts = [part, { ...part, scoring: "IMP" }];
    expect(eventMatches(parts, { ...LISTED, scoring: "imp" })).toBe(true);
    expect(eventMatches([part], { ...LISTED, scoring: "imp" })).toBe(false);
  });
});
