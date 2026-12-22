import { Anchor, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconCalendar, IconPencil, IconTrash } from "@tabler/icons-react";
import { Link, useRouter } from "@void/react";
import { fetch } from "void/client";
import { routeUrl } from "void/routes";
import { ActionButton } from "../../src/components/ActionButton";
import { BoardList } from "../../src/components/BoardList";
import { Fact } from "../../src/components/Fact";
import { KindSign } from "../../src/components/KindSign";
import { Sessions } from "../../src/components/Session";
import { TagForm, TagMark, TagsOf } from "../../src/components/tags";
import { Block, Page } from "../../src/components/ui";
import { toSeat } from "../../src/lib/bridge";
import { shortDay, toScoring, tournamentName } from "../../src/lib/format";
import type { Props } from "./[id].server";

export default function TagPage({ tag, tagging, tournaments, groups }: Props) {
  const router = useRouter();
  const [editing, { open: edit, close: closeEdit }] = useDisclosure(false);
  const [removing, { open: remove, close: closeRemove }] = useDisclosure(false);
  const boards = groups.reduce((n, g) => n + g.boards.length, 0);
  return (
    <TagsOf value={tagging}>
      <Page
        size="lg"
        title={
          <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
            <TagMark tag={tag} size={30} />
            {tag.name}
          </span>
        }
        note={`トーナメント${tournaments.length}件・ボード${boards}件`}
        right={
          <Group gap="xs">
            <Button
              size="xs"
              variant="default"
              leftSection={<IconPencil size={15} />}
              onClick={edit}
            >
              編集
            </Button>
            <Button
              size="xs"
              variant="default"
              leftSection={<IconTrash size={15} />}
              onClick={remove}
            >
              削除
            </Button>
          </Group>
        }
      >
        {tournaments.length > 0 && (
          <Block title="トーナメント">
            <Sessions events={tournaments.map((t): [typeof t] => [t])} />
          </Block>
        )}
        {boards > 0 && (
          <Block title="ボード">
            <Stack gap="md">
              {groups.map(({ tournament: t, boards: rows }) => {
                const knockout = t.kind === "KNOCKOUT";
                return (
                  <div key={t.id}>
                    <Group gap="sm" wrap="nowrap">
                      <KindSign
                        family={t.family}
                        kind={t.kind}
                        coefficient={t.coefficient}
                        level={t.level}
                      />
                      <Anchor
                        component={Link}
                        href={routeUrl("/tournaments/[id]", { params: { id: String(t.id) } })}
                        c="inherit"
                        fz="sm"
                        fw={600}
                        truncate
                      >
                        {tournamentName(t)}
                      </Anchor>
                      <Text fz="xs" c="dimmed">
                        <Fact icon={IconCalendar} label="日付">
                          {shortDay(t.date)}
                        </Fact>
                      </Text>
                    </Group>
                    <BoardList
                      boards={rows}
                      hero={toSeat(t.heroSeat, "S")}
                      scoring={knockout ? "IMP" : toScoring(t.scoring)}
                      versus={knockout}
                    />
                  </div>
                );
              })}
            </Stack>
          </Block>
        )}
        {tournaments.length + boards === 0 && (
          <Text c="dimmed">
            まだ何にも付いていません。トーナメントかボードの画面のしおりから付けられます。
          </Text>
        )}
      </Page>

      <Modal opened={editing} onClose={closeEdit} title="タグを編集" centered radius="lg">
        <TagForm
          tag={tag}
          onSaved={async () => {
            await router.refresh({ resolveOn: "data" });
            closeEdit();
          }}
        />
      </Modal>
      <Modal opened={removing} onClose={closeRemove} title="タグを削除" centered radius="lg">
        <Stack>
          <Text fz="sm">
            「{tag.name}」を削除します。付けていたトーナメントやボード、レビューは残ります。
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={closeRemove}>
              やめる
            </Button>
            <ActionButton
              color="red"
              action={async () => {
                await fetch("/api/tags/[id]", {
                  method: "DELETE",
                  params: { id: String(tag.id) },
                });
                await router.visit("/tournaments", { resolveOn: "data" });
              }}
            >
              削除する
            </ActionButton>
          </Group>
        </Stack>
      </Modal>
    </TagsOf>
  );
}
