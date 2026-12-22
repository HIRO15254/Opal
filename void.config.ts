import { defineConfig } from "void/config";

export default defineConfig({
  head: {
    titleTemplate: "%s | Opal",
    meta: [
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "description", content: "Opal: review your Funbridge tournaments" },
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
    providers: ["email", "google"],
  },
  worker: {
    compatibility_date: "2026-03-24",
    // ボードの評価（queues/boards.ts）は1回に最長5分の CPU を使う。Workers の有料プランが必要。
    limits: { cpu_ms: 300_000 },
  },
  cloudflare: {
    name: "opal",
    routes: [{ pattern: "opal.hiro15254.com", custom_domain: true }],
    // 公開は opal.hiro15254.com だけ。明示しないと、Cloudflare 側の現在値を引き継ぐ必要があり
    // secret put の後の deploy が "dashboard-managed routes or visibility" で止まる。
    workers_dev: false,
    preview_urls: false,
  },
});
