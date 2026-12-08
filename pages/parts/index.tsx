import {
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

export default function PartsPage({ mine, shared, viewer, defaults }: Props) {
  return (
    <Stack gap="sm" p="md" pt={4} maw={720} mx="auto">
      <PageHeader title="Parts" back="/views" />
      <Text fz="sm" c="dimmed">
        パーツは、ビューや他のパーツから部品として使える組み合わせです。
      </Text>
      {mine.length === 0 && shared.length === 0 && (
        <Text c="dimmed" fz="sm">
          パーツはまだありません
        </Text>
      )}
      {mine.length > 0 && <PartList label="自分のパーツ" docs={mine} own />}
      {shared.length > 0 && <PartList label="公開されているパーツ" docs={shared} own={false} />}
      {viewer.generate && defaults && (
        <CreatePart web={viewer.web} admin={viewer.admin} defaults={defaults} />
      )}
    </Stack>
  );
}

function PartList({ label, docs, own }: { label: string; docs: Array<Doc>; own: boolean }) {
  return (
    <Stack gap={8}>
      <Text fz="xs" fw={600} c="dimmed" mt={6}>
        {label}
      </Text>
      {docs.map((d) => (
        <Card
          key={d.id}
          component={Link}
          href={routeUrl("/parts/[id]", { params: { id: String(d.id) } })}
          withBorder
          padding="sm"
        >
          <Group justify="space-between" wrap="nowrap">
            <Stack gap={0} miw={0}>
              <Text fw={600} ff="monospace" truncate>
                {d.title}
              </Text>
              <Text fz="xs" c="dimmed" lineClamp={2}>
                {d.description}
              </Text>
            </Stack>
            {own && d.visibility === "private" && (
              <Badge variant="light" color="gray" style={{ flexShrink: 0 }}>
                非公開
              </Badge>
            )}
            {!own && (
              <Text fz="xs" c="dimmed" style={{ flexShrink: 0 }}>
                {d.ownerName}
              </Text>
            )}
          </Group>
        </Card>
      ))}
    </Stack>
  );
}

function CreatePart({
  web,
  admin,
  defaults,
}: {
  web: boolean;
  admin: boolean;
  defaults: NonNullable<Props["defaults"]>;
}) {
  const [error, create] = useActionState(async (_prev: string | null, formData: FormData) => {
    const res = await action("/parts?create", {
      data: {
        name: formString(formData, "name"),
        description: formString(formData, "description"),
        prompt: formString(formData, "prompt"),
        visibility: formData.get("public") === "on" ? "public" : "private",
        ...readModelFields(formData),
      },
    });
    // On success the action redirects to the new part.
    return res.ok ? null : res.error.message;
  }, null);

  return (
    <Card withBorder padding="md" mt="md">
      <form action={create}>
        <Stack gap="sm">
          <Text fw={600}>パーツを作る</Text>
          <TextInput
            name="name"
            label="名前"
            description="英字の大文字で始まる英数字（例: ScoreCard）。後から変更できません"
            required
            maxLength={40}
          />
          <TextInput name="description" label="説明" required maxLength={200} />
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
