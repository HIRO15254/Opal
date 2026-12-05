import { defineConfig } from "void/config";

export default defineConfig({
  head: {
    titleTemplate: "%s | Void App",
    meta: [
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "description", content: "Vite+・Void・Cloudflare・Mantine 10 のアプリテンプレート" },
    ],
    link: [{ rel: "icon", type: "image/svg+xml", href: "/favicon.svg" }],
  },
  routing: {
    // リンクや router.visit の URL を型で検査する
    typedRoutes: true,
  },
  // メール + パスワード認証（Better Auth）。
  // GitHub ログインなどを足すときは providers に追加し、
  // AUTH_<PROVIDER>_CLIENT_ID / AUTH_<PROVIDER>_CLIENT_SECRET を設定する。
  auth: {
    providers: ["email"],
  },
  worker: {
    compatibility_date: "2026-03-24",
  },
});
