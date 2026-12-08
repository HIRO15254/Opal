// Example views shown to the model. Tests check they pass validation, so they track the catalog.
import type { DocSpec, JsonValue } from "./doc";

export interface GenuiExample {
  request: string;
  spec: DocSpec;
}

/** The first SegmentedControl option counts as selected while /ui/scoring is unset. */
const FIRST_SCORING: JsonValue = {
  $or: [
    { $state: "/ui/scoring", eq: "mp" },
    { $state: "/ui/scoring", not: true },
  ],
};

export const EXAMPLES: Array<GenuiExample> = [
  {
    request: "主要な数字と、月ごとの MP 平均の推移を見たい",
    spec: {
      root: "page",
      elements: {
        page: { type: "Stack", props: { gap: "lg" }, children: ["stats", "trend", "monthly"] },
        stats: {
          type: "SimpleGrid",
          props: { cols: { base: 2, sm: 4 } },
          children: ["stat-count", "stat-boards", "stat-mp", "stat-imp"],
        },
        "stat-count": {
          type: "Stat",
          props: { label: "大会数", value: { $state: "/summary/tournamentCount" } },
          children: [],
        },
        "stat-boards": {
          type: "Stat",
          props: { label: "ボード数", value: { $state: "/summary/boardCount" } },
          children: [],
        },
        "stat-mp": {
          type: "Stat",
          props: { label: "MP 平均 (%)", value: { $state: "/summary/mpAverage" } },
          children: [],
        },
        "stat-imp": {
          type: "Stat",
          props: { label: "IMP/ボード", value: { $state: "/summary/impPerBoard" } },
          children: [],
        },
        trend: { type: "Card", props: { title: "MP 平均の推移" }, children: ["trend-chart"] },
        "trend-chart": {
          type: "LineChart",
          props: {
            data: { $state: "/monthly" },
            dataKey: "month",
            series: [{ name: "mpAverage", label: "MP 平均", color: "blue" }],
            unit: "%",
            h: 240,
          },
          children: [],
        },
        monthly: { type: "Card", props: { title: "月別" }, children: ["monthly-table"] },
        "monthly-table": {
          type: "Table",
          props: {
            rows: { $state: "/monthly" },
            columns: [
              { key: "month", label: "月" },
              { key: "tournaments", label: "大会数", align: "right" },
              { key: "boards", label: "ボード数", align: "right", visibleFrom: "sm" },
              { key: "mpAverage", label: "MP 平均", align: "right" },
              { key: "impPerBoard", label: "IMP/ボード", align: "right" },
            ],
          },
          children: [],
        },
      },
    },
  },
  {
    request: "MP と IMP を切り替えて最近の大会を見たい",
    spec: {
      root: "page",
      elements: {
        page: {
          type: "Stack",
          props: { gap: "lg" },
          children: ["scoring", "list-mp", "list-imp", "note", "boards-link"],
        },
        scoring: {
          type: "SegmentedControl",
          props: {
            value: { $bindState: "/ui/scoring" },
            data: [
              { value: "mp", label: "MP" },
              { value: "imp", label: "IMP" },
            ],
            fullWidth: true,
          },
          children: [],
        },
        "list-mp": {
          type: "TournamentList",
          props: { scoring: "mp", limit: 10 },
          children: [],
          visible: FIRST_SCORING,
        },
        "list-imp": {
          type: "TournamentList",
          props: { scoring: "imp", limit: 10 },
          children: [],
          visible: { $state: "/ui/scoring", eq: "imp" },
        },
        note: {
          type: "Alert",
          props: {
            color: "gray",
            text: "最近の10大会を表示しています。すべては Boards で見られます。",
          },
          children: [],
        },
        "boards-link": {
          type: "Anchor",
          props: { text: "Boards を開く", href: "/tournaments" },
          children: [],
        },
      },
    },
  },
];
