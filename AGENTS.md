<!--injected-by-void-v1.13.1-->

## Void

- This project uses [Void](https://void.cloud), a full-stack Vite framework for Cloudflare Workers with file-based API routing, server-rendered pages, and typed backend services.
- Use Void's CLI and typed APIs. Before working with Void, read the relevant Markdown docs in `node_modules/void/docs/`; start with `guide/quickstart.md` for setup and `reference/cli.md` for commands.

<!--/injected-by-void-->

# このリポジトリで作業するエージェント向けガイド

人間の開発者もこのファイルを正として扱う。README.md は概要、ここは守るべきルールと落とし穴。

**評価・練習・教材・レビューの文章に触れる前に `docs/bridge.md` を読む。** ブリッジの知識（規則が決めるコールと判断で選ぶ
コールの違い、スコア方式、計算の限界）をまとめてある。知識が足りなければ調べて、そこに書き足す。

## スタック

- 実行環境: Node.js 24.22 以上（または 26.12 以上）、pnpm 12（`devEngines` と CI の `pnpm/action-setup` の version を揃える）
- ツールチェーン: Vite+（`vp`）。Vite 8・Vitest 5・Oxlint・Oxfmt を同梱
- フレームワーク: Void（`void` / `@void/react`）。ページは SSR、デプロイ先は Cloudflare Workers
- UI: React 19（React Compiler 有効）、Mantine 10（`10.0.0-alpha.0` に固定）
- データ: `void/db`（Drizzle）+ D1、入力検証は `void/drizzle-zod`
- 認証: `void/auth`（Better Auth、メール + パスワードと Google。Google には `AUTH_GOOGLE_CLIENT_ID` / `AUTH_GOOGLE_CLIENT_SECRET` が必要。
  `env.ts` では Void 1.13.1 の不具合（必須にすると `vp dev` が起動しない）を避けるため optional にしている）
  - パスキー: ルートの `auth.ts` で `@better-auth/passkey` を足している（`better-auth` と同じバージョンに固定）。
    ログイン後に設定画面で登録し、ログイン画面のボタンか入力欄の候補でログインする。登録したパスキーは
    登録した環境（localhost / 本番）でしか使えない
  - 画面から使う認証クライアントは `src/lib/auth-client.ts` の `auth`。`void/client` の `auth` にはプラグインの
    メソッドがないので使わない

## コマンド

| コマンド           | 内容                                                                                                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`         | 開発サーバー（`vp dev`）。Cloudflare の実行環境（workerd）で動く                                                                  |
| `pnpm check`       | lint とフォーマットの確認（`vp check`）                                                                                           |
| `pnpm fix`         | lint とフォーマットの自動修正                                                                                                     |
| `pnpm typecheck`   | 型チェック                                                                                                                        |
| `pnpm test`        | テスト（`vp test run`）                                                                                                           |
| `pnpm build`       | 本番ビルド                                                                                                                        |
| `pnpm compute`     | サーバーが手元に任せたボードを計算して送る（`scripts/compute.ts`）。`ENGINE` を上げてデプロイしたあとに動かす                     |
| `pnpm review`      | 手元の Claude Code（契約プラン）でその月のボードのレビューを書いて送る。`--compare` は送らずモデルを比べる（`scripts/review.ts`） |
| `pnpm db:generate` | スキーマの変更から SQL マイグレーションを生成                                                                                     |
| `pnpm db:migrate`  | ローカルの D1 にマイグレーションを適用                                                                                            |
| `pnpm deploy`      | Cloudflare にデプロイ（`void deploy`）                                                                                            |

作業の最後に `pnpm check && pnpm typecheck && pnpm test && pnpm build` を通すこと。

開発サーバーを同じフォルダーで2つ同時に動かさない。`node_modules/.vite` を共有するため、先に動いていた方で React が
二重に読み込まれ、画面の移動で真っ白になる（Invalid hook call）。なったら開発サーバーを再起動する。

## ディレクトリ

- `pages/`: 画面。`*.tsx` がコンポーネント、同名の `*.server.ts` が loader / action / head
- 画面の考え方: 評価するのは結果ではなく、その時点で分かっていたことに基づく判断。**色は判断の評価とスート（4色デック: ♠黒・♥赤・♦青・♣緑）だけに使い、
  結果（MP%・IMP・フィールド）は無彩色で描く**（評価ごとのパレットと、
  印・バッジは `src/components/grade.tsx`）。濃さの番号は選ばず、Mantine の役割の変数だけを使う（塗りは `-filled` で、上の印は常に白。`-contrast` は色によって黒と白に分かれるので使わない。
  淡い背景は `-light` と `-light-color`、スートや印は `-text`。明暗で自動的に切り替わる）。
  アイコンや印は文字で描かず（フォントによって中央がずれる）、Tabler（`@tabler/icons-react`）を使う。自前の図形は
  Tabler にないもの（BP Circuit と Google のロゴ、Series のメダル）だけ。操作部品は Mantine の標準の見た目のまま使い、主色は `monochrome`（`src/theme.ts`）。
  ページの枠は `src/components/ui.tsx` の `Page` と `Block`、補足は `Folds`（アコーディオン）に畳む。自前の CSS は
  カード・手順の列・ボードの帯など、Mantine に部品がないものだけに書く。
  コントラクトとビッドは必ず枠に入れて（`ContractText`・`CallText`）カードと区別する。レビューの文章は `src/lib/review/prompt.ts` の
  WRITING と JAPANESE が形（前提・判断・問題点など）と書き方を決め、`Prose` が
  `SK` や `3NT` のような表記を同じ形で表示する（`src/lib/notation.ts`。スート名での表記や言い直しの括弧などの崩れも直して読む）。
  10のカードはどこでも T と書く。
  色の例外は、一覧の立場の印（ディクレアラー・ディフェンス）と、BP Circuit のロゴ・Series のメダルで、Funbridge の色を使う（`src/components/KindSign.tsx`、
  `SeriesMedal.tsx`。級は Funbridge の符号のままで、`TOP`＝Elite・`S01`〜`S11`・`SNC`＝NEW）。一覧（`Session.tsx`、`BoardList.tsx`）は
  言葉の代わりに Tabler のアイコン（`Fact.tsx`。意味を `label` で付ける）で詰めて並べる。
  一覧の1項目は1つの大会。予選と本戦のように部分ごとに別トーナメントで届くもの（BIC。同じ `parentSourceId`。
  `stage` が `QUALIFIER`＝予選 / `FINAL`＝本戦で、1つのステージに複数の大会があることもある）は
  `src/lib/events.ts` でまとめ、「完了」も大会全体で判定する。ノックアウトは1トーナメントの中の回戦（`matches`）。
  タグ（`tags`・`tag_links`、`src/lib/tags.ts`、`/tags/[id]`）はトーナメントとボードに付ける利用者のしおりで、取り込み直しても
  外れないように Funbridge の ID とボード番号で覚える。
  主にスマートフォンで使う。押すものは 44px 以上、入力欄は 16px 以上（`src/styles.css` の末尾でまとめて指定）。
  狭い画面（`md` 未満）のナビは下のタブで、ボードの画面だけは自前の上のバーと下の操作部を持つ（`Replay.module.css`）。
  下に固定するものには `env(safe-area-inset-bottom)` を足す。
  文言は日本語。`/` は「見直す」（最近のセッションと、レビューから集めた見直したい判断・規則。`src/lib/review/journal.ts`）、
  `/tournaments` は「記録」（既定は全ボードを終えたものだけ。`src/lib/filters.ts` の `LISTED`）、`/tournaments/[id]` は1セッション、`/boards/[id]` はボードのリプレイ
- `src/components/replay/`: ボードの画面。コールとカードを1手ずつの「場面」にして（`src/lib/replay.ts`）、卓・レビュー・
  ほかのカードの確率・分かっていたことを、すべて選んだ場面に合わせて表示する。
  `?at=card:29` / `?at=call:3` でその場面を開く。見えない手（`HiddenHand.tsx`）は、「情報」（ビッド・リード・見えたカードから
  言える範囲。`src/lib/replay.ts` の `boundsAt`）と「推定」（情報に合うディールを数えた範囲。`src/lib/review/guess.ts`）を必ず分け、
  いまの残り（太字）と最初に配られたときの値（小さい字）を並べて出す。
- `routes/api/`: API（Hono）。`health.ts` は疎通確認用。`import.ts` は Funbridge History Exporter（Chrome 拡張）が
  PBN を1ファイルずつ送る口で、設定画面で発行した API トークン（`Authorization: Bearer opal_…`）で認証する。
  `tokens.ts` はそのトークンの発行（ログイン中のユーザー用）。ボードの評価は2段で、
  計算（全員・自動）と Claude の文章（管理者・頼んだときだけ）に分かれる。
  **ボードごとに結果が決まる計算は、すべてサーバーのキューで一度だけ行って保存する。画面と loader は保存済みのものを読むだけで、
  計算しない（ブラウザでも計算しない）。**
  計算: 取り込み（`src/lib/import.ts`）がボードをキュー `queues/boards.ts` に入れ、Worker が1ボードずつ計算して `board_reviews` に
  保存する（`src/lib/review/backlog.ts`）。重いボードは1回の上限（`void.config.ts` の `cpu_ms`、5分。Workers の有料プランが必要）を超えうるので、
  1判断ごとに `board_work` へ途中経過を残し、続きを次のメッセージに渡す。`crons/boards.ts` が15分ごとに、届かなかった分と
  `ENGINE` か `FIGURES` を上げたあとの全ボードを入れ直す（開発サーバーでは定期実行は動かないので、起動時に表示される curl で呼ぶ）。
  Worker が計算するのは、初めてのボードと、保存済みの数字がそのまま使えるボードの判定の付け直しだけ。評価があって数字から
  計算し直すボードは、前の評価のまま残して手元に任せる（CPU の料金を使わないため）。`pnpm compute` がそれを
  `routes/api/compute/` から受け取り、全コアで計算して数字だけを返す。判定と保存はいつものキューが行う。
  管理者の API トークンを `.compute.env` に `OPAL_TOKEN=opal_…` と書いておく（`.env.*` という名前だと Void が起動しない）。練習の問題は対象外で、Worker が作り直す。
  見えない手の推定とダブルダミー（`src/lib/review/figures.ts`。1ボード1秒ほど）は、評価のすぐあとに同じキューで計算して
  `board_figures` に保存する。コントラクトやビッドの記録がなく評価できないボードにもある。評価だけが済んでいるボードには、
  評価を計算し直さずにこれだけを足す。計算の中身を変えたら `FIGURES` を上げる（いつも Worker が計算し直す）。
  時間の大半はカードの確率とコールの比較（1ボード平均で合わせて6秒ほど、重いと20秒）なので、前提（claims）が同じボードでは前の計算を引き継ぐ。
  `odds.ts`・`draw.ts`・`sample.ts`・`leads.ts`・`tricks.wasm` の計算を変えたら、`ENGINE` と一緒に `solved.ts` の `ODDS_SINCE` も
  （コールの比較 `sim.ts` が変わるなら `SIMS_SINCE` も）同じ値に上げる。
  シミュレーションは、条件に合うディールを数え上げて配り（`draw.ts`）、カードでは解く数の10倍を配って全体をよく代表するものだけを
  解く（`sample.ts`。残り6枚以下は全部解く）。コールでは解く数の8倍をビッドさせ、小さなネットで見積もったトリック数で偶然の偏りを直す。
  変えたときは、種を変えて繰り返したときのばらつきと時間、多く配った答えとの差で比べる（1回の答えの違いは偶然と区別できない）。
  シミュレーションのダブルダミーは `tricks.wasm`（`src/lib/review/tricks.ts`）。元のソースとネットは `scripts/solver/` にあり、
  `bash scripts/solver/build.sh`（Docker が必要）で作り直す。リプレイの解析とダブルダミー表は DDS の `dds.wasm`。
  どちらも `src/lib/review/solver.ts` が直接動かす。bridge-dds 付属の読み込みコードは、開発サーバーでは動いても
  本番の Workers では動かない。bridge-dds はテストと型だけに使う。上げたら `tests/solver.test.ts` が落ちるので `dds.wasm` も取り出し直す。
  判定は `src/lib/review/solved.ts` が Claude のレビューと同じ形（`Review`、`model` は `AUTO`）で作る。規則や判定を変えたら同じ
  ファイルの `ENGINE` を上げる（Claude が書いたものは残る）。画面は `src/components/Checks.tsx` が残りを尋ね、進むと表示を更新する。
  文章: `boards/[id]/review.ts` が、保存済みの計算（なければその場で計算する）を渡して Claude に書かせ、計算だけの評価と置き換える
  （ボードの画面と、セッション画面の一覧・「まとめてレビュー」から呼び、後の2つは `src/components/useReviews.ts` の1つの順番待ちに入る）。
  `boards/[id]/ask.ts` はレビューの判断ごとの質問に Claude が答える口（どれも管理者のみ、Claude の呼び出しは
  `src/lib/claude-usage.ts` の月額予算を共有し、使い切ると 429 を返す）。モデルは `src/lib/claude-models.ts` にあり、レビューは画面で選ぶ。
  `pnpm review` は同じ指示と材料（`src/lib/review/write.ts`）を手元の `claude` に渡し、ツールも設定も `claude` 自身の指示も付けずに
  書かせて `routes/api/reviews/` に送る。サーバーは API の回答と同じ検査を通してから保存し、予算には数えない。
  回答は `.void/reviews/` に残り、同じ材料なら書き直さずに使う。複数のモデルの比較は手元だけで行い（`compare.html`）、アプリには置かない。
  費用を抑えるため、シート（`src/lib/review/facts.ts`）は同じことを二度書かない。情報は全文を1回だけ書き、あとは ID で示す
  （プレイで候補が絞られたときだけ書き直す）。どのカードも同じ価値だった判断（`free`）は1行で済ませ、文章も書かせない。
  判定の根拠にする規則は
  `src/lib/review/knowledge.ts` の SAYC（ID 付き。S: ビッドで節ごとに S12-2 のように細分、L: リード、D: ディフェンスのカード）で、
  L と D は `src/lib/review/leads.ts` が同じ ID で計算する。カードの判定はトリック数ではなく、会場に対する成績で
  `src/lib/review/odds.ts` が行い、判定が誤差で決まらない間はディール数を増やす。会場は `src/lib/review/field.ts` が、
  カードなら「ほかの卓も同じコントラクトをプレイし、実際の成績と同じくらいトリック数がばらつく」とみなして作る（根拠は `docs/bridge.md` の5）。
  損失の単位は `src/lib/score.ts` の `Unit`。カードは IMP なら `imp`、MP なら `pct`（下がる得点率）。コールも MP では `pct` で、
  ほかの卓は比べたコールで着くコントラクトに均等に分かれるとみなす。IMP のコールは、ディールごとの IMP 差をそのまま平均する。
  以前に書かれたレビューと練習の答えには `mp`（負けるディールの割合 − 勝つディールの割合）が残っている。同じ % でも意味も `BANDS` も
  違うので、画面では必ず単位に合う言葉を付ける。画面に出す評価は判定をさらに分けたもので
  （`src/lib/review/grade.ts`。好判断・最善・良い・微妙・疑問・ミス・大ミス）、大ミスは損失が `BANDS` の `large` 以上のミス、
  コールではステークが大のミス。保存済みのレビューからその場で計算するので、古いレビューにも付く。
  コールは規則を先に見る。規則どおりのコールだけが最善で、計算はそれを覆さない。規則と教材の優先順位が1つに決めている
  コール（`src/lib/review/duty.ts`、根拠は `docs/bridge.md` の2）を外せば疑問、計算でも損ならミス。規則が決めない場面は
  計算で比べ、表が選ばないコールがほかのすべてをミスにするほど良ければ好判断。コールの意味は
  `src/lib/review/system.ts`（自分側は SAYC、相手はロボットの方式を、場面ごとの「コール → 示す手」の表にしたもの）が読み、同じ表で
  手に合うコールも選ぶ。範囲は Funbridge のロボットの実際の手に合わせてあり、`agreed` は9割、`inferred` は7割以上合うことが
  `CONFIDENCE` の前提（外れるときも数点・1枚の差なので、`loosened` で広げて配る）。表に意味のないコールは評価しない（`unread`）。`src/lib/review/sim.ts` が、それぞれの候補のあとを4人分この表でビッドさせて着いたコントラクトを比べ、
  `src/lib/review/calls.ts` が判定する。フィールドの結果（`contract_groups`）は画面に並べて見せるだけで、判定には使わない
- `src/lib/drill/`: 練習（`pages/drills/`）。条件（`spec.ts`）に合う手を、4人とも規則（`src/lib/review/system.ts`）で
  ビッドさせて配り（`deal.ts`）、候補のコールやリードを全部比べた問題にする（`make.ts`）。規則の答えと計算が食い違う問題や、
  どれを選んでも差がない問題は捨てる（`isWorth`）。計算はすべてサーバーで、`queues/drills.ts` が条件ごとに作り置きし、
  `crons/drills.ts` が用意済みの条件の分を切らさない（`store.ts`）。問題は採点ごと画面に送るので、答えた瞬間に評価が出る。
  問題の作り方や評価を変えたら `store.ts` の `DRILL_ENGINE` を上げる
  答えは `drill_answers` に残り、`pages/answers/` が日ごと・練習ごとの成績と、1問ずつの振り返りに使う（`records.ts`）
- `src/lib/lessons/`: 教材（`pages/lessons/`）。場面ごとに、考え方・早見表・例題を持つ。単元（`UNITS`）はビッドの土台・競り合い・
  ディクレアラー・ディフェンスで、ファイルも単元ごと。同じ題の練習（`PRESETS`）があれば課から始められる。早見表と例題の答えは
  `tests/lessons.test.ts` が採点の規則（`system.ts`・`leads.ts`）と照合し、カードの例題（`kind: "play"`）は手を配り直して
  損も計算するので、規則を変えたら教材も合わせる。カードの例題の手は作ったもので、利用者のボードは入れない。
  課の修了（`progress.ts` が判定、`records.ts` が保存）は、例題を1度ずつ正解し、同じ場面の練習がある課では直近10問のうち8問が
  疑問のない答えになったとき。例題の答えは `lesson_answers` に全部残し、手とオークションで覚える（番号で覚えると、教材を直したときにずれる）。
  修了は `lesson_passes` に別に残すので、練習を消しても取り消されない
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
- 型だけなら `import type` で読んでよい（例: `import type { Props } from "./index.server"`）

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
- `action()` は 4xx を例外にせず `{ ok: false, error }` を返す。結果を確認して画面に出す（`src/components/ApiTokens.tsx`）

### 3. ハイドレーション前の入力・操作

SSR した画面は、JavaScript が読み込まれる（ハイドレーション）まで React が動いていない。

- `useState` で値を持つ入力欄（制御コンポーネント）は、ハイドレーション前に入力された値が初期値で上書きされて消える。
  ログイン・新規登録のように最初に触られやすいフォームは、`name` 属性と FormData で読む非制御の入力欄にする
- `onClick` だけのボタンは、ハイドレーション前に押しても何も起きない。E2E テストでは読み込み完了を待つ

### 4. SSR とハイドレーションの不一致を避ける

サーバーはブラウザの状態（画面幅、localStorage、配色の設定）を知らない。これらで描画内容を分岐すると、
サーバーとブラウザの HTML が食い違ってハイドレーションエラーになる。

- 配色で見た目を変えるときは JavaScript で分岐せず、`lightHidden` / `darkHidden` などの CSS に任せる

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
