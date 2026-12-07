# Void App Template

VoidZero と Cloudflare の最新スタックで組んだ、認証つきのアプリテンプレートです。

- **ツールチェーン**: [Vite+](https://viteplus.dev)（`vp`）— Vite 8・Vitest 5・Oxlint・Oxfmt
- **フレームワーク**: [Void](https://void.cloud) — ファイルベースのページと API、SSR、Cloudflare へのデプロイ
- **UI**: React 19（React Compiler）+ [Mantine 10](https://alpha.mantine.dev)（alpha）
- **データ**: Cloudflare D1 + Drizzle（`void/db`）
- **認証**: Better Auth（`void/auth`、メール + パスワード、Google）

サンプルとして、ログインしたユーザーだけが使えるメモ帳（作成・削除）が入っています。

## 必要なもの

- Node.js 24.22 以上（または 26.12 以上）
- pnpm 12.26 以上（`devEngines` で指定。違う版だと自動で取得される）

## はじめかた

```sh
pnpm install          # postinstall で .void/ の型が生成される
pnpm db:migrate       # ローカルの D1 にテーブルを作る
pnpm dev              # http://localhost:5173
```

`/signup` でアカウントを作ると、`/dashboard` でメモを使えます。

インストールでは、公開から24時間たっていないパッケージを入れない設定にしています（`pnpm-workspace.yaml` の `minimumReleaseAge`）。
alpha として固定している Mantine だけは、この確認から外しています。

## よく使うコマンド

| コマンド                  | 内容                                          |
| ------------------------- | --------------------------------------------- |
| `pnpm dev`                | 開発サーバー                                  |
| `pnpm check` / `pnpm fix` | lint とフォーマットの確認 / 自動修正          |
| `pnpm typecheck`          | 型チェック                                    |
| `pnpm test`               | テスト                                        |
| `pnpm build`              | 本番ビルド                                    |
| `pnpm db:generate`        | スキーマの変更から SQL マイグレーションを生成 |
| `pnpm db:migrate`         | ローカルの D1 にマイグレーションを適用        |

## ディレクトリ構成

```
pages/            画面（*.tsx）と、その loader・action（*.server.ts）
  layout.tsx      全ページ共通のレイアウト（MantineProvider、ヘッダー）
  index.tsx       トップページ
  login.tsx       ログイン
  signup.tsx      新規登録
  dashboard.tsx   メモ（ログイン必須）
routes/api/       API（health.ts は疎通確認用）
middleware/       配色スクリプトの差し込み、ログインユーザーの共有
db/               スキーマとマイグレーション
src/components/   SubmitButton・ActionButton など
src/lib/          共有の関数と定数
tests/            テスト
```

## Cloudflare へのデプロイ

1. Cloudflare につなぐ

   ```sh
   pnpm exec void connect --platform cloudflare
   ```

   `void.config.ts` に `cloudflare.account_id` が書き込まれるので、コミットします。

2. 手元から一度デプロイする

   ```sh
   pnpm deploy
   ```

   D1 の作成、マイグレーションの適用、認証用の `BETTER_AUTH_SECRET` の作成まで自動で行われます。
   `void.lock.json` が作られたらコミットします。

3. GitHub Actions からデプロイする（任意）
   - リポジトリの Secrets に `CLOUDFLARE_API_TOKEN` を登録する
   - リポジトリの Variables に `CLOUDFLARE_DEPLOY` = `true` を登録する

   以降は main への push でチェック・テストのあとにデプロイされます（`.github/workflows/void-deploy.yml`）。
   `CLOUDFLARE_DEPLOY` を設定するまで、デプロイのジョブはスキップされます。

## 開発するときの注意

このスタックには、知らないとハマる点がいくつかあります。詳しくは [AGENTS.md](./AGENTS.md) にまとめています。特に次の点に注意してください。

- ページのコンポーネント（`pages/*.tsx`）から `void/db` や `db/schema.ts` を import しない
- フォームアクションなど Transition の中で `router.visit()` を待つときは `{ resolveOn: "data" }` を付ける
- 配色や画面幅で描画内容を分岐しない（CSS で切り替える）
- フォーム以外のサーバー通信には `ActionButton`、フォームの送信には `SubmitButton` を使う
- 一部の Mantine の hook（`useFetch` など）は lint で禁止している

## ライセンス

MIT
