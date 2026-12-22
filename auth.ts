import { passkey } from "@better-auth/passkey";
import { defineAuth } from "void/auth";

// Better Auth の設定に足すもの。Void の既定（メール + パスワード、Google、baseURL など）はそのまま使う。
//
// パスキー: rpID と origin は既定どおり baseURL から決まる。Void は baseURL をリクエストの origin にするので、
// `pnpm dev` では localhost、本番では opal.hiro15254.com になる。片方で登録したパスキーはもう片方では使えない。
export default defineAuth(({ defaults }) => ({
  ...defaults,
  plugins: [passkey({ rpName: "Opal" })],
}));
