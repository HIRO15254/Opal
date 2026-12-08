<!--injected-by-void-v1.13.1-->

## Void

- This project uses [Void](https://void.cloud), a full-stack Vite framework for Cloudflare Workers with file-based API routing, server-rendered pages, and typed backend services.
- Use Void's CLI and typed APIs. Before working with Void, read the relevant Markdown docs in `node_modules/void/docs/`; start with `guide/quickstart.md` for setup and `reference/cli.md` for commands.

<!--/injected-by-void-->

# このリポジトリで作業するエージェント向けガイド

人間の開発者もこのファイルを正として扱う。README.md は概要、ここは守るべきルールと落とし穴。

## スタック

- 実行環境: Node.js 24.22 以上（または 26.12 以上）、pnpm 12（`devEngines` と CI の `pnpm/action-setup` の version を揃える）
- ツールチェーン: Vite+（`vp`）。Vite 8・Vitest 5・Oxlint・Oxfmt を同梱
- フレームワーク: Void（`void` / `@void/react`）。ページは SSR、デプロイ先は Cloudflare Workers
- UI: React 19（React Compiler 有効）、Mantine 10（`10.0.0-alpha.0` に固定）
- データ: `void/db`（Drizzle）+ D1、入力検証は `void/drizzle-zod`
- 認証: `void/auth`（Better Auth、メール + パスワードと Google。Google には `AUTH_GOOGLE_CLIENT_ID` / `AUTH_GOOGLE_CLIENT_SECRET` が必要。
  `env.ts` では Void 1.13.1 の不具合（必須にすると `vp dev` が起動しない）を避けるため optional にしている）

## コマンド

| コマンド           | 内容                                                             |
| ------------------ | ---------------------------------------------------------------- |
| `pnpm dev`         | 開発サーバー（`vp dev`）。Cloudflare の実行環境（workerd）で動く |
| `pnpm check`       | lint とフォーマットの確認（`vp check`）                          |
| `pnpm fix`         | lint とフォーマットの自動修正                                    |
| `pnpm typecheck`   | 型チェック                                                       |
| `pnpm test`        | テスト（`vp test run`）                                          |
| `pnpm build`       | 本番ビルド                                                       |
| `pnpm db:generate` | スキーマの変更から SQL マイグレーションを生成                    |
| `pnpm db:migrate`  | ローカルの D1 にマイグレーションを適用                           |
| `pnpm deploy`      | Cloudflare にデプロイ（`void deploy`）                           |

作業の最後に `pnpm check && pnpm typecheck && pnpm test && pnpm build` を通すこと。

## ディレクトリ

- `pages/`: 画面。`*.tsx` がコンポーネント、同名の `*.server.ts` が loader / action / head
- `routes/api/`: API（Hono）。`health.ts` は疎通確認用。`import.ts` は Funbridge History Exporter（Chrome 拡張）が
  PBN を1ファイルずつ送る口で、設定画面で発行した API トークン（`Authorization: Bearer opal_…`）で認証する。
  `tokens.ts` はそのトークンの発行（ログイン中のユーザー用）。`boards/[id]/reading.ts` と `boards/[id]/review.ts` は
  ボードのレビュー画面（`/boards/[id]/review`）が順に呼ぶ口で、Claude がオークションを読み、ブラウザで計算した
  ダブルダミーの結果を受け取ってレビューを書く（管理者のみ、Claude の呼び出しは `src/lib/claude-usage.ts` の月額予算を共有する）
- `middleware/`: 全リクエストに番号順で適用（配色スクリプト、ログインユーザーの共有）
- `db/schema.ts`: アプリのテーブル。認証テーブルは `@auth-schema` から参照（`.void/` に自動生成）
- `db/migrations/`: 生成した SQL。デプロイ時に順に適用される
- `src/components/`, `src/lib/`: 共有コード
- `tests/`: テスト。`pages/` と `routes/` には置かない（ルートとして扱われる）

## 必ず守ること

### 1. サーバー専用のモジュールをページのコンポーネントから import しない

`pages/*.tsx` はブラウザでも動く。ここから `void/db`、`void/auth`、`db/schema.ts`、
`src/lib/notes.ts` のように DB を読むモジュールを import すると、ブラウザで
「`void/db` does not provide an export named ...」というエラーになる。

- DB や認証の処理は `*.server.ts`、`routes/`、`middleware/` に書く
- 画面とサーバーの両方で使う定数は、DB を import しないファイルに分ける（例: `src/lib/note-limits.ts`）
- 型だけなら `import type` で読んでよい（例: `import type { Props } from "./dashboard.server"`）

### 2. サーバーとの通信と送信中の表示

| 場面                                                   | 使うもの                                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------------------- |
| フォームの送信                                         | Void の `useForm` + `<form action={form.post}>`、または React の `useActionState` |
| 送信ボタン                                             | `SubmitButton`（`useFormStatus` で自動的に loading になる）                       |
| フォームを使わないサーバー通信（削除・ログアウトなど） | `ActionButton`（`useTransition` で包んだ Mantine の Button）                      |
| ページの移動                                           | `<Link>` / `useRouter().visit()`                                                  |

- Mantine の Button は React 19 の「action prop」に未対応。フォーム以外のサーバー通信だけ `ActionButton` を使う
- **Transition の中（フォームアクション、`useActionState`、`ActionButton` の action）で
  `router.visit()` / `router.refresh()` を await するときは、必ず `{ resolveOn: "data" }` を付ける。**
  付けないと、画面の反映がその処理の終了を待ち、互いに待ち合って画面遷移が止まる
- `action()` は 4xx を例外にせず `{ ok: false, error }` を返す。結果を確認して画面に出す（`pages/dashboard.tsx`）

### 3. ハイドレーション前の入力・操作

SSR した画面は、JavaScript が読み込まれる（ハイドレーション）まで React が動いていない。

- `useState` で値を持つ入力欄（制御コンポーネント）は、ハイドレーション前に入力された値が初期値で上書きされて消える。
  ログイン・新規登録のように最初に触られやすいフォームは、`name` 属性と FormData で読む非制御の入力欄にする
- `onClick` だけのボタンは、ハイドレーション前に押しても何も起きない。E2E テストでは読み込み完了を待つ

### 4. SSR とハイドレーションの不一致を避ける

サーバーはブラウザの状態（画面幅、localStorage、配色の設定）を知らない。これらで描画内容を分岐すると、
サーバーとブラウザの HTML が食い違ってハイドレーションエラーになる。

- 配色で見た目を変えるときは JavaScript で分岐せず、`lightHidden` / `darkHidden` などの CSS に任せる
  （`src/components/ColorSchemeToggle.tsx`）
- 画面幅で見た目を変えるときは `hiddenFrom` / `visibleFrom` やレスポンシブの style props（`p={{ base: "xs", md: "lg" }}`）を使う
- `useMediaQuery`・`useLocalStorage`・`useColorScheme` など、ブラウザに依存する hook はサーバーでは初期値を返す。
  表示直後に値が切り替わってもよい場面だけで使う
- 日時を表示するときは、サーバーとブラウザでタイムゾーンが違っても同じ文字列になるようにする

### 5. Mantine の使い方

- 配色スクリプト: Void では `<head>` を直接書けないため、Mantine の `ColorSchemeScript` は使えない。
  `middleware/01.color-scheme.ts` が同じ処理を `headDefaults` で差し込んでいる
- 使わない hook・パッケージ（`vite.config.ts` の lint ルールで禁止している）:
  - `useFetch` → データ取得は loader（必要なら `defer()` + `use()`）
  - `useId` → React の `useId`
  - `useDidUpdate`・`useShallowEffect`・`usePrevious`・`useIsFirstRender`・`useForceUpdate`・`useMounted`
    → effect 前提の書き方は避ける（React Compiler とも相性が悪い）
  - `@mantine/form` → Void の `useForm` か React のフォームアクション
- 積極的に使ってよい hook: `useDisclosure`、`useClickOutside`、`useHotkeys`、`useFocusTrap`、`useClipboard`、
  `useIntersection`、`useResizeObserver`、`useDebouncedValue`、`useThrottledValue`、`useListState`、`usePagination` など
  （ブラウザ機能や UI の挙動を包んだもの）
- Mantine 10 の既定パレットは OKLCH。`--mantine-color-*` の値を hex 前提で扱わない
- `@mantine/*` は alpha のため、すべて同じバージョンに完全一致で固定する。上げるときは
  `alpha.mantine.dev` の changelog と 9.x → 10.x 移行ガイドを確認する
- `pnpm-workspace.yaml` の `minimumReleaseAge`（公開から24時間たっていないパッケージは入れない）から
  `@mantine/core`・`@mantine/hooks` だけを外している。Mantine の別パッケージを足すときはここにも追加する。
  それ以外のパッケージを除外に足して回避しないこと

### 6. React Compiler

- 有効になっている（`vite.config.ts` の `voidReact({ react: { compiler: true } })`）
- `useMemo` / `useCallback` / `React.memo` は原則書かない
- 描画中に props / state / `ref.current` を書き換えたり読んだりしない（React のルールに従う）

### 7. データベース

- スキーマを変えたら `pnpm db:generate` で SQL を生成し、内容を確認してコミットする
- 認証テーブル（user / session / account / verification）も同じマイグレーションに含まれる
- ローカルの D1 には `pnpm db:migrate` で適用する。試作中は `void db push` でもよいが、本番は必ずマイグレーション経由
- ユーザーのデータを扱う loader / action では、必ず `requireAuth` で得た `user.id` を条件に入れる

### 8. テスト

- `vite-plus/test` から import する（`vitest` を直接 import しない）
- テストは Node.js で動き、Worker や D1 は起動しない。バインディングを使うコードは `vi.mock()` で差し替える
- DOM が必要なテストはファイル先頭に `// @vitest-environment jsdom` を書く

## このテンプレートに入れていないもの

- PWA（Void の SSR 構成での作り方を確認できていないため）
- Google 以外のソーシャルログイン（`void.config.ts` の `auth.providers` に追加し、`AUTH_<PROVIDER>_CLIENT_ID` / `_SECRET` を設定すれば使える）
- メール確認・パスワードリセット（Better Auth の設定を `auth.ts` に追加する）
