import { Alert, Group, PasswordInput, Stack, Text } from "@mantine/core";
import type { ReactNode } from "react";
import { action, useRouter } from "@void/react";
import { useActionState, useState } from "react";
import { auth } from "../lib/auth-client";
import { authErrorMessage, MIN_PASSWORD_LENGTH } from "../lib/auth-messages";
import { formString } from "../lib/form-data";
import { ActionButton } from "./ActionButton";
import { SubmitButton } from "./SubmitButton";
import { Block } from "./ui";

type Props = {
  methods: { password: boolean; google: boolean };
  passkeys: Array<{ id: string; label: string; createdAt: string }>;
  /** Google 連携から戻ったときのエラー（/settings?error=...）。 */
  linkError: string | null;
};

function Row({ name, note, children }: { name: string; note?: string; children: ReactNode }) {
  return (
    <Group justify="space-between" wrap="nowrap" mih={34}>
      <div>
        <Text fz="sm" fw={600}>
          {name}
        </Text>
        {note && (
          <Text fz="xs" c="dimmed">
            {note}
          </Text>
        )}
      </div>
      {children}
    </Group>
  );
}

const Done = ({ children }: { children: string }) => (
  <Text fz="sm" c="dimmed">
    {children}
  </Text>
);

/** パスワードの設定、Google の連携、パスキーの追加と削除。 */
export function SignInMethods({ methods, passkeys, linkError }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(linkError);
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
    <Block title="ログイン方法">
      <Stack gap="sm">
        {(error ?? passwordError) && <Alert color="red">{error ?? passwordError}</Alert>}
        {methods.password ? (
          <Row name="メールとパスワード">
            <Done>設定済み</Done>
          </Row>
        ) : (
          <form action={setPassword}>
            <Group align="flex-end" gap="xs" wrap="nowrap">
              <PasswordInput
                name="password"
                label={`パスワードを設定（${MIN_PASSWORD_LENGTH}文字以上）`}
                autoComplete="new-password"
                required
                minLength={MIN_PASSWORD_LENGTH}
                withAsterisk={false}
                flex={1}
              />
              <SubmitButton variant="default">設定する</SubmitButton>
            </Group>
          </form>
        )}
        <Row name="Google">
          {methods.google ? (
            <Done>連携済み</Done>
          ) : (
            <ActionButton
              size="xs"
              variant="default"
              action={async () => {
                setError(null);
                // 成功するとブラウザが Google へ移動し、連携後に /settings に戻る。
                const { error: failed } = await auth.linkSocial({
                  provider: "google",
                  callbackURL: "/settings",
                  errorCallbackURL: "/settings",
                });
                if (failed) {
                  setError(authErrorMessage(failed, "Googleとの連携を始められませんでした"));
                }
              }}
            >
              連携する
            </ActionButton>
          )}
        </Row>
        {passkeys.map((p) => (
          <Row key={p.id} name={p.label} note={`パスキー・${p.createdAt} に登録`}>
            <ActionButton
              size="xs"
              variant="default"
              action={async () => {
                setError(null);
                const { error: failed } = await auth.passkey.deletePasskey({ id: p.id });
                if (failed) {
                  setError(authErrorMessage(failed, "パスキーを削除できませんでした"));
                  return;
                }
                await router.refresh({ resolveOn: "data" });
              }}
            >
              削除する
            </ActionButton>
          </Row>
        ))}
        <Row name={passkeys.length > 0 ? "別のパスキー" : "パスキー"}>
          <ActionButton
            size="xs"
            variant="default"
            action={async () => {
              setError(null);
              const { error: failed } = await auth.passkey.addPasskey();
              if (failed) {
                setError(authErrorMessage(failed, "パスキーを登録できませんでした"));
                return;
              }
              // Inside ActionButton's Transition, so resolveOn: "data" is required.
              await router.refresh({ resolveOn: "data" });
            }}
          >
            登録する
          </ActionButton>
        </Row>
      </Stack>
    </Block>
  );
}
