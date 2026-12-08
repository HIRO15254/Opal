import {
  Button,
  Card,
  Group,
  NativeSelect,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { IconDownload } from "@tabler/icons-react";
import { useState } from "react";
import type { ExportFilter } from "../lib/export-filter";
import { matchesExport, readExportFilter } from "../lib/export-filter";
import type { FilterRow } from "../lib/filters";
import { FILTERS } from "../lib/filters";

const NONE: ExportFilter = readExportFilter(() => undefined);

/**
 * Download tournaments as a ZIP of PBN files, in the format the import above reads.
 * A plain GET form to /api/export: the inputs are uncontrolled and the browser downloads the file.
 * Changes only update the count of matching tournaments.
 */
export function ExportCard({ rows }: { rows: Array<FilterRow & { date: string }> }) {
  const [filter, setFilter] = useState(NONE);
  const matching = rows.filter((r) => matchesExport(r, filter)).length;
  const first = rows.at(0)?.date;
  const last = rows.at(-1)?.date;

  return (
    <Card withBorder padding="md">
      <form
        method="get"
        action="/api/export"
        onChange={(e) => {
          const data = new FormData(e.currentTarget);
          setFilter(
            readExportFilter((k) => {
              const v = data.get(k);
              return typeof v === "string" && v !== "" ? v : undefined;
            }),
          );
        }}
      >
        <Stack gap="sm">
          <Stack gap={2}>
            <Text fw={600}>Export</Text>
            <Text fz="sm" c="dimmed">
              Download a ZIP with one PBN file per tournament. Importing it here restores the same
              tournaments.
            </Text>
          </Stack>
          <SimpleGrid cols={2} spacing="xs">
            <TextInput name="from" label="From" type="date" min={first} max={last} />
            <TextInput name="to" label="To" type="date" min={first} max={last} />
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
            {FILTERS.map((f) => (
              <NativeSelect
                key={f.key}
                name={f.key}
                label={f.label}
                data={f.options.map((o) => ({ value: o.value, label: o.label }))}
              />
            ))}
          </SimpleGrid>
          <Group justify="space-between">
            <Text fz="sm" c="dimmed">
              {matching} of {rows.length} tournaments
            </Text>
            <Button
              type="submit"
              leftSection={<IconDownload size={16} />}
              disabled={matching === 0}
            >
              Download ZIP
            </Button>
          </Group>
        </Stack>
      </form>
    </Card>
  );
}
