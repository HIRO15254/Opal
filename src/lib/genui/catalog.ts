// json-render catalog of the Mantine components a generated view may use.
// Component and prop names follow Mantine so the model's Mantine knowledge carries over.
// No DB imports: the renderer (pages) and the validator (server) both read this.
import { defineCatalog, defineSchema } from "@json-render/core";
import { z } from "zod";

const SIZE = z.enum(["xs", "sm", "md", "lg", "xl"]);
const COLOR = z.enum([
  "dark",
  "gray",
  "red",
  "pink",
  "grape",
  "violet",
  "indigo",
  "blue",
  "cyan",
  "teal",
  "green",
  "lime",
  "yellow",
  "orange",
]);
/** A value, or Mantine's responsive object ({ base, sm, ... }; base required). */
const resp = <T extends z.ZodType>(t: T) =>
  z.union([
    t,
    z
      .object({
        base: t,
        xs: t.optional(),
        sm: t.optional(),
        md: t.optional(),
        lg: t.optional(),
        xl: t.optional(),
      })
      .strict(),
  ]);
const vis = { hiddenFrom: SIZE.optional(), visibleFrom: SIZE.optional() };
/** Data rows (state arrays such as /monthly). */
export const DATA_ROWS = z.array(z.record(z.string(), z.json()));
export type DataRow = z.infer<typeof DATA_ROWS>[number];
const SERIES = z
  .array(
    z.object({ name: z.string(), label: z.string().optional(), color: COLOR.optional() }).strict(),
  )
  .min(1)
  .max(6);
const CHART = {
  ...vis,
  data: DATA_ROWS,
  dataKey: z.string(),
  series: SERIES,
  h: z.number().int().min(120).max(600).optional(),
  withLegend: z.boolean().optional(),
  unit: z.string().max(8).optional(),
};
const CURVE = z.enum(["linear", "monotone", "step"]).optional();
const CHART_TYPE = z.enum(["default", "stacked", "percent"]).optional();

const VIS_NOTE =
  " Every component accepts hiddenFrom/visibleFrom (hide at or above / show only at or above a breakpoint).";

