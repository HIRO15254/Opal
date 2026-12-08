import { Alert, Badge, Card, Group, PasswordInput, Stack, Text } from "@mantine/core";
import { action, useRouter } from "@void/react";
import { useActionState, useState } from "react";
import { auth } from "void/client";
import { MIN_PASSWORD_LENGTH } from "../lib/auth-messages";
import { formString } from "../lib/form-data";
import { ActionButton } from "./ActionButton";
import { SubmitButton } from "./SubmitButton";

type Props = {
  methods: { password: boolean; google: boolean };
  /** Google 連携から戻ったときのエラー（/settings?error=...）。 */
  linkError: string | null;
};

/** Settings card: link Google to a password account, or add a password to a Google account. */
export function SignInMethods({ methods, linkError }: Props) {
  const router = useRouter();
  const [googleError, setGoogleError] = useState<string | null>(linkError);
  const [passwordError, setPassword] = useActionState(
    async (_prev: string | null, formData: FormData): Promise<string | null> => {
      // action() returns 4xx as { ok: false } instead of throwing.
      const res = await action("/settings?setPassword", {
        data: { password: formString(formData, "password") },
      });
      if (!res.ok) {
        return res.error.message;
      }
      // Inside a form action (Transition), so resolveOn: "data" is required.
      await router.refresh({ resolveOn: "data" });
      return null;
    },
    null,
  );

  return (
    <Card withBorder padding="md">
      <Stack gap="sm">
        <Text fw={600}>Sign-in methods</Text>

        <Stack gap="xs">
          <Group justify="space-between" wrap="nowrap">
            <Text fz="sm">Email and password</Text>
            {methods.password && <Badge variant="light">Set</Badge>}
          </Group>
          {!methods.password && (
            <form action={setPassword}>
              <Stack gap="xs">
                {passwordError && (
                  <Alert color="red" variant="light">
                    {passwordError}
                  </Alert>
                )}
                <Group align="flex-end" wrap="nowrap">
                  <PasswordInput
                    name="password"
                    label="New password"
                    description={`At least ${MIN_PASSWORD_LENGTH} characters`}
                    autoComplete="new-password"
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    style={{ flex: 1 }}
                  />
                  <SubmitButton>Set</SubmitButton>
                </Group>
              </Stack>
            </form>
          )}
        </Stack>

        <Stack gap="xs">
          <Group justify="space-between" wrap="nowrap">
            <Text fz="sm">Google</Text>
            {methods.google ? (
              <Badge variant="light">Linked</Badge>
            ) : (
              <ActionButton
                size="xs"
                variant="default"
                action={async () => {
                  setGoogleError(null);
                  // 成功するとブラウザが Google へ移動し、連携後に /settings に戻る。
                  const { error } = await auth.linkSocial({
                    provider: "google",
                    callbackURL: "/settings",
                    errorCallbackURL: "/settings",
                  });
                  if (error) {
                    setGoogleError(error.message ?? "Could not start linking Google");
                  }
                }}
              >
                Link
              </ActionButton>
            )}
          </Group>
          {googleError && (
            <Alert color="red" variant="light">
              {googleError}
            </Alert>
          )}
        </Stack>
      </Stack>
    </Card>
  );
}
