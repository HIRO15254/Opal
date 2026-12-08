import { defineEnv, string } from "void/env";

// 本番の値は `pnpm exec void secret put <NAME>`、ローカルの値は .env に書く。
// optional にしているのは Void 1.13.1 の不具合の回避。必須（string()）にすると、`vp dev` で
// 「Worker var AUTH_GOOGLE_CLIENT_ID conflicts with a Cloudflare binding of the same name.」
// になって起動しない（必須キーが secret バインディングになり、.env の値も var として入るため）。
// 代わりに本番に値が無いと deploy 前に止まる保護は無くなるので、値は必ず secret put しておくこと。
// 値が無いと Better Auth が全リクエストで例外を出す。
export default defineEnv({
  // Google ログイン（void.config.ts の auth.providers の "google"）
  AUTH_GOOGLE_CLIENT_ID: string().optional(),
  AUTH_GOOGLE_CLIENT_SECRET: string().optional(),
  // Claude Console の API キー。ボードのレビューに使う
  ANTHROPIC_API_KEY: string().optional(),
  // 管理者のメールアドレス（カンマ区切り）。登録済みのアドレスだけを書く
  ADMIN_EMAILS: string().optional(),
});
