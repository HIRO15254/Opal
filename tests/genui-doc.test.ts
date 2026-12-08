import { describe, expect, it } from "vite-plus/test";
import type { Viewer } from "../src/lib/genui/access";
import { canEdit, canManage, canRead } from "../src/lib/genui/access";
import type { DocSpec, PartDef } from "../src/lib/genui/doc";
import type { SpecStreamLine } from "@json-render/core";
import {
  applyPatches,
  checkDoc,
  checkStoredDoc,
  expandParts,
  previewSpec,
  SEED_VIEW,
  specToPatchLines,
} from "../src/lib/genui/doc";
import { EXAMPLES } from "../src/lib/genui/examples";
import { costUsd } from "../src/lib/genui/models";
import { buildGenuiState } from "../src/lib/genui/state";
import type { TournamentRow } from "../src/lib/tournament-list";

const line = (v: SpecStreamLine) => JSON.stringify(v);

const view = (elements: DocSpec["elements"]): DocSpec => ({ root: "page", elements });

const part = (name: string, spec: DocSpec, over: Partial<PartDef> = {}): PartDef => ({
  id: 1,
  name,
  description: "",
  ownerId: "a",
  visibility: "public",
  spec,
  ...over,
});

const scoreCard: DocSpec = {
  root: "root",
  elements: {
    root: { type: "Card", props: { title: { $prop: "title" } }, children: ["slot"] },
    slot: { type: "Slot", props: {}, children: [] },
  },
  params: { title: { type: "string", description: "heading", sample: "Sample" } },
};

describe("applyPatches", () => {
  it("adds an element and links it from its parent", () => {
    const text = [
      line({
        op: "add",
        path: "/elements/title",
        value: { type: "Title", props: { text: "Hi" }, children: [] },
      }),
      line({ op: "add", path: "/elements/page/children/-", value: "title" }),
    ].join("\n");
    const r = applyPatches(SEED_VIEW, text, "view");
    expect(r.issues).toEqual([]);
    expect(r.count).toBe(2);
    expect(r.doc.elements.page?.children).toEqual(["title"]);
    expect(r.doc.elements.title?.props).toEqual({ text: "Hi" });
    expect(SEED_VIEW.elements.page?.children).toEqual([]);
  });

  it("drops elements nothing refers to any more", () => {
    const doc = view({
      page: { type: "Stack", props: {}, children: ["a"] },
      a: { type: "Title", props: { text: "A" }, children: [] },
    });
    const r = applyPatches(
      doc,
      line({ op: "replace", path: "/elements/page/children", value: [] }),
      "view",
    );
    expect(Object.keys(r.doc.elements)).toEqual(["page"]);
  });

  it("rejects patches outside /root and /elements", () => {
    const r = applyPatches(SEED_VIEW, line({ op: "add", path: "/state/x", value: 1 }), "view");
    expect(r.count).toBe(0);
    expect(r.issues[0]).toContain('"/state/x" is not allowed');
  });

  it("ignores code fences, prose and broken lines", () => {
    const text = [
      "Here is the change:",
      "```jsonl",
      line({ op: "replace", path: "/elements/page/props/gap", value: "sm" }),
      '{"op":"add","path":',
      "```",
    ].join("\n");
    const r = applyPatches(SEED_VIEW, text, "view");
    expect(r.issues).toEqual([]);
    expect(r.count).toBe(1);
    expect(r.doc.elements.page?.props).toEqual({ gap: "sm" });
  });
});

const bad = (elements: DocSpec["elements"]) => checkDoc(view(elements), "view", new Map());
const page = (child: DocSpec["elements"][string]) =>
  bad({ page: { type: "Stack", props: {}, children: ["x"] }, x: child });

