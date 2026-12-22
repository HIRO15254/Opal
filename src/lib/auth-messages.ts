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
      return "このメールアドレスのアカウントが既にあります。パスワードでログインしてから、設定でGoogleを連携してください。";
    case "email_does_not_match":
      return "Opalのアカウントと同じメールアドレスのGoogleアカウントを使ってください。";
    case "account_already_linked_to_different_user":
      return "このGoogleアカウントは、別のOpalアカウントに連携されています。";
    default:
      return `Googleでログインできませんでした（${code}）`;
  }
}

/** Better Auth のクライアントが返すエラーを文言にする。知らないコードは `fallback` に添えて出す。 */
export function authErrorMessage(
  error: { code?: string; message?: string },
  fallback: string,
): string {
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "メールアドレスかパスワードが違います。";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "このメールアドレスのアカウントが既にあります。ログインしてください。";
    case "INVALID_EMAIL":
      return "メールアドレスの形式が正しくありません。";
    case "PASSWORD_TOO_SHORT":
      return `パスワードは${MIN_PASSWORD_LENGTH}文字以上にしてください。`;
    default:
      return error.message ? `${fallback}（${error.message}）` : fallback;
  }
}
