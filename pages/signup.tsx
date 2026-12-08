import { Anchor, PasswordInput, Text, TextInput } from "@mantine/core";
import { Link, useRouter } from "@void/react";
import { useActionState } from "react";
import { auth } from "void/client";
import { AuthCard } from "../src/components/AuthCard";
import { GoogleSignInButton } from "../src/components/GoogleSignInButton";
import { SubmitButton } from "../src/components/SubmitButton";
import { MIN_PASSWORD_LENGTH } from "../src/lib/auth-messages";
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
        return { error: error.message ?? "Could not sign up", name, email };
      }
      // Transition の中なので resolveOn: "data" が必要（login.tsx を参照）。
      await router.visit("/tournaments", { resolveOn: "data" });
      return { error: null, name, email };
    },
    { error: null, name: "", email: "" },
  );

  return (
    <AuthCard
      title="Sign up"
      action={submit}
      error={state.error}
      footer={
        <>
          <GoogleSignInButton label="Sign up with Google" />
          <Text size="sm" mt="md" ta="center">
            Already have an account?{" "}
            <Anchor component={Link} href="/login">
              Log in
            </Anchor>
          </Text>
        </>
      }
    >
      <TextInput name="name" label="Name" autoComplete="name" required defaultValue={state.name} />
      <TextInput
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.email}
      />
      <PasswordInput
        name="password"
        label="Password"
        description={`At least ${MIN_PASSWORD_LENGTH} characters`}
        autoComplete="new-password"
        required
        minLength={MIN_PASSWORD_LENGTH}
      />
      <SubmitButton fullWidth>Sign up</SubmitButton>
    </AuthCard>
  );
}
