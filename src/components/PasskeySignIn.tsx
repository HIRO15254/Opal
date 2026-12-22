import { Alert } from "@mantine/core";
import { IconKey } from "@tabler/icons-react";
import { useRouter } from "@void/react";
import { useEffect, useState } from "react";
import { auth } from "../lib/auth-client";
import { authErrorMessage } from "../lib/auth-messages";
import { ActionButton } from "./ActionButton";

/**
 * パスキーでログインする（ログイン画面の下に置く）。ボタンを押すとブラウザがパスキーを選ばせる。
 * 対応するブラウザでは、autocomplete が "webauthn" で終わる入力欄の候補にも保存済みのパスキーが出る。
 * パスキーはログインしてから設定画面で登録する。
 */
export function PasskeySignIn() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  // 入力欄の候補（Conditional UI）。利用者が候補からパスキーを選んだときだけ結果が返る。
  // ボタンで始めた認証はこれを中断させるので、ここで返るエラーは表示しない。
  useEffect(() => {
    let live = true;
    void (async () => {
      if (
        typeof PublicKeyCredential === "undefined" ||
        !(await PublicKeyCredential.isConditionalMediationAvailable?.())
      ) {
        return;
      }
      const { error } = await auth.signIn.passkey({ autoFill: true });
      if (live && !error) {
        await router.visit("/");
      }
    })();
    return () => {
      live = false;
    };
  }, [router]);

  return (
    <>
      {error && <Alert color="red">{error}</Alert>}
      <ActionButton
        variant="default"
        fullWidth
        leftSection={<IconKey size={18} />}
        action={async () => {
          setError(null);
          const { error } = await auth.signIn.passkey();
          if (error) {
            setError(authErrorMessage(error, "パスキーでログインできませんでした"));
            return;
          }
          // ActionButton の Transition の中なので resolveOn: "data" が必要。
          await router.visit("/", { resolveOn: "data" });
        }}
      >
        パスキーでログイン
      </ActionButton>
    </>
  );
}
