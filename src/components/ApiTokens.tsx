import { Alert, Button, Code, CopyButton, Group, Stack, Text, TextInput } from "@mantine/core";
import { action, useRouter } from "@void/react";
import { useActionState, useState } from "react";
import { fetch } from "void/client";
import { TOKEN_NAME_MAX } from "../lib/api-token";
import { errorText } from "../lib/fetch-error";
import { formString } from "../lib/form-data";
import { ActionButton } from "./ActionButton";
import { SubmitButton } from "./SubmitButton";
import { Block } from "./ui";

type Token = {
  id: number;
  name: string;
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
};

type State = { error: string | null; created: { name: string; token: string } | null };

/** Creates and revokes the tokens the Funbridge History Exporter sends boards with. */
export function ApiTokens({ tokens }: { tokens: Array<Token> }) {
  const router = useRouter();
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [state, create] = useActionState(
    async (_prev: State, formData: FormData): Promise<State> => {
      const name = formString(formData, "name");
      try {
        const { token } = await fetch("/api/tokens", { method: "POST", body: { name } });
        // Inside a form action (Transition), so resolveOn: "data" is required.
        await router.refresh({ resolveOn: "data" });
        return { error: null, created: { name, token } };
      } catch (error) {
        return { error: errorText(error), created: null };
      }
    },
    { error: null, created: null },
  );

  return (
    <Block
      title="拡張機能から送る"
      note="トークンをFunbridge History Exporterの設定に貼ると、打ったボードが直接届きます。"
    >
      <Stack>
        {(state.error ?? revokeError) && <Alert color="red">{state.error ?? revokeError}</Alert>}
        {state.created && (
          <Alert color="green" title={`「${state.created.name}」を作りました`}>
            <Stack gap="xs" align="flex-start">
              表示は今だけです。コピーしてください。
              <Code style={{ wordBreak: "break-all" }}>{state.created.token}</Code>
              <CopyButton value={state.created.token}>
                {({ copied, copy }) => (
                  <Button size="xs" onClick={copy}>
                    {copied ? "コピーしました" : "コピー"}
                  </Button>
                )}
              </CopyButton>
            </Stack>
          </Alert>
        )}
        {tokens.map((t) => (
          <Group key={t.id} justify="space-between" wrap="nowrap">
            <div>
              <Text fz="sm" fw={600}>
                {t.name}
              </Text>
              {/* Stored as UTC "YYYY-MM-DD HH:MM:SS"; the date part renders the same on server and browser. */}
              <Text fz="xs" c="dimmed">
                …{t.hint}・{t.createdAt.slice(0, 10)} に作成・
                {t.lastUsedAt ? `最後の使用 ${t.lastUsedAt.slice(0, 10)}` : "未使用"}
              </Text>
            </div>
            <ActionButton
              size="xs"
              variant="default"
              action={async () => {
                // action() returns 4xx as { ok: false } instead of throwing.
                const res = await action("/settings?revokeToken", { data: { id: t.id } });
                setRevokeError(res.ok ? null : res.error.message);
              }}
            >
              取り消す
            </ActionButton>
          </Group>
        ))}
        <form action={create}>
          <Group align="flex-end" gap="xs" wrap="nowrap">
            <TextInput
              name="name"
              label="新しいトークンの名前"
              placeholder="ノートPCのChrome"
              required
              withAsterisk={false}
              maxLength={TOKEN_NAME_MAX}
              flex={1}
            />
            <SubmitButton variant="default">作る</SubmitButton>
          </Group>
        </form>
      </Stack>
    </Block>
  );
}
