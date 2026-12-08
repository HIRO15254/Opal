// 画面とサーバーの両方で使う認証まわりの定数と文言。DB や void/auth を import しないこと。

/** Better Auth の既定の最短パスワード長（emailAndPassword.minPasswordLength を変えたら合わせる）。 */
export const MIN_PASSWORD_LENGTH = 8;

/**
 * Google ログイン・連携に失敗したとき、Better Auth が `?error=<コード>` に付けるコードを文言にする。
 * コードは better-auth の OAUTH_CALLBACK_ERROR_CODES と、callback の "account not linked"。
 */
export function googleErrorMessage(code: string): string {
  switch (code) {
    case "account_not_linked":
      return "An account with this email already exists. Log in with your password, then link Google in Settings.";
    case "email_does_not_match":
      return "Use the Google account with the same email address as your Opal account.";
    case "account_already_linked_to_different_user":
      return "This Google account is already linked to another Opal account.";
    default:
      return `Google sign-in failed (${code})`;
  }
}
