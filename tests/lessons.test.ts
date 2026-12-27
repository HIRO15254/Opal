import { describe, expect, it } from "vite-plus/test";
import { endOf, isLegalCall, nextSeat, SUITS } from "../src/lib/bridge";
import { drillOf, LESSONS, lessonFor } from "../src/lib/lessons/lessons";
import type { Exercise, PlaySpot } from "../src/lib/lessons/lessons";
import { PRESETS } from "../src/lib/drill/spec";
import { buildReplay } from "../src/lib/replay";
import type { Hand } from "../src/lib/review/info";
import { ruleById, SAYC } from "../src/lib/review/knowledge";
import { leadFrom } from "../src/lib/review/leads";
import { analyseOdds, BANDS, levelOf } from "../src/lib/review/odds";
import { readBoard } from "../src/lib/review/solved";
import { COUNTED_IN } from "../src/lib/score";
import { localSolver } from "../scripts/solver";
import { chooseCall, menuAt } from "../src/lib/review/system";

const said = (e: Pick<Exercise, "first" | "calls">) =>
  e.calls.map((text, i) => ({ seat: nextSeat(e.first, i), text }));
const handOf = (text: string): Hand => {
  const [S = "", H = "", D = "", C = ""] = text.split(".");
  return { S, H, D, C };
};
/** Every rule a text cites. */
const cited = (text: string) => [...text.matchAll(/\[([A-Z]\d+(?:-\d+)?)\]/g)].map((m) => m[1]);

const exercises = LESSONS.flatMap((l) =>
  l.kind === "play" ? [] : l.exercises.map((e) => ({ name: `${l.title} ${e.hand}`, lesson: l, e })),
);
const plays = LESSONS.flatMap((l) => (l.kind === "play" ? [l] : []));

const solver = localSolver();
/**
 * What the user knew at a spot, and each card's level of loss (levelOf): on average, and the part
 * clear of the sampling error.
 */
async function judgeSpot({ board, hero, unit, card }: PlaySpot) {
  const read = readBoard(solver, { ...board, boardNo: 1 }, hero);
  const views = read?.info.views.filter((v) => v.n === card) ?? [];
  const bands = BANDS[COUNTED_IN[unit]];
  const [odds] = read
    ? (await analyseOdds(solver, { ...read.info, views }, unit, 200)).values()
    : [];
  return {
    view: views[0],
    levels: new Map(odds?.options.map((o) => [o.card, levelOf(o.loss, bands)])),
    sure: new Map(odds?.options.map((o) => [o.card, levelOf(o.sure, bands)])),
  };
}

describe("教材", () => {
  it("用意した練習のすべてに教材があり、互いに行き来できる", () => {
    for (const p of PRESETS) {
      expect(lessonFor(p.spec)?.title, p.name).toBe(p.name);
    }
    expect(LESSONS.every((l) => [undefined, l.kind].includes(drillOf(l)?.kind))).toBe(true);
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
  });

  it("早見表は、採点に使う規則と同じことを言う", () => {
    for (const l of LESSONS) {
      for (const row of l.table) {
        for (const id of cited(row.text)) {
          expect(ruleById(SAYC, id), id).not.toBeNull();
        }
      }
      if (l.kind === "bid") {
        const menus = l.after.flatMap((a) => menuAt(said(a), "S", "S"));
        for (const row of l.table) {
          for (const call of row.calls) {
            expect(
              menus.some((o) => o.call === call && o.rule === (row.rule ?? null)),
              `${l.title} ${call} ${row.rule}`,
            ).toBe(true);
          }
        }
      } else if (l.kind === "lead") {
        for (const row of l.table) {
          const against = row.against ? [row.against] : (["nt", "suit"] as const);
          for (const kind of against) {
            expect(leadFrom(row.held, kind === "suit"), `${l.title} ${row.held}`).toEqual({
              rank: row.lead,
              rule: row.rule,
            });
          }
        }
      }
    }
  });

  it.each(exercises)("例題の答えは、採点と同じ: $name", ({ lesson, e }) => {
    const hand = handOf(e.hand);
    expect(SUITS.reduce((n, u) => n + hand[u].length, 0)).toBe(13);
    expect(e.choices).toContain(e.answer);
    expect(new Set(e.choices).size).toBe(e.choices.length);
    const before = said(e);
    for (const id of cited(e.why)) {
      expect(ruleById(SAYC, id), id).not.toBeNull();
    }
    if (lesson.kind === "bid") {
      expect(nextSeat(e.first, e.calls.length)).toBe("S");
      expect(chooseCall(menuAt(before, "S", "S"), hand)?.call).toBe(e.answer);
      expect(e.choices.every((c) => isLegalCall(before, "S", c))).toBe(true);
      // The opening itself was the user's: the hand has to have made it.
      if (e.first === "S" && e.calls.length > 0) {
        expect(chooseCall(menuAt([], "S", "S"), hand)?.call).toBe(e.calls[0]);
      }
    } else {
      const end = endOf(before);
      expect(end?.declarer).toBe("E");
      const [suit, rank] = e.answer;
      const held = SUITS.flatMap((u) => (u === suit ? [hand[u]] : []))[0];
      expect(leadFrom(held, end?.contract.strain !== "NT").rank).toBe(rank);
      expect(e.choices.every((c) => SUITS.some((u) => u === c[0] && hand[u].includes(c[1])))).toBe(
        true,
      );
    }
  });

  it.each(plays.flatMap((l) => l.exercises.map((e, i) => ({ name: `${l.title} ${i + 1}`, e }))))(
    "カードの例題の答えは、計算でも損がなく、約束のとおり: $name",
    { timeout: 30_000 },
    async ({ e }) => {
      expect(e.choices).toContain(e.answer);
      expect(new Set(e.choices).size).toBe(e.choices.length);
      const { view, levels, sure } = await judgeSpot(e.spot);
      const sound = e.choices.filter((c) => (c === e.answer ? sure : levels).get(c) === 0);
      const [rule] = cited(e.why);
      if (!rule) {
        expect(sound).toEqual([e.answer]);
        return;
      }
      // An agreement decides between cards that take as many tricks.
      expect(sound).toContain(e.answer);
      expect(ruleById(SAYC, rule), rule).not.toBeNull();
      if (rule === "D4") {
        expect(view.attitude).toBe(true);
        return;
      }
      const agreed = view.agreements.find((a) => a.rule === rule);
      expect(sound.filter((c) => agreed?.allowed.includes(c))).toEqual([e.answer]);
    },
  );

  const rows = plays.flatMap((l) => l.table.flatMap((r) => ("spot" in r ? [r] : [])));
  it.each(rows.map((r) => ({ name: `${r.dummy} / ${r.hand}`, r })))(
    "カードの早見表は、計算でも損がない: $name",
    { timeout: 30_000 },
    async ({ r }) => {
      const at = buildReplay(r.spot.board, r.spot.hero)?.moments.at(-1);
      const suit = at?.kind === "card" ? at.before.trick[0].card[0] : "";
      expect((await judgeSpot(r.spot)).levels.get(`${suit}${r.play}`)).toBe(0);
    },
  );
});
