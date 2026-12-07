import { Alert, Button, Card, CopyButton, Group, Stack, Text, TextInput } from "@mantine/core";
import { action, useRouter } from "@void/react";
import { useActionState, useState } from "react";
import { fetch, FetchError } from "void/client";
import { TOKEN_NAME_MAX } from "../lib/api-token";
import { formString } from "../lib/form-data";
import { ActionButton } from "./ActionButton";
import { SubmitButton } from "./SubmitButton";

type Token = {
  id: number;
  name: string;
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
};

type State = { error: string | null; created: { name: string; token: string } | null };

/** Settings card: create and revoke the tokens the Funbridge History Exporter uses. */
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
        return {
          error: error instanceof FetchError ? error.message : "Could not create the token",
          created: null,
        };
      }
    },
    { error: null, created: null },
  );

  return (
    <Card withBorder padding="md">
      <Stack gap="sm">
        <Stack gap={2}>
          <Text fw={600}>API tokens</Text>
          <Text fz="sm" c="dimmed">
            Paste a token into the Funbridge History Exporter&apos;s settings to send tournaments to
            Opal as they are exported.
          </Text>
        </Stack>

        {(state.error ?? revokeError) && (
          <Alert color="red" variant="light">
            {state.error ?? revokeError}
          </Alert>
        )}
        {state.created && (
          <Alert color="green" variant="light" title={`Token "${state.created.name}" created`}>
            <Stack gap="xs">
              <Text fz="sm">Copy it now. It is not shown again.</Text>
              <Group gap="xs" wrap="nowrap">
                <Text ff="monospace" fz="xs" style={{ wordBreak: "break-all" }}>
                  {state.created.token}
                </Text>
                <CopyButton value={state.created.token}>
                  {({ copied, copy }) => (
                    <Button size="xs" variant="light" onClick={copy}>
                      {copied ? "Copied" : "Copy"}
                    </Button>
                  )}
                </CopyButton>
              </Group>
            </Stack>
          </Alert>
        )}

        {tokens.map((t) => (
          <Group key={t.id} justify="space-between" wrap="nowrap">
            <Stack gap={0}>
              <Text fz="sm" fw={500}>
                {t.name}{" "}
                <Text span ff="monospace" fz="xs" c="dimmed">
                  …{t.hint}
                </Text>
              </Text>
              {/* Stored as UTC "YYYY-MM-DD HH:MM:SS"; the date part renders the same on server and browser. */}
              <Text fz="xs" c="dimmed">
                Created {t.createdAt.slice(0, 10)} ·{" "}
                {t.lastUsedAt ? `last used ${t.lastUsedAt.slice(0, 10)}` : "never used"}
              </Text>
            </Stack>
            <ActionButton
              size="xs"
              variant="default"
              color="red"
              action={async () => {
                // action() returns 4xx as { ok: false } instead of throwing.
                const res = await action("/settings?revokeToken", { data: { id: t.id } });
                setRevokeError(res.ok ? null : res.error.message);
              }}
            >
              Revoke
            </ActionButton>
          </Group>
        ))}

        <form action={create}>
          <Group align="flex-end" wrap="nowrap">
            <TextInput
              name="name"
              label="New token name"
              placeholder="Chrome on my laptop"
              required
              maxLength={TOKEN_NAME_MAX}
              style={{ flex: 1 }}
            />
            <SubmitButton>Create</SubmitButton>
          </Group>
        </form>
      </Stack>
    </Card>
  );
}
