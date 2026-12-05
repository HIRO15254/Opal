import { Alert, Card, Group, Stack, Text, Textarea, Title } from "@mantine/core";
import { action, useForm } from "@void/react";
import { useState } from "react";
import { ActionButton } from "../src/components/ActionButton";
import { SubmitButton } from "../src/components/SubmitButton";
import { NOTE_MAX_LENGTH } from "../src/lib/note-limits";
import type { Props } from "./dashboard.server";

export default function DashboardPage({ user, notes }: Props) {
  // フォームの送信は Void の useForm に任せる。送信中の表示は SubmitButton が担当する。
  const form = useForm("/dashboard?create", { body: "" }, { resetOnSuccess: true });
  // action() は 4xx を例外にせず { ok: false, error } で返すので、画面に出す。
  const [actionError, setActionError] = useState<string | null>(null);

  return (
    <Stack gap="lg" py="md">
      <Title order={2}>{user.name} さんのメモ</Title>

      {actionError && (
        <Alert color="red" variant="light" withCloseButton onClose={() => setActionError(null)}>
          {actionError}
        </Alert>
      )}

      <form action={form.post}>
        <Stack gap="xs">
          <Textarea
            name="body"
            label="新しいメモ"
            placeholder="思いついたことを書く"
            autosize
            minRows={2}
            maxLength={NOTE_MAX_LENGTH}
            value={form.data.body}
            error={form.errors.body}
            onChange={(event) => form.setData("body", event.currentTarget.value)}
          />
          <Group justify="flex-end">
            <SubmitButton>追加</SubmitButton>
          </Group>
        </Stack>
      </form>

      {notes.length === 0 ? (
        <Text c="dimmed">まだメモはありません。</Text>
      ) : (
        <Stack gap="sm">
          {notes.map((note) => (
            <Card key={note.id} withBorder padding="md">
              <Group justify="space-between" align="flex-start" wrap="nowrap">
                <Stack gap={4}>
                  <Text style={{ whiteSpace: "pre-wrap" }}>{note.body}</Text>
                  <Text size="xs" c="dimmed">
                    {note.createdAt}
                  </Text>
                </Stack>
                {/* フォームを使わないサーバー通信なので ActionButton を使う */}
                <ActionButton
                  variant="subtle"
                  color="red"
                  size="xs"
                  action={async () => {
                    const result = await action("/dashboard?delete", { data: { id: note.id } });
                    setActionError(result.ok ? null : result.error.message);
                  }}
                >
                  削除
                </ActionButton>
              </Group>
            </Card>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
