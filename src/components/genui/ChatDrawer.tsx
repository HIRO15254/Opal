import {
  Alert,
  Anchor,
  Badge,
  Checkbox,
  Divider,
  Drawer,
  Group,
  NativeSelect,
  Progress,
  Stack,
  Text,
  Textarea,
} from "@mantine/core";
import { Link } from "@void/react";
import type { ReactNode } from "react";
import { useActionState, useState } from "react";
import type { ChatInfo } from "../../lib/genui/edit";
import type { Effort, ModelId } from "../../lib/genui/models";
import {
  DEFAULT_EFFORT,
  DEFAULT_MODEL,
  EFFORTS,
  MODELS,
  PROMPT_MAX,
  modelLabel,
  usdText,
} from "../../lib/genui/models";
import { formString } from "../../lib/form-data";
import { ActionButton } from "../ActionButton";
import { SubmitButton } from "../SubmitButton";

export interface ChatRequest {
  prompt: string;
  model: ModelId;
  effort: Effort;
  web: boolean;
}

/** Model and effort options shared by the chat and the create forms. */
export function ModelFields({
  model,
  effort,
  web,
}: {
  model: ModelId;
  effort: Effort;
  web: boolean;
}) {
  return (
    <>
      <Group grow align="flex-start">
        <NativeSelect
          name="model"
          label="モデル"
          defaultValue={model}
          data={MODELS.map((m) => ({
            value: m.id,
            label: `${m.label}（入力 $${m.price.input} / 出力 $${m.price.output} / 1M トークン）`,
          }))}
        />
        <NativeSelect name="effort" label="effort" data={[...EFFORTS]} defaultValue={effort} />
      </Group>
      {web && (
        <Checkbox name="web" label="Web を使う（検索 1回 $0.01 + 取得したページのトークン代）" />
      )}
    </>
  );
}

/** Reads ModelFields' values. */
export function readModelFields(formData: FormData): Omit<ChatRequest, "prompt"> {
  const model = MODELS.find((m) => m.id === formString(formData, "model"))?.id ?? DEFAULT_MODEL;
  const effort = EFFORTS.find((e) => e === formString(formData, "effort")) ?? DEFAULT_EFFORT;
  return { model, effort, web: formData.get("web") === "on" };
}

export function ChatDrawer({
  title,
  chat,
  opened,
  onClose,
  onSubmit,
  onRestore,
  children,
}: {
  title: string;
  chat: ChatInfo | null;
  opened: boolean;
  onClose: () => void;
  /** Resolves to an error message, or null on success. */
  onSubmit: (d: ChatRequest) => Promise<string | null>;
  onRestore: (versionId: number) => Promise<string | null>;
  children?: ReactNode;
}) {
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [error, submit] = useActionState(
    async (_prev: string | null, formData: FormData) =>
      onSubmit({ prompt: formString(formData, "prompt"), ...readModelFields(formData) }),
    null,
  );

  return (
    <Drawer position="right" size="md" opened={opened} onClose={onClose} title={`編集: ${title}`}>
      <Stack gap="md">
        {chat && (
          <>
            <Usage usage={chat.usage} />
            <form action={submit}>
              <Stack gap="sm">
                <Textarea
                  name="prompt"
                  label="指示"
                  required
                  maxLength={PROMPT_MAX}
                  autosize
                  minRows={3}
                />
                <ModelFields
                  model={chat.defaults.model}
                  effort={chat.defaults.effort}
                  web={chat.web}
                />
                <Text fz="xs" c="dimmed">
                  AI への指示: {chat.hasInstructions ? "設定あり" : "なし"} ·{" "}
                  <Anchor component={Link} href="/settings" fz="xs">
                    Settings で変更
                  </Anchor>
                </Text>
                {error && (
                  <Alert color="red" variant="light" style={{ whiteSpace: "pre-wrap" }}>
                    {error}
                  </Alert>
                )}
                <Group justify="flex-end">
                  <SubmitButton>送信</SubmitButton>
                </Group>
              </Stack>
            </form>
            <Divider label="履歴" labelPosition="left" />
            {restoreError && (
              <Alert color="red" variant="light" style={{ whiteSpace: "pre-wrap" }}>
                {restoreError}
              </Alert>
            )}
            <Stack gap="sm">
              {chat.versions.map((v, i) => (
                <Stack key={v.id} gap={4}>
                  <Group justify="space-between" wrap="nowrap" align="flex-start">
                    <Text fz="sm" lineClamp={3} style={{ whiteSpace: "pre-wrap" }}>
                      {v.note}
                    </Text>
                    {i === 0 ? (
                      <Badge variant="light" style={{ flexShrink: 0 }}>
                        現在
                      </Badge>
                    ) : (
                      <ActionButton
                        size="xs"
                        variant="default"
                        style={{ flexShrink: 0 }}
                        action={async () => {
                          setRestoreError(await onRestore(v.id));
                        }}
                      >
                        この版に戻す
                      </ActionButton>
                    )}
                  </Group>
                  {/* UTC "YYYY-MM-DD HH:MM" renders the same on server and browser. */}
                  <Text fz="xs" c="dimmed">
                    {[
                      v.createdAt.slice(0, 16),
                      v.model && modelLabel(v.model),
                      v.costUsd !== null && usdText(v.costUsd),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                  {v.sources && v.sources.length > 0 && (
                    <Stack gap={0}>
                      <Text fz="xs" c="dimmed">
                        Web で参照したページ
                      </Text>
                      {v.sources.slice(0, 5).map((s) => (
                        <Anchor
                          key={s.url}
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          fz="xs"
                          lineClamp={1}
                        >
                          {s.title}
                        </Anchor>
                      ))}
                    </Stack>
                  )}
                </Stack>
              ))}
            </Stack>
            <Divider />
          </>
        )}
        {children}
      </Stack>
    </Drawer>
  );
}

function Usage({ usage }: { usage: ChatInfo["usage"] }) {
  const pct = Math.min(100, (usage.monthCost / usage.budget) * 100);
  const last = usage.last;
  return (
    <Stack gap={4}>
      <Text fz="sm">
        今月 {usdText(usage.monthCost)} / {usdText(usage.budget)}（{usage.monthCount} 回）
      </Text>
      <Progress value={pct} color={pct >= 80 ? "red" : "blue"} size="sm" />
      {last && (
        <Text fz="xs" c="dimmed">
          前回: {modelLabel(last.model)} · effort {last.effort} · 入力 {last.input} / キャッシュ読込{" "}
          {last.cacheRead} / キャッシュ書込 {last.cacheWrite} / 出力 {last.output} トークン · Web
          検索 {last.webSearches} 回 · {usdText(last.costUsd)}
        </Text>
      )}
      {last && !last.ok && last.error && (
        <Text fz="xs" c="red" lineClamp={3}>
          {last.error}
        </Text>
      )}
    </Stack>
  );
}
