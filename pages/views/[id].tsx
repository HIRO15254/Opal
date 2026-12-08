import { ActionIcon, Alert, Badge, Box, Group, Stack, Text, TextInput } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconPencil } from "@tabler/icons-react";
import { action } from "@void/react";
import { useActionState, useState } from "react";
import { ActionButton } from "../../src/components/ActionButton";
import { ChatDrawer } from "../../src/components/genui/ChatDrawer";
import { GenuiView } from "../../src/components/genui/GenuiView";
import { SubmitButton } from "../../src/components/SubmitButton";
import { PageHeader } from "../../src/components/ui";
import { formString } from "../../src/lib/form-data";
import type { Props } from "./[id].server";

export default function ViewPage({ view, spec, renderError, state, chat, manage }: Props) {
  const [opened, { open, close }] = useDisclosure(false);
  const params = { id: String(view.id) };

  return (
    <Stack gap="sm" pt={4}>
      <Box px="md">
        <PageHeader
          title={view.title}
          back="/views"
          right={
            manage && (
              <ActionIcon variant="subtle" color="gray" size="lg" aria-label="編集" onClick={open}>
                <IconPencil size={20} />
              </ActionIcon>
            )
          }
        />
      </Box>
      <Box p={{ base: "xs", md: "lg" }} pt={0} maw={960} mx="auto" w="100%">
        <Group gap="xs" mb="sm">
          {!view.mine && (
            <Text c="dimmed" fz="xs">
              作成: {view.ownerName}
            </Text>
          )}
          {view.mine && view.visibility === "private" && (
            <Badge variant="light" color="gray">
              非公開
            </Badge>
          )}
        </Group>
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
          <GenuiView key={view.id} spec={spec} state={state} />
        )}
      </Box>
      {manage && (
        <ChatDrawer
          title={view.title}
          chat={chat}
          opened={opened}
          onClose={close}
          onSubmit={async (data) => {
            const res = await action("/views/[id]?edit", { params, data });
            return res.ok ? null : res.error.message;
          }}
          onRestore={async (versionId) => {
            const res = await action("/views/[id]?restore", { params, data: { versionId } });
            return res.ok ? null : res.error.message;
          }}
        >
          <ManageView id={view.id} title={view.title} visibility={view.visibility} />
        </ChatDrawer>
      )}
    </Stack>
  );
}

function ManageView({
  id,
  title,
  visibility,
}: {
  id: number;
  title: string;
  visibility: Props["view"]["visibility"];
}) {
  const params = { id: String(id) };
  const [error, setError] = useState<string | null>(null);
  const [renameError, rename] = useActionState(async (_prev: string | null, formData: FormData) => {
    const res = await action("/views/[id]?rename", {
      params,
      data: { title: formString(formData, "title") },
    });
    return res.ok ? null : res.error.message;
  }, null);

  return (
    <Stack gap="sm">
      <form action={rename}>
        <Group align="flex-end" wrap="nowrap">
          <TextInput
            name="title"
            label="題名"
            defaultValue={title}
            required
            maxLength={60}
            style={{ flex: 1 }}
          />
          <SubmitButton variant="default">名前を変更</SubmitButton>
        </Group>
      </form>
      {(renameError ?? error) && (
        <Alert color="red" variant="light">
          {renameError ?? error}
        </Alert>
      )}
      <Group>
        <ActionButton
          variant="default"
          action={async () => {
            const res = await action("/views/[id]?visibility", {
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
            const res = await action("/views/[id]?remove", { params });
            setError(res.ok ? null : res.error.message);
          }}
        >
          ビューを削除
        </ActionButton>
      </Group>
    </Stack>
  );
}
