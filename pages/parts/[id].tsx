import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Box,
  Card,
  Group,
  Stack,
  Table,
  Text,
  TextInput,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconPencil } from "@tabler/icons-react";
import { action, Link } from "@void/react";
import { useActionState, useState } from "react";
import { routeUrl } from "void/routes";
import { ActionButton } from "../../src/components/ActionButton";
import { ChatDrawer } from "../../src/components/genui/ChatDrawer";
import { GenuiView } from "../../src/components/genui/GenuiView";
import { SubmitButton } from "../../src/components/SubmitButton";
import { PageHeader } from "../../src/components/ui";
import { formString } from "../../src/lib/form-data";
import type { Props } from "./[id].server";

export default function PartPage({
  part,
  params,
  spec,
  renderError,
  state,
  chat,
  manage,
  usedBy,
}: Props) {
  const [opened, { open, close }] = useDisclosure(false);
  const route = { id: String(part.id) };

  return (
    <Stack gap="sm" p="md" pt={4} maw={960} mx="auto">
      <PageHeader
        title={part.name}
        back="/parts"
        right={
          manage && (
            <ActionIcon variant="subtle" color="gray" size="lg" aria-label="編集" onClick={open}>
              <IconPencil size={20} />
            </ActionIcon>
          )
        }
      />
      <Group gap="xs">
        <Text fz="sm" c="dimmed">
          {part.description}
        </Text>
        {!part.mine && (
          <Text c="dimmed" fz="xs">
            作成: {part.ownerName}
          </Text>
        )}
        {part.mine && part.visibility === "private" && (
          <Badge variant="light" color="gray">
            非公開
          </Badge>
        )}
      </Group>
      {params.length > 0 && (
        <Table.ScrollContainer minWidth={480}>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>入力</Table.Th>
                <Table.Th>型</Table.Th>
                <Table.Th>説明</Table.Th>
                <Table.Th>見本</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {params.map((p) => (
                <Table.Tr key={p.name}>
                  <Table.Td ff="monospace">{p.name}</Table.Td>
                  <Table.Td>{p.type}</Table.Td>
                  <Table.Td>{p.description}</Table.Td>
                  <Table.Td>{String(p.sample)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {usedBy && (usedBy.mine.length > 0 || usedBy.others > 0) && (
        <Text fz="sm">
          使っているもの:{" "}
          {usedBy.mine.map((d, i) => (
            <span key={`${d.kind}-${d.id}`}>
              {i > 0 && "、"}
              <Anchor
                component={Link}
                href={
                  d.kind === "view"
                    ? routeUrl("/views/[id]", { params: { id: String(d.id) } })
                    : routeUrl("/parts/[id]", { params: { id: String(d.id) } })
                }
              >
                {d.title}
              </Anchor>
            </span>
          ))}
          {usedBy.others > 0 &&
            `${usedBy.mine.length > 0 ? "、" : ""}他のユーザーの ${usedBy.others} 件`}
        </Text>
      )}
      <Text fz="xs" fw={600} c="dimmed" mt="sm">
        プレビュー（見本の値）
      </Text>
      <Card withBorder padding="md">
        <Box>
          {renderError || !spec ? (
            <Alert
              color="red"
              variant="light"
              title="表示できません"
              style={{ whiteSpace: "pre-wrap" }}
            >
              {renderError}
            </Alert>
          ) : (
            <GenuiView key={part.id} spec={spec} state={state} />
          )}
        </Box>
      </Card>
      {manage && (
        <ChatDrawer
          title={part.name}
          chat={chat}
          opened={opened}
          onClose={close}
          onSubmit={async (data) => {
            const res = await action("/parts/[id]?edit", { params: route, data });
            return res.ok ? null : res.error.message;
          }}
          onRestore={async (versionId) => {
            const res = await action("/parts/[id]?restore", {
              params: route,
              data: { versionId },
            });
            return res.ok ? null : res.error.message;
          }}
        >
          <ManagePart id={part.id} description={part.description} visibility={part.visibility} />
        </ChatDrawer>
      )}
    </Stack>
  );
}

function ManagePart({
  id,
  description,
  visibility,
}: {
  id: number;
  description: string;
  visibility: Props["part"]["visibility"];
}) {
  const params = { id: String(id) };
  const [error, setError] = useState<string | null>(null);
  const [describeError, describe] = useActionState(
    async (_prev: string | null, formData: FormData) => {
      const res = await action("/parts/[id]?describe", {
        params,
        data: { description: formString(formData, "description") },
      });
      return res.ok ? null : res.error.message;
    },
    null,
  );

  return (
    <Stack gap="sm">
      <form action={describe}>
        <Group align="flex-end" wrap="nowrap">
          <TextInput
            name="description"
            label="説明"
            defaultValue={description}
            required
            maxLength={200}
            style={{ flex: 1 }}
          />
          <SubmitButton variant="default">説明を変更</SubmitButton>
        </Group>
      </form>
      {(describeError ?? error) && (
        <Alert color="red" variant="light" style={{ whiteSpace: "pre-wrap" }}>
          {describeError ?? error}
        </Alert>
      )}
      <Group>
        <ActionButton
          variant="default"
          action={async () => {
            const res = await action("/parts/[id]?visibility", {
              params,
              data: { visibility: visibility === "public" ? "private" : "public" },
            });
            setError(res.ok ? null : res.error.message);
          }}
        >
          {visibility === "public" ? "非公開にする" : "公開する"}
        </ActionButton>
        <ActionButton
          color="red"
          variant="default"
          action={async () => {
            const res = await action("/parts/[id]?remove", { params });
            setError(res.ok ? null : res.error.message);
          }}
        >
          パーツを削除
        </ActionButton>
      </Group>
    </Stack>
  );
}
