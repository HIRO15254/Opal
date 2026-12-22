import { Anchor, PasswordInput, Text, TextInput } from "@mantine/core";
import { Link, useRouter } from "@void/react";
import { useActionState } from "react";
import { Entry } from "../src/components/Entry";
import { GoogleSignInButton } from "../src/components/GoogleSignInButton";
import { PasskeySignIn } from "../src/components/PasskeySignIn";
import { SubmitButton } from "../src/components/SubmitButton";
import { auth } from "../src/lib/auth-client";
import { authErrorMessage } from "../src/lib/auth-messages";
import { formString } from "../src/lib/form-data";
import type { Props } from "./login.server";

type State = { error: string | null; email: string };

export default function LoginPage({ oauthError }: Props) {
  const router = useRouter();

  // React のフォームアクション。送信中の表示は SubmitButton が useFormStatus で受け取る。
  // 入力欄は value を持たない（非制御）。ハイドレーション前に入力された値も消えない。
  const [state, submit] = useActionState(
    async (_prev: State, formData: FormData): Promise<State> => {
      const email = formString(formData, "email");
      const { error } = await auth.signIn.email({
        email,
        password: formString(formData, "password"),
      });
      if (error) {
        return { error: authErrorMessage(error, "ログインできませんでした"), email };
      }
      // Transition（フォームアクション）の中なので resolveOn: "data" が必要。
      // 省略すると、画面の反映がこの処理の終了を待ち、お互いに待ち合って止まる。
      await router.visit("/", { resolveOn: "data" });
      return { error: null, email };
    },
    { error: oauthError, email: "" },
  );

  return (
    <Entry
      title="ログイン"
      action={submit}
      error={state.error}
      other={
        <>
          <GoogleSignInButton label="Googleでログイン" />
          <PasskeySignIn />
          <Text fz="sm" c="dimmed" ta="center" mt="xs">
            はじめての方は{" "}
            <Anchor component={Link} href="/signup" fz="sm">
              アカウントを作る
            </Anchor>
          </Text>
        </>
      }
    >
      {/* 送信後にフォームはリセットされるので、メールアドレスは defaultValue で戻す。
          autocomplete の webauthn は、保存済みのパスキーを入力候補に出すため（PasskeySignIn）。 */}
      <TextInput
        name="email"
        label="メールアドレス"
        type="email"
        autoComplete="email webauthn"
        required
        defaultValue={state.email}
      />
      <PasswordInput name="password" label="パスワード" autoComplete="current-password" required />
      <SubmitButton fullWidth>ログイン</SubmitButton>
    </Entry>
  );
}
