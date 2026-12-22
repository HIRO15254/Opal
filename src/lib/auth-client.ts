// 画面から使う Better Auth のクライアント。void/client の `auth` にはプラグインのメソッドがないため、
// パスキー（auth.ts の passkey()）のクライアントを足して作り直している。画面からはこれだけを使う。
import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "void/client";

export const auth = createAuthClient({ basePath: "/api/auth", plugins: [passkeyClient()] });
