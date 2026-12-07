import { Anchor, PasswordInput, Text, TextInput } from "@mantine/core";
import { Link, useRouter } from "@void/react";
import { useActionState } from "react";
import { auth } from "void/client";
import { AuthCard } from "../src/components/AuthCard";
import { GoogleSignInButton } from "../src/components/GoogleSignInButton";
import { SubmitButton } from "../src/components/SubmitButton";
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
        return { error: error.message ?? "Could not log in", email };
      }
      // Transition（フォームアクション）の中なので resolveOn: "data" が必要。
      // 省略すると、画面の反映がこの処理の終了を待ち、お互いに待ち合って止まる。
      await router.visit("/tournaments", { resolveOn: "data" });
      return { error: null, email };
    },
    { error: oauthError, email: "" },
  );

  return (
    <AuthCard
      title="Log in"
      action={submit}
      error={state.error}
      footer={
        <>
          <GoogleSignInButton label="Continue with Google" />
          <Text size="sm" mt="md" ta="center">
            No account yet?{" "}
            <Anchor component={Link} href="/signup">
              Sign up
            </Anchor>
          </Text>
        </>
      }
    >
      {/* 送信後にフォームはリセットされるので、メールアドレスは defaultValue で戻す */}
      <TextInput
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.email}
      />
      <PasswordInput name="password" label="Password" autoComplete="current-password" required />
      <SubmitButton fullWidth>Log in</SubmitButton>
    </AuthCard>
  );
}
