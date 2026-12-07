import { defineEnv, string } from "void/env";

// 本番の値は `pnpm exec void secret put <NAME>`、ローカルの値は .env に書く。
// 必須にしておくと、本番に値が無いまま `void deploy` しようとしたときに止まる。
export default defineEnv({
  // Google ログイン（void.config.ts の auth.providers の "google"）
  AUTH_GOOGLE_CLIENT_ID: string(),
  AUTH_GOOGLE_CLIENT_SECRET: string(),
});
