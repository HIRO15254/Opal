import { Button, Group, NativeSelect, Paper, SimpleGrid, Stack, Text } from "@mantine/core";
import {
  IconCategory,
  IconFileImport,
  IconProgressCheck,
  IconScale,
  IconStack2,
} from "@tabler/icons-react";
import { Link, useRouter } from "@void/react";
import { routeUrl } from "void/routes";
import { ChecksLeft, useChecks } from "../../src/components/Checks";
import { Sessions } from "../../src/components/Session";
import { Fact } from "../../src/components/Fact";
import { TagLink, TagsOf } from "../../src/components/tags";
import { Page } from "../../src/components/ui";
import { FILTERS, filterQuery } from "../../src/lib/filters";
import { monthText } from "../../src/lib/format";
import type { Props } from "./index.server";

const FILTER_ICON = {
  type: IconCategory,
  boards: IconProgressCheck,
  scoring: IconScale,
} as const;

/** The month an event ended in. */
const monthOf = (parts: Props["events"][number]) => monthText((parts.at(-1) ?? parts[0]).date);

export default function RecordsPage({ filter, tagging, total, events }: Props) {
  const router = useRouter();
  const left = useChecks();
  const months = [...new Set(events.map(monthOf))];
  return (
    <TagsOf value={tagging}>
      <Page
        size="lg"
        title="記録"
        note={
          events.length === total ? `${total}件のセッション` : `${total}件のうち${events.length}件`
        }
        right={
          <Button
            component={Link}
            href="/import"
            variant="default"
            leftSection={<IconFileImport size={17} />}
          >
            取り込み
          </Button>
        }
      >
        {total > 0 && (
          <SimpleGrid cols={3} spacing="xs" maw={560}>
            {FILTERS.map((f) => {
              const I = FILTER_ICON[f.key];
              return (
                <NativeSelect
                  key={f.key}
                  aria-label={f.label}
                  title={f.label}
                  leftSection={<I size={16} stroke={1.8} />}
                  leftSectionWidth={24}
                  rightSectionWidth={18}
                  data={f.options.map((o) => ({ value: o.value, label: o.label }))}
                  value={filter[f.key]}
                  onChange={(e) =>
                    void router.visit(
                      routeUrl("/tournaments", {
                        query: filterQuery(filter, f.key, e.currentTarget.value),
                      }),
                      { preserveScroll: true },
                    )
                  }
                />
              );
            })}
          </SimpleGrid>
        )}
        <ChecksLeft left={left} />
        {tagging.tags.length > 0 && (
          <Group gap={6}>
            {tagging.tags.map((t) => (
              <TagLink key={t.id} tag={t} />
            ))}
          </Group>
        )}
        {events.length === 0 && (
          <Text c="dimmed">
            {total === 0
              ? "まだ記録がありません。Funbridge History ExporterのPBNかZIPを取り込んでください。"
              : "条件に合うセッションはありません。"}
          </Text>
        )}
        <Stack gap="md">
          {months.map((m) => {
            const rows = events.filter((parts) => monthOf(parts) === m);
            return (
              <section key={m}>
                <Group justify="space-between" px={4} mb={4}>
                  <Text component="h2" fz="sm" fw={650}>
                    {m}
                  </Text>
                  <Text fz="xs" c="dimmed">
                    <Fact icon={IconStack2} label="セッション">
                      {rows.length}
                    </Fact>
                  </Text>
                </Group>
                <Paper px="sm" py={2}>
                  <Sessions events={rows} />
                </Paper>
              </section>
            );
          })}
        </Stack>
      </Page>
    </TagsOf>
  );
}
