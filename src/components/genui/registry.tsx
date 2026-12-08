import { AreaChart, BarChart, LineChart } from "@mantine/charts";
import {
  Alert,
  Anchor,
  Badge,
  Card,
  Divider,
  Group,
  Progress,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { defineRegistry, useBoundProp, useStateValue } from "@json-render/react";
import type { LinkProps } from "@void/react";
import { Link } from "@void/react";
import type { DataRow } from "../../lib/genui/catalog";
import { catalog, DATA_ROWS } from "../../lib/genui/catalog";
import type { GenuiTournament } from "../../lib/genui/state";
import { matchesFilter } from "../../lib/filters";
import { Mono } from "../bridge";
import { TournamentCard } from "../TournamentCard";

type MantineSize = "xs" | "sm" | "md" | "lg" | "xl";
type Vis = { hiddenFrom?: MantineSize; visibleFrom?: MantineSize };

const vis = (p: Vis) => ({ hiddenFrom: p.hiddenFrom, visibleFrom: p.visibleFrom });

const PALETTE = ["blue", "teal", "orange", "grape"];

type Series = Array<{ name: string; label?: string; color?: string }>;

const chartSeries = (series: Series) =>
  series.map((s, i) => ({
    name: s.name,
    label: s.label,
    color: `${s.color ?? PALETTE[i % PALETTE.length]}.6`,
  }));

// Bound rows come from state at runtime; anything that is not an array of rows shows as empty.
function rowsOf(v: unknown): Array<DataRow> {
  const rows = DATA_ROWS.safeParse(v);
  return rows.success ? rows.data : [];
}

/** The catalog only accepts app paths, which Link can navigate to. */
const isAppPath = (href: string): href is LinkProps["href"] => /^\/(?!\/)/.test(href);

function cellText(v: unknown): string {
  if (v === null || v === undefined || typeof v === "object") {
    return "—";
  }
  if (typeof v === "number") {
    return Number.isInteger(v) ? v.toLocaleString("en-US") : v.toFixed(2).replace(/\.?0+$/, "");
  }
  if (typeof v === "boolean") {
    return v ? "Yes" : "No";
  }
  return String(v);
}

function StateTournamentList(
  p: Vis & {
    type?: string;
    scoring?: string;
    boards?: string;
    limit?: number;
  },
) {
  const rows = useStateValue<Array<GenuiTournament>>("/tournaments") ?? [];
  const list = rows
    .filter((r) =>
      matchesFilter(r, {
        type: p.type ?? "all",
        boards: p.boards ?? "all",
        scoring: p.scoring ?? "all",
      }),
    )
    .slice(0, p.limit ?? 20);
  if (list.length === 0) {
    return (
      <Text c="dimmed" fz="sm" {...vis(p)}>
        該当する大会はありません
      </Text>
    );
  }
  return (
    <Stack gap={8} {...vis(p)}>
      {list.map((t) => (
        <TournamentCard key={t.id} t={t} />
      ))}
    </Stack>
  );
}

function BoundSegmented({
  value: propValue,
  binding,
  data,
  fullWidth,
  ...rest
}: Vis & {
  value?: string;
  binding?: string;
  data: Array<{ value: string; label: string }>;
  fullWidth?: boolean;
}) {
  const [value, setValue] = useBoundProp<string>(propValue, binding);
  return (
    <SegmentedControl
      data={data}
      value={value ?? data[0]?.value}
      onChange={setValue}
      fullWidth={fullWidth}
      {...vis(rest)}
    />
  );
}

export const { registry } = defineRegistry(catalog, {
  components: {
    Stack: ({ props: p, children }) => (
      <Stack gap={p.gap ?? "md"} align={p.align} {...vis(p)}>
        {children}
      </Stack>
    ),
    Group: ({ props: p, children }) => (
      <Group
        gap={p.gap ?? "sm"}
        justify={p.justify}
        wrap={p.wrap ?? "wrap"}
        grow={p.grow}
        {...vis(p)}
      >
        {children}
      </Group>
    ),
    SimpleGrid: ({ props: p, children }) => (
      <SimpleGrid cols={p.cols ?? { base: 1, sm: 2 }} spacing={p.spacing ?? "md"} {...vis(p)}>
        {children}
      </SimpleGrid>
    ),
    Card: ({ props: p, children }) => (
      <Card withBorder={p.withBorder ?? true} padding={p.padding ?? "md"} {...vis(p)}>
        <Stack gap="sm">
          {p.title && <Text fw={600}>{p.title}</Text>}
          {children}
        </Stack>
      </Card>
    ),
    Divider: ({ props: p }) => <Divider label={p.label} labelPosition="left" {...vis(p)} />,
    Title: ({ props: p }) => (
      <Title order={p.order === 2 || p.order === 4 || p.order === 5 ? p.order : 3} {...vis(p)}>
        {p.text}
      </Title>
    ),
    Text: ({ props: p }) => (
      <Text
        size={p.size}
        c={p.c}
        fw={p.fw}
        ta={p.ta}
        lineClamp={p.lineClamp}
        style={{ whiteSpace: "pre-wrap" }}
        {...vis(p)}
      >
        {p.text}
      </Text>
    ),
    Badge: ({ props: p }) => (
      <Badge color={p.color ?? "gray"} variant={p.variant ?? "light"} size={p.size} {...vis(p)}>
        {p.text}
      </Badge>
    ),
    Anchor: ({ props: p }) =>
      isAppPath(p.href) ? (
        <Anchor component={Link} href={p.href} {...vis(p)}>
          {p.text}
        </Anchor>
      ) : (
        <Text {...vis(p)}>{p.text}</Text>
      ),
    Alert: ({ props: p }) => (
      <Alert title={p.title} color={p.color ?? "blue"} variant={p.variant ?? "light"} {...vis(p)}>
        <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
          {p.text}
        </Text>
      </Alert>
    ),
    Progress: ({ props: p }) => (
      <Progress
        value={Math.min(100, Math.max(0, Number(p.value) || 0))}
        color={p.color ?? "blue"}
        size={p.size ?? "md"}
        {...vis(p)}
      />
    ),
    Stat: ({ props: p }) => (
      <Card withBorder padding="sm" {...vis(p)}>
        <Text fz="xs" c="dimmed">
          {p.label}
        </Text>
        <Mono fz={24} fw={700} c={p.color ? `${p.color}.7` : undefined}>
          {p.value === null || p.value === undefined ? "—" : String(p.value)}
        </Mono>
        {p.hint && (
          <Text fz="xs" c="dimmed">
            {p.hint}
          </Text>
        )}
      </Card>
    ),
    TournamentList: ({ props: p }) => <StateTournamentList {...p} />,
    Table: ({ props: p }) => (
      <Table.ScrollContainer minWidth={p.columns.length * 120} {...vis(p)}>
        <Table striped={p.striped ?? true} highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              {p.columns.map((c) => (
                <Table.Th key={c.key} ta={c.align} visibleFrom={c.visibleFrom}>
                  {c.label}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rowsOf(p.rows)
              .slice(0, p.limit ?? 100)
              .map((row, i) => (
                <Table.Tr key={i}>
                  {p.columns.map((c) => (
                    <Table.Td key={c.key} ta={c.align} visibleFrom={c.visibleFrom}>
                      {cellText(row[c.key])}
                    </Table.Td>
                  ))}
                </Table.Tr>
              ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    ),
    LineChart: ({ props: p }) => (
      <LineChart
        h={p.h ?? 260}
        data={rowsOf(p.data)}
        dataKey={p.dataKey}
        series={chartSeries(p.series)}
        withLegend={p.withLegend ?? p.series.length > 1}
        unit={p.unit}
        curveType={p.curveType}
        connectNulls
        {...vis(p)}
      />
    ),
    AreaChart: ({ props: p }) => (
      <AreaChart
        h={p.h ?? 260}
        data={rowsOf(p.data)}
        dataKey={p.dataKey}
        series={chartSeries(p.series)}
        withLegend={p.withLegend ?? p.series.length > 1}
        unit={p.unit}
        curveType={p.curveType}
        type={p.type}
        connectNulls
        {...vis(p)}
      />
    ),
    BarChart: ({ props: p }) => (
      <BarChart
        h={p.h ?? 260}
        data={rowsOf(p.data)}
        dataKey={p.dataKey}
        series={chartSeries(p.series)}
        withLegend={p.withLegend ?? p.series.length > 1}
        unit={p.unit}
        type={p.type}
        orientation={p.orientation}
        {...vis(p)}
      />
    ),
    SegmentedControl: ({ props: p, bindings }) => (
      <BoundSegmented {...p} binding={bindings?.value} />
    ),
  },
});
