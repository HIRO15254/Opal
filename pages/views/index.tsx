import {
  ActionIcon,
  Alert,
  Badge,
  Card,
  Checkbox,
  Group,
  Stack,
  Text,
  TextInput,
  Textarea,
} from "@mantine/core";
import { IconPuzzle } from "@tabler/icons-react";
import { action, Link } from "@void/react";
import { useActionState } from "react";
import { routeUrl } from "void/routes";
import { ModelFields, readModelFields } from "../../src/components/genui/ChatDrawer";
import { SubmitButton } from "../../src/components/SubmitButton";
import { PageHeader } from "../../src/components/ui";
import { formString } from "../../src/lib/form-data";
import { PROMPT_MAX } from "../../src/lib/genui/models";
import type { Props } from "./index.server";

type Doc = Props["mine"][number];

export default function ViewsPage({ mine, shared, viewer, defaults }: Props) {
  return (
    <Stack gap="sm" p="md" pt={4} maw={720} mx="auto">
      <PageHeader
        title="Views"
        right={
          viewer.generate && (
            <ActionIcon
              component={Link}
              href="/parts"
              variant="subtle"
              color="gray"
              size="lg"
              aria-label="パーツ"
            >
              <IconPuzzle size={20} />
            </ActionIcon>
          )
        }
      />
      {mine.length === 0 && shared.length === 0 && (
        <Text c="dimmed" fz="sm">
          ビューはまだありません
        </Text>
      )}
      {mine.length > 0 && <DocList label="自分のビュー" docs={mine} own />}
      {shared.length > 0 && <DocList label="公開されているビュー" docs={shared} own={false} />}
      {viewer.generate && defaults && (
        <CreateView web={viewer.web} admin={viewer.admin} defaults={defaults} />
      )}
    </Stack>
  );
}

function DocList({ label, docs, own }: { label: string; docs: Array<Doc>; own: boolean }) {
  return (
    <Stack gap={8}>
      <Text fz="xs" fw={600} c="dimmed" mt={6}>
        {label}
      </Text>
      {docs.map((d) => (
        <Card
          key={d.id}
          component={Link}
          href={routeUrl("/views/[id]", { params: { id: String(d.id) } })}
          withBorder
          padding="sm"
        >
          <Group justify="space-between" wrap="nowrap">
            <Text fw={600} truncate>
              {d.title}
            </Text>
            <Group gap={6} wrap="nowrap">
              {own && d.visibility === "private" && (
                <Badge variant="light" color="gray">
                  非公開
                </Badge>
              )}
              {!own && (
                <Text fz="xs" c="dimmed">
                  {d.ownerName}
                </Text>
              )}
              <Text fz="xs" c="dimmed">
                {d.updatedAt.slice(0, 10)}
              </Text>
            </Group>
          </Group>
        </Card>
      ))}
    </Stack>
  );
}

function CreateView({
  web,
  admin,
  defaults,
}: {
  web: boolean;
  admin: boolean;
  defaults: NonNullable<Props["defaults"]>;
}) {
  const [error, create] = useActionState(async (_prev: string | null, formData: FormData) => {
    const res = await action("/views?create", {
      data: {
        title: formString(formData, "title"),
        prompt: formString(formData, "prompt"),
        visibility: formData.get("public") === "on" ? "public" : "private",
        ...readModelFields(formData),
      },
    });
    // On success the action redirects to the new view.
    return res.ok ? null : res.error.message;
  }, null);

  return (
    <Card withBorder padding="md" mt="md">
      <form action={create}>
        <Stack gap="sm">
          <Text fw={600}>ビューを作る</Text>
          <TextInput name="title" label="題名" required maxLength={60} />
          <Textarea
            name="prompt"
            label="最初の指示（任意）"
            maxLength={PROMPT_MAX}
            autosize
            minRows={3}
          />
          <ModelFields model={defaults.model} effort={defaults.effort} web={web} />
          <Checkbox name="public" label="全員に公開する" defaultChecked={admin} />
          {error && (
            <Alert color="red" variant="light" style={{ whiteSpace: "pre-wrap" }}>
              {error}
            </Alert>
          )}
          <Group justify="flex-end">
            <SubmitButton>作成</SubmitButton>
          </Group>
        </Stack>
      </form>
    </Card>
  );
}
