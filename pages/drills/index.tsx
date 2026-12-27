import { ActionIcon, Button, Grid, Group, Modal, NavLink, Stack, Text } from "@mantine/core";
import { IconBook2, IconTrash } from "@tabler/icons-react";
import { Link, useRouter } from "@void/react";
import { useState } from "react";
import { fetch } from "void/client";
import { routeUrl } from "void/routes";
import { ActionButton } from "../../src/components/ActionButton";
import { DrillForm } from "../../src/components/drill/DrillForm";
import { Block, Page } from "../../src/components/ui";
import { nameOf } from "../../src/lib/drill/spec";
import { lossText, percent } from "../../src/lib/review/words";
import { COUNTED_IN } from "../../src/lib/score";
import type { Props } from "./index.server";

type Drill = Props["drills"][number];

const how = (d: Drill) =>
  d.answers === 0
    ? "まだ答えていません"
    : `${d.answers}問・疑問のない答え ${percent(d.sound / d.answers)}${d.loss === null ? "" : `・${lossText(d.loss, COUNTED_IN[d.spec.unit])}`}`;

export default function DrillsPage({ drills }: Props) {
  const router = useRouter();
  const [removing, setRemoving] = useState<Drill | null>(null);
  return (
    <Page
      size="lg"
      title="練習"
      note="条件に合う手を配り、すぐ評価します。"
      right={
        <Button
          component={Link}
          href="/lessons"
          variant="default"
          leftSection={<IconBook2 size={17} />}
        >
          教材
        </Button>
      }
    >
      <Grid gap="lg">
        <Grid.Col span={{ base: 12, md: 7 }}>
          <Block>
            <DrillForm />
          </Block>
        </Grid.Col>
        {drills.length > 0 && (
          <Grid.Col span={{ base: 12, md: 5 }}>
            <Block
              title="これまでの練習"
              right={
                drills.some((d) => d.answers > 0) && (
                  <Button
                    component={Link}
                    href="/answers"
                    variant="subtle"
                    size="compact-sm"
                    mr={-8}
                  >
                    記録を見る
                  </Button>
                )
              }
            >
              <Stack gap={2}>
                {drills.map((d) => (
                  <Group key={d.id} gap={4} wrap="nowrap">
                    <NavLink
                      component={Link}
                      href={routeUrl("/drills/[id]", { params: { id: String(d.id) } })}
                      label={nameOf(d.spec)}
                      description={`${d.spec.unit === "mp" ? "MP" : "IMP"}・${how(d)}`}
                      styles={{ root: { borderRadius: 8, paddingInline: 8 } }}
                    />
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      aria-label={`${nameOf(d.spec)}を削除`}
                      onClick={() => setRemoving(d)}
                    >
                      <IconTrash size={17} />
                    </ActionIcon>
                  </Group>
                ))}
              </Stack>
            </Block>
          </Grid.Col>
        )}
      </Grid>
      <Modal
        opened={removing !== null}
        onClose={() => setRemoving(null)}
        title="練習を削除"
        centered
        radius="lg"
      >
        <Stack>
          <Text fz="sm">
            「{removing && nameOf(removing.spec)}
            」と、これまでの成績を削除します。
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setRemoving(null)}>
              やめる
            </Button>
            <ActionButton
              color="red"
              action={async () => {
                if (removing) {
                  await fetch("/api/drills/[id]", {
                    method: "DELETE",
                    params: { id: String(removing.id) },
                  });
                  await router.refresh({ resolveOn: "data" });
                  setRemoving(null);
                }
              }}
            >
              削除する
            </ActionButton>
          </Group>
        </Stack>
      </Modal>
    </Page>
  );
}
