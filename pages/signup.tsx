import { Anchor, PasswordInput, Text, TextInput } from "@mantine/core";
import { Link, useRouter } from "@void/react";
import { useActionState } from "react";
import { auth } from "../src/lib/auth-client";
import { Entry } from "../src/components/Entry";
import { GoogleSignInButton } from "../src/components/GoogleSignInButton";
import { SubmitButton } from "../src/components/SubmitButton";
import { authErrorMessage, MIN_PASSWORD_LENGTH } from "../src/lib/auth-messages";
import { formString } from "../src/lib/form-data";

type State = { error: string | null; name: string; email: string };

export default function SignupPage() {
  const router = useRouter();

  // 入力欄は非制御（ログイン画面と同じ理由）。
  const [state, submit] = useActionState(
    async (_prev: State, formData: FormData): Promise<State> => {
      const name = formString(formData, "name");
      const email = formString(formData, "email");
      const { error } = await auth.signUp.email({
        name,
        email,
        password: formString(formData, "password"),
      });
      if (error) {
        return { error: authErrorMessage(error, "アカウントを作れませんでした"), name, email };
      }
      // Transition の中なので resolveOn: "data" が必要（login.tsx を参照）。
      await router.visit("/", { resolveOn: "data" });
      return { error: null, name, email };
    },
    { error: null, name: "", email: "" },
  );

  return (
    <Entry
      title="アカウントを作る"
      action={submit}
      error={state.error}
      other={
        <>
          <GoogleSignInButton label="Googleで作る" />
          <Text fz="sm" c="dimmed" ta="center" mt="xs">
            アカウントをお持ちの方は{" "}
            <Anchor component={Link} href="/login" fz="sm">
              ログイン
            </Anchor>
          </Text>
        </>
      }
    >
      <TextInput name="name" label="名前" autoComplete="name" required defaultValue={state.name} />
      <TextInput
        name="email"
        label="メールアドレス"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.email}
      />
      <PasswordInput
        name="password"
        label="パスワード"
        description={`${MIN_PASSWORD_LENGTH}文字以上`}
        autoComplete="new-password"
        required
        minLength={MIN_PASSWORD_LENGTH}
      />
      <SubmitButton fullWidth>アカウントを作る</SubmitButton>
    </Entry>
  );
}
