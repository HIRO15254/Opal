import { Button, NavLink, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconChevronRight, IconTargetArrow } from "@tabler/icons-react";
import { Link } from "@void/react";
import { routeUrl } from "void/routes";
import { Block, Page } from "../../src/components/ui";
import { percent } from "../../src/lib/review/words";
import type { Props } from "./index.server";

const PARTS = [
  { kind: "bid", title: "ビッド" },
  { kind: "lead", title: "オープニングリード" },
] as const;

export default function LessonsPage({ lessons }: Props) {
  return (
    <Page
      size="lg"
      title="教材"
      note="考え方を読み、例題で確かめてから、同じ場面を練習できます。"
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
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg" style={{ alignItems: "start" }}>
        {PARTS.map((part) => (
          <Block key={part.kind} title={part.title}>
            <Stack gap={2}>
              {lessons.map(
                (l, i) =>
                  l.kind === part.kind && (
                    <NavLink
                      key={l.id}
                      component={Link}
                      href={routeUrl("/lessons/[id]", { params: { id: l.id } })}
                      leftSection={
                        <Text span fz="sm" c="dimmed" w={18} ta="right">
                          {i + 1}
                        </Text>
                      }
                      label={l.title}
                      description={
                        l.answers > 0
                          ? `練習${l.answers}問・疑問のない答え ${percent(l.sound / l.answers)}`
                          : "まだ練習していません"
                      }
                      rightSection={<IconChevronRight size={16} aria-hidden />}
                      styles={{ root: { borderRadius: 8, paddingInline: 8 } }}
                    />
                  ),
              )}
            </Stack>
          </Block>
        ))}
      </SimpleGrid>
    </Page>
  );
}