const COMPONENTS = {
  Stack: {
    props: z
      .object({
        ...vis,
        gap: SIZE.optional(),
        align: z.enum(["stretch", "flex-start", "center", "flex-end"]).optional(),
      })
      .strict(),
    slots: ["default"],
    description: "Vertical stack. Use as the page root." + VIS_NOTE,
  },
  Group: {
    props: z
      .object({
        ...vis,
        gap: SIZE.optional(),
        justify: z.enum(["flex-start", "center", "space-between", "flex-end"]).optional(),
        wrap: z.enum(["wrap", "nowrap"]).optional(),
        grow: z.boolean().optional(),
      })
      .strict(),
    slots: ["default"],
    description: "Horizontal row; wraps by default. Do not put more items than fit in 360px.",
  },
  SimpleGrid: {
    props: z
      .object({
        ...vis,
        cols: resp(z.number().int().min(1).max(6)).optional(),
        spacing: resp(SIZE).optional(),
      })
      .strict(),
    slots: ["default"],
    description: 'Equal-width grid. cols defaults to {"base":1,"sm":2}.',
  },
  Card: {
    props: z
      .object({
        ...vis,
        title: z.string().optional(),
        withBorder: z.boolean().optional(),
        padding: SIZE.optional(),
      })
      .strict(),
    slots: ["default"],
    description:
      "Card. title (Opal extension) is drawn as its heading. withBorder defaults to true.",
  },
  Divider: {
    props: z.object({ ...vis, label: z.string().optional() }).strict(),
    slots: [],
    description: "Divider line, optionally labelled.",
  },
  Title: {
    props: z
      .object({ ...vis, text: z.string(), order: z.number().int().min(2).max(5).optional() })
      .strict(),
    slots: [],
    description: "Heading. Order 1 is the page title, so start at 2; default 3.",
  },
  Text: {
    props: z
      .object({
        ...vis,
        text: z.string(),
        size: SIZE.optional(),
        c: z.union([z.literal("dimmed"), COLOR]).optional(),
        fw: z.union([z.literal(400), z.literal(500), z.literal(600), z.literal(700)]).optional(),
        ta: z.enum(["left", "center", "right"]).optional(),
        lineClamp: z.number().int().min(1).max(10).optional(),
      })
      .strict(),
    slots: [],
    description: "Paragraph text (line breaks are kept).",
  },
  Badge: {
    props: z
      .object({
        ...vis,
        text: z.string(),
        color: COLOR.optional(),
        variant: z.enum(["light", "filled", "outline", "dot"]).optional(),
        size: SIZE.optional(),
      })
      .strict(),
    slots: [],
    description: "Small label.",
  },
  Anchor: {
    props: z
      .object({
        ...vis,
        text: z.string(),
        href: z.string().regex(/^\/(?!\/)/, "href must be an app path starting with /"),
      })
      .strict(),
    slots: [],
    description:
      "Link inside the app (/tournaments, /tournaments/123, /views/2). No external URLs.",
  },
  Alert: {
    props: z
      .object({
        ...vis,
        text: z.string(),
        title: z.string().optional(),
        color: COLOR.optional(),
        variant: z.enum(["light", "filled", "outline"]).optional(),
      })
      .strict(),
    slots: [],
    description: "Note or notice box.",
  },
  Progress: {
    props: z
      .object({
        ...vis,
        value: z.number().min(0).max(100),
        color: COLOR.optional(),
        size: SIZE.optional(),
      })
      .strict(),
    slots: [],
    description: "Percentage bar (0-100).",
  },
  Stat: {
    props: z
      .object({
        ...vis,
        label: z.string(),
        value: z.union([z.string(), z.number(), z.null()]),
        hint: z.string().optional(),
        color: COLOR.optional(),
      })
      .strict(),
    slots: [],
    description: "Card with a big number. null shows a dash.",
  },
  TournamentList: {
    props: z
      .object({
        ...vis,
        type: z.enum(["all", "daily", "series", "bp"]).optional(),
        scoring: z.enum(["all", "mp", "imp"]).optional(),
        boards: z.enum(["all", "played", "partial"]).optional(),
        limit: z.number().int().min(1).max(200).optional(),
      })
      .strict(),
    slots: [],
    description:
      "Lists /tournaments with the same cards as the Boards page, newest first. Filters match the Boards page. limit defaults to 20.",
  },
  Table: {
    props: z
      .object({
        ...vis,
        rows: DATA_ROWS,
        columns: z
          .array(
            z
              .object({
                key: z.string(),
                label: z.string(),
                align: z.enum(["left", "right"]).optional(),
                visibleFrom: SIZE.optional(),
              })
              .strict(),
          )
          .min(1)
          .max(8),
        striped: z.boolean().optional(),
        limit: z.number().int().min(1).max(500).optional(),
      })
      .strict(),
    slots: [],
    description:
      'Table. Pass rows as {"$state":"/tournaments"} or {"$state":"/monthly"}; each column shows row[key]. Scrolls horizontally on narrow screens.',
  },
  LineChart: {
    props: z.object({ ...CHART, curveType: CURVE }).strict(),
    slots: [],
    description:
      'Line chart, full width. data is usually {"$state":"/monthly"} with dataKey "month"; series name is a numeric field.',
  },
  AreaChart: {
    props: z.object({ ...CHART, curveType: CURVE, type: CHART_TYPE }).strict(),
    slots: [],
    description: "Area chart, full width. Same data rules as LineChart.",
  },
  BarChart: {
    props: z
      .object({
        ...CHART,
        type: CHART_TYPE,
        orientation: z.enum(["horizontal", "vertical"]).optional(),
      })
      .strict(),
    slots: [],
    description: "Bar chart, full width. Same data rules as LineChart.",
  },
  SegmentedControl: {
    props: z
      .object({
        ...vis,
        value: z.string().optional(),
        data: z
          .array(z.object({ value: z.string(), label: z.string() }).strict())
          .min(2)
          .max(6),
        fullWidth: z.boolean().optional(),
      })
      .strict(),
    slots: [],
    description:
      'Switches between sections. Bind value with {"$bindState":"/ui/<name>"} and give each section a visible condition. While unset the first option counts as selected, so the first section uses {"$or":[{"$state":"/ui/<name>","eq":"<first>"},{"$state":"/ui/<name>","not":true}]}.',
  },
};

// The spec half mirrors @json-render/react's schema; the catalog half has components only.
const genuiSchema = defineSchema(
  (s) => ({
    spec: s.object({
      root: s.string(),
      elements: s.record(
        s.object({
          type: s.ref("catalog.components"),
          props: s.propsOf("catalog.components"),
          children: s.array(s.string()),
          slots: { ...s.record(s.array(s.string())), ...s.optional() },
          visible: { ...s.any(), ...s.optional() },
          repeat: { ...s.any(), ...s.optional() },
        }),
      ),
    }),
    catalog: s.object({
      components: s.map({
        props: s.zod(),
        slots: s.array(s.string()),
        description: s.string(),
        example: s.any(),
      }),
    }),
  }),
  {
    // Lists the components only; prompt.ts writes the rest of the system prompt.
    promptTemplate: ({ formatZodType }) =>
      Object.entries(COMPONENTS)
        .map(
          ([name, def]) =>
            `- ${name}: ${formatZodType(def.props)} - ${def.description}${def.slots.length > 0 ? " [accepts children]" : ""}`,
        )
        .join("\n"),
  },
);

export const catalog = defineCatalog(genuiSchema, { components: COMPONENTS });

export const BASE_COMPONENTS: ReadonlySet<string> = new Set(catalog.componentNames);

const SHAPES = new Map<string, Record<string, z.ZodType>>(
  Object.entries(COMPONENTS).map(([name, def]) => [name, def.props.shape]),
);

/** Props shape of a base component (all are strict z.object). */
export function propsShape(type: string): Record<string, z.ZodType> | null {
  return SHAPES.get(type) ?? null;
}