describe("checkDoc (view)", () => {
  it("reports unknown components, missing children and unknown props", () => {
    expect(page({ type: "Button", props: {}, children: [] }).join()).toContain("Button");
    expect(bad({ page: { type: "Stack", props: {}, children: ["nope"] } }).join()).toContain(
      "nope",
    );
    expect(
      page({ type: "Title", props: { text: "a", color: "red" }, children: [] }).join(),
    ).toContain('no prop "color"');
  });

  it("reports state paths outside the data and bindings outside /ui", () => {
    expect(
      page({ type: "Text", props: { text: { $state: "/foo" } }, children: [] }).join(),
    ).toContain('"/foo" does not exist');
    expect(
      page({
        type: "SegmentedControl",
        props: {
          value: { $bindState: "/summary" },
          data: [
            { value: "a", label: "A" },
            { value: "b", label: "B" },
          ],
        },
        children: [],
      }).join(),
    ).toContain("$bindState must point under /ui/");
  });

  it("reports event handlers and responsive values without base", () => {
    expect(
      page({
        type: "Title",
        props: { text: "a" },
        children: [],
        on: { press: { action: "setState" } },
      }).join(),
    ).toContain('"on" is not supported');
    expect(page({ type: "SimpleGrid", props: { cols: { sm: 3 } }, children: [] }).join()).toContain(
      'prop "cols"',
    );
  });

  it("accepts a valid responsive view", () => {
    const issues = bad({
      page: { type: "Stack", props: { gap: "lg" }, children: ["title", "grid", "table"] },
      title: { type: "Title", props: { text: "Stats" }, children: [] },
      grid: { type: "SimpleGrid", props: { cols: { base: 1, sm: 3 } }, children: ["stat"] },
      stat: {
        type: "Stat",
        props: { label: "Tournaments", value: { $state: "/summary/tournamentCount" } },
        children: [],
      },
      table: {
        type: "Table",
        props: {
          rows: { $state: "/monthly" },
          columns: [
            { key: "month", label: "Month" },
            { key: "boards", label: "Boards", align: "right", visibleFrom: "sm" },
          ],
        },
        children: [],
      },
    });
    expect(issues).toEqual([]);
  });
});

describe("expandParts", () => {
  const parts = new Map([["ScoreCard", part("ScoreCard", scoreCard)]]);

  it("inlines the part, fills inputs and puts children in the Slot", () => {
    const doc = view({
      page: { type: "Stack", props: {}, children: ["card"] },
      card: { type: "ScoreCard", props: { title: "MP" }, children: ["text"] },
      text: { type: "Text", props: { text: "body" }, children: [] },
    });
    const { spec, issues } = expandParts(doc, parts, { samples: false });
    expect(issues).toEqual([]);
    expect(spec.elements.card).toEqual({
      type: "Card",
      props: { title: "MP" },
      children: ["text"],
    });
    expect(spec.elements.text?.type).toBe("Text");
    expect(Object.keys(spec.elements).some((k) => k.startsWith("card__"))).toBe(false);
    expect(checkDoc(doc, "view", parts)).toEqual([]);
  });

  it("prefixes inner keys with the instance key", () => {
    const withInner: DocSpec = {
      root: "root",
      elements: {
        root: { type: "Stack", props: {}, children: ["label"] },
        label: { type: "Text", props: { text: { $prop: "title" } }, children: [] },
      },
      params: scoreCard.params,
    };
    const { spec } = expandParts(
      view({
        page: { type: "Stack", props: {}, children: ["x"] },
        x: { type: "Label", props: {}, children: [] },
      }),
      new Map([["Label", part("Label", withInner)]]),
      { samples: true },
    );
    expect(spec.elements.x?.children).toEqual(["x__label"]);
    expect(spec.elements.x__label?.props).toEqual({ text: "Sample" });
  });

  it("uses samples only when asked", () => {
    const preview = expandParts(previewSpec("ScoreCard"), parts, { samples: true }).spec;
    expect(preview.elements.preview?.props).toEqual({ title: "Sample" });
    const bare = expandParts(previewSpec("ScoreCard"), parts, { samples: false }).spec;
    expect(bare.elements.preview?.props).toEqual({});
  });

  it("reports cycles", () => {
    const a: DocSpec = { root: "r", elements: { r: { type: "B", props: {}, children: [] } } };
    const b: DocSpec = { root: "r", elements: { r: { type: "A", props: {}, children: [] } } };
    const cyc = new Map([
      ["A", part("A", a)],
      ["B", part("B", b)],
    ]);
    const { issues } = expandParts(previewSpec("A"), cyc, { samples: true });
    expect(issues[0]).toBe("Part cycle: A → B → A");
  });

  it("reports children passed to a part without a Slot", () => {
    const noSlot: DocSpec = {
      root: "r",
      elements: { r: { type: "Title", props: { text: "x" }, children: [] } },
    };
    const doc = view({
      page: { type: "NoSlot", props: {}, children: ["t"] },
      t: { type: "Text", props: { text: "x" }, children: [] },
    });
    const { issues } = expandParts(doc, new Map([["NoSlot", part("NoSlot", noSlot)]]), {
      samples: false,
    });
    expect(issues[0]).toContain("has no Slot");
  });
});

