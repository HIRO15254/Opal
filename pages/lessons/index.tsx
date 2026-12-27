import { Button, Group, NavLink, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconChevronRight, IconCircleCheckFilled, IconTargetArrow } from "@tabler/icons-react";
import { Link } from "@void/react";
import { routeUrl } from "void/routes";
import { Block, Page } from "../../src/components/ui";
import { shortDay } from "../../src/lib/format";
import type { Progress } from "../../src/lib/lessons/progress";
import { drillText, isSolved, leftText } from "../../src/lib/lessons/progress";
import type { Props } from "./index.server";

const href = (id: string) => routeUrl("/lessons/[id]", { params: { id } });

/** Where a lesson stands: the exercises first, then the drill. */
function stateText(p: Progress): string {
  if (p.passedOn) {
    return `${shortDay(p.passedOn)}に修了`;
  }
  if (!isSolved(p)) {
    return p.solved.length > 0
      ? `例題 ${p.solved.length} / ${p.exercises}問`
      : `例題${p.exercises}問`;
  }
  return p.drill ? `例題は全問正解・練習 ${drillText(p.drill)}` : "例題は全問正解";
}

export default function LessonsPage({ units, next }: Props) {
  const all = units.flatMap((u) => u.lessons);
  const passed = (lessons: typeof all) => lessons.filter((l) => l.progress.passedOn).length;
  const going = all.find((l) => l.id === next);
  return (
    <Page
      size="lg"
      title="教材"
      note={`読んで、例題で確かめ、練習します。${all.length}課のうち${passed(all)}課を修了しました。`}
      right={
        <Button
          component={Link}
          href="/drills"
          variant="default"
          leftSection={<IconTargetArrow size={17} />}
        >
          練習
        </Button>
      }
    >
      {going && (
        <Block>
          <Group justify="space-between" gap="md">
            <div>
              <Text fz="sm" c="dimmed">
                次の課
              </Text>
              <Text fw={650} fz="lg">
                {going.title}
              </Text>
              <Text fz="sm" c="dimmed">
                {leftText(going.progress)}
              </Text>
            </div>
            <Button component={Link} href={href(going.id)} size="md">
              {going.progress.solved.length > 0 ? "続ける" : "はじめる"}
            </Button>
          </Group>
        </Block>
      )}
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg" style={{ alignItems: "start" }}>
        {units.map((u) => (
          <Block
            key={u.title}
            title={u.title}
            right={
              <Text fz="sm" c="dimmed">
                {passed(u.lessons)} / {u.lessons.length}課
              </Text>
            }
          >
            <Stack gap={2}>
              {u.lessons.map((l, i) => (
                <NavLink
                  key={l.id}
                  component={Link}
                  href={href(l.id)}
                  leftSection={
                    <Group w={20} justify="center">
                      {l.progress.passedOn ? (
                        <IconCircleCheckFilled size={20} aria-label="修了" />
                      ) : (
                        <Text span fz="sm" c="dimmed">
                          {i + 1}
                        </Text>
                      )}
                    </Group>
                  }
                  label={l.title}
                  description={stateText(l.progress)}
                  rightSection={<IconChevronRight size={16} aria-hidden />}
                  styles={{ root: { borderRadius: 8, paddingInline: 8 } }}
                />
              ))}
            </Stack>
          </Block>
        ))}
      </SimpleGrid>
    </Page>
  );
}