describe("checkStoredDoc", () => {
  const useCard = view({
    page: { type: "Stack", props: {}, children: ["c"] },
    c: { type: "ScoreCard", props: { title: "x" }, children: [] },
  });

  it("resolves parts as the doc's owner sees them", () => {
    const priv = new Map([["ScoreCard", part("ScoreCard", scoreCard, { visibility: "private" })]]);
    const doc = {
      kind: "view" as const,
      title: "B's view",
      ownerId: "b",
      visibility: "private" as const,
      spec: useCard,
    };
    expect(checkStoredDoc(doc, priv).join()).toContain("ScoreCard");
    const pub = new Map([["ScoreCard", part("ScoreCard", scoreCard)]]);
    expect(checkStoredDoc(doc, pub)).toEqual([]);
  });

  it("rejects public parts that use private parts", () => {
    const inner = part("Inner", scoreCard, { visibility: "private" });
    const outer: DocSpec = {
      root: "r",
      elements: { r: { type: "Inner", props: {}, children: [] } },
      params: {},
    };
    const issues = checkStoredDoc(
      { kind: "part", title: "Outer", ownerId: "a", visibility: "public", spec: outer },
      new Map([["Inner", inner]]),
    );
    expect(issues).toContain('Public part uses private part "Inner". Publish "Inner" first.');
  });
});

describe("EXAMPLES", () => {
  it.each(EXAMPLES.map((e) => [e.request, e.spec] as const))(
    "%s is valid and round-trips",
    (_r, spec) => {
      expect(checkDoc(spec, "view", new Map())).toEqual([]);
      expect(applyPatches(SEED_VIEW, specToPatchLines(spec), "view").doc).toEqual(spec);
    },
  );
});

describe("costUsd", () => {
  const u = {
    input: 1000,
    output: 500,
    cacheWrite: 3000,
    cacheRead: 0,
    webSearches: 0,
    webFetches: 0,
  };
  it("prices tokens and web searches", () => {
    expect(costUsd("claude-sonnet-5-5", u)).toBeCloseTo(0.0145, 10);
    expect(costUsd("claude-sonnet-5-5", { ...u, webSearches: 2 })).toBeCloseTo(0.0345, 10);
  });
});

const row = (over: Partial<TournamentRow>): TournamentRow => ({
  id: 1,
  name: "Daily",
  date: "2025-01-01",
  family: "OTHER",
  kind: null,
  scoring: "MP",
  boardCount: 10,
  allPlayed: true,
  participantCount: null,
  rank: null,
  score: 50,
  level: null,
  region: null,
  coefficient: null,
  lastMatch: null,
  ...over,
});
describe("buildGenuiState", () => {
  it("summarises by tournament and by month", () => {
    const s = buildGenuiState([
      row({ id: 3, date: "2025-02-10", scoring: "IMP", score: 12, boardCount: 8 }),
      row({ id: 2, date: "2025-01-20", score: 60 }),
      row({ id: 1, date: "2025-01-05", score: 45.5 }),
    ]);
    expect(s.summary).toEqual({
      tournamentCount: 3,
      boardCount: 28,
      mpCount: 2,
      mpAverage: 52.8,
      impCount: 1,
      impPerBoard: 1.5,
      firstDate: "2025-01-05",
      lastDate: "2025-02-10",
    });
    expect(s.monthly).toEqual([
      { month: "2025-01", tournaments: 2, boards: 20, mpAverage: 52.8, impPerBoard: null },
      { month: "2025-02", tournaments: 1, boards: 8, mpAverage: null, impPerBoard: 1.5 },
    ]);
    expect(s.tournaments[0]).toMatchObject({ month: "2025-02", scoreLabel: "+12 IMP" });
  });
});

describe("access", () => {
  const owner: Viewer = { id: "a", admin: false, generate: true, web: false };
  const other: Viewer = { id: "b", admin: false, generate: true, web: false };
  const priv = { ownerId: "a", visibility: "private" as const };
  const pub = { ownerId: "a", visibility: "public" as const };

  it("lets owners do everything and others only read public docs", () => {
    expect([canRead(priv, owner), canEdit(priv, owner), canManage(priv, owner)]).toEqual([
      true,
      true,
      true,
    ]);
    expect([canRead(priv, other), canEdit(priv, other), canManage(priv, other)]).toEqual([
      false,
      false,
      false,
    ]);
    expect([canRead(pub, other), canEdit(pub, other), canManage(pub, other)]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("needs generate to edit with chat, but not to manage", () => {
    const noGen = { ...owner, generate: false };
    expect([canEdit(pub, noGen), canManage(pub, noGen)]).toEqual([false, true]);
  });
});
