// What the reviewer knows: the built-in framework, the user's system profile and learned entries.
// Pure; no DB imports.

/** Situations a board can be in. Learned entries carry the tags they apply to. */
export const TAGS = [
  "bidding",
  "competitive",
  "opening-lead",
  "defense",
  "declarer",
  "notrump",
  "suit-contract",
  "partscore",
  "game",
  "slam",
  "imp",
  "matchpoints",
] as const;
export type Tag = (typeof TAGS)[number];

export interface KnowledgeEntry {
  /** Cited in reviews: F… for the framework, K… for learned entries. */
  id: string;
  title: string;
  body: string;
}

/** An entry distilled from an article. `source` is where it came from. */
export interface LearnedEntry extends KnowledgeEntry {
  tags: Array<Tag>;
  source: string | null;
}

// Always in the prompt and the same for every user, so the prompt cache is shared.
export const FRAMEWORK: Array<KnowledgeEntry> = [
  {
    id: "F1",
    title: "結果ではなく判断の筋道で評価する",
    body: "判断が正しいのは、その時点で分かっていたこと（自分のハンド、オークション、ダミーが開いたあとはダミー、それまでに出たカード）から筋道立てて導かれるときである。ボードの結果はどちらの証拠にもならない。正しい判断でもカードの配置で負けることがあり、雑な判断でも損をしないことがある。ボードを決めるのはたいてい1つか2つの判断なので、それを見つける。",
  },
  {
    id: "F2",
    title: "ハンド評価とレベル",
    body: "HCP は A=4、K=3、Q=2、J=1。12点以上、または HCP と長い2スートの枚数の合計が20以上でオープンする。両ハンド合計の強さの目安は、3NT かメジャーの4レベルに約25点、マイナーの5レベルに28〜29点、スモールスラムに33点、グランドスラムに37点。8枚以上のメジャーフィットがあれば NT よりメジャーを選ぶ。9枚以上のフィットとショートネスがあれば、より少ない点数でゲームが作れる。長いスートやパートナーのスートにあるオナーは価値が上がり、相手のスートでビッドした人の前にあるオナーは価値が下がる。",
  },
  {
    id: "F3",
    title: "相手のオークションへの参加",
    body: "1レベルのオーバーコールは良い5枚以上のスートで約8〜16点。2レベルのオーバーコールはオープニングの強さと良いスート。テイクアウト・ダブルはオープニングの強さで相手のスートが短く、ほかのスートにサポートがある手、またはオーバーコールには強すぎる手（17点以上）。1NT オーバーコールは15〜18点のバランスハンドでストッパーあり。バランシングの席では約3点少なくても参加する。オープナーのスートに長さがあり適当なコールがないオープニングハンドでパスするのは普通のことで、消極的ではない。",
  },
  {
    id: "F4",
    title: "競り合いの判断",
    body: "トータル・トリックの法則：自分たちの切り札の合計枚数と同じトリック数のレベルまで競る（8枚なら2レベル、9枚なら3レベル）。もう一度競るのは切り札や形に余裕があるときで、相手のスートにある余分な点数を理由にしない。ペナルティ・ダブルは切り札のトリックがあってミスフィットのとき。セーブは、そのバルネラビリティで相手のゲームよりペナルティが小さいときだけ。",
  },
  {
    id: "F5",
    title: "スコアリング別の戦略",
    body: "IMP：コントラクトを作る・落とすことがすべてで、オーバートリックや50点のアンダートリックはほとんど関係ない。セーフティプレイを取り、コントラクトを落とすためならオーバートリックを危険にさらす。ゲームはバルで約37%、ノンバルで約45%、スモールスラムは約50%あればビッドする。マッチポイント：頻度が大事。オーバートリック1つも重要で、パートスコアの手での −200 はボトムになり、フィールドが到達するコントラクトが基準になる。",
  },
  {
    id: "F6",
    title: "ノートランプへのオープニングリード",
    body: "パートナーがビッドしていればパートナーのスート。そうでなければ、ビッドされていない最も長く強いスート：崩れたオナーのある持ち札からは4th best、3枚の連続（KQJ、QJT、JT9）のトップ、インテリア・シークエンスでは連続部分のトップ（KJT なら J）。相手、特にディクレアラーがビッドしたスートは避ける。弱い手でエントリーがなければ、パートナーのスート（ビッドされていないメジャー）を探す。小さいカードばかりのスートからは高いカードを出し、パートナーにオナーがあると思わせない。",
  },
  {
    id: "F7",
    title: "スーツコントラクトへのオープニングリード",
    body: "連続したオナーのトップ、パートナーのスート、または切り札にエントリーがあってパートナーがリードを取れるときのショートスート。エースの下からはリードせず、裸のエースもなるべくリードしない。ディクレアラーがダミーでラフする必要があるときは切り札をリードする。ダミーに捨て札用のサイドスートがありそうなら積極的に（トリックを取る・確立する）、オークションからトリック源がなさそうなら受け身にリードする。",
  },
  {
    id: "F8",
    title: "ディフェンスのカードプレイ",
    body: "セカンドハンド・ロー、サードハンド・ハイ（同等のカードは低い方）。オナーにカバーするのは、ディフェンスのトリックを昇格させられるときだけ。パートナーのスートを返すときは、残り2枚なら上、3枚以上なら元の4th best。捨て札では、ダミーやディクレアラーの分かっているスートと同じ枚数を残す。パートナーシップのシグナルに従う（パートナーのリードにはアティテュード、ディクレアラーのリードにはカウント、どちらも関係ないときはスーツ・プリファレンス）。",
  },
  {
    id: "F9",
    title: "ディフェンスの計画",
    body: "数える。ディクレアラーの点数の範囲はオークションから分かり、40からダミーと自分の点数を引くとディクレアラーとパートナーの合計が残る。ディクレアラーのトリック数と、ディフェンスに必要なトリック数を数える。NT に対しては、長いスートへのエントリーがあるうちは始めたスートを確立し続ける。スイッチするとテンポを失う。新しいスートを打ち出すとたいてい1トリック損をし、ディクレアラーやダミーの長いスートをリードすると相手のトリックを確立してしまう。ディクレアラーにすぐ走れるスートがあるときは積極的に、ディクレアラーが自分でスートを切り開かなければならないときは受け身に。エースはキングやクイーンを取るため、またエントリーとして取っておく。早く取るとディクレアラーにそのスートの残りを与える。",
  },
  {
    id: "F10",
    title: "ノートランプのディクレアラープレイ",
    body: "確実な勝ちトリックを数え、足りない分は両ハンド合計で最も長いスートで作る。ほかのスートのストッパーが残っているうちに先に確立する。リードされたスートのストッパーが1つならホールドアップする（7のルール：7から両ハンドのそのスートの枚数を引いた回数だけホールドアップ）。危険な相手にリードを取らせず、長いスートに手をつける前にそこへのエントリーを確認する。",
  },
  {
    id: "F11",
    title: "スーツコントラクトのディクレアラープレイ",
    body: "長い切り札のハンドから負けトリックを数え、それを消す：短い切り札のハンドでラフする、フィネスする、確立したサイドスートで捨てる。ラフやエントリーに切り札が必要でなければすぐに切り札を抜く。失わざるを得ないトリックは、切り札がほかのスートを抑えているうちに早めに失う。",
  },
  {
    id: "F12",
    title: "確率とスーツコンビネーション",
    body: "フィネスは50%。4枚欠け：3-1 50%、2-2 40%、4-0 10%。5枚欠け：3-2 68%、4-1 28%、5-0 4%。6枚欠け：4-2 48%、3-3 36%、5-1 15%。クイーン欠けは8枚ならフィネス、9枚ならドロップ。2つ目のチャンスを残す順にチャンスを組み合わせ、オークションとリードで確率を修正する（オープナーは欠けているオナーの多くを持っている）。",
  },
];

/** A system card as rules the review cites by id. */
export interface SystemCard {
  name: string;
  /**
   * Titles of the sections the bidding rules are grouped in, by the part of a rule's id before
   * the hyphen ("S12" for S12-2). Reviews written before the split cite the sections.
   */
  sections: Record<string, string>;
  rules: Array<KnowledgeEntry>;
}

const sectionOf = (id: string) => id.split("-")[0];

/**
 * The user's system card: SAYC as written in the ACBL SAYC System Booklet (rev. 2006), in Japanese
 * so that the review shows the rules as the prompt states them. S… are
 * bidding rules, L… leads and D… the defenders' other cards; leads.ts applies the L and D rules to
 * the user's cards, under the same ids.
 */
export const SAYC: SystemCard = {
  name: "SAYC (ACBL Standard American Yellow Card)",
  sections: {
    S1: "スートのオープニング",
    S2: "ノートランプのオープニング",
    S3: "2♣・ウィーク2・プリエンプト",
    S4: "ノートランプへの応答",
    S5: "1♥・1♠への応答",
    S6: "1♣・1♦への応答",
    S7: "オープナーのリビッド",
    S8: "レスポンダーのリビッド",
    S9: "2♣オープンのあと",
    S10: "ウィーク2のあと",
    S11: "スラム",
    S12: "相手のオープニングのあと",
    S13: "競り合い（相手が入ったあと）",
  },
  rules: [
    {
      id: "S1-1",
      title: "5枚メジャー",
      body: "すべての席で5枚メジャー（3番席での4枚メジャーは判断）。",
    },
    {
      id: "S1-2",
      title: "どのスートでオープンするか",
      body: "5枚か6枚のスートが2つあれば上のスートからオープンする。マイナーが4-4なら1♦、3-3なら1♣。",
    },
    {
      id: "S2-1",
      title: "NT オープンの範囲",
      body: "NT のオープニングはバランスハンドで、5枚のスートを含んでもよい：1NT 15〜17点、2NT 20〜21点、3NT 25〜27点。",
    },
    {
      id: "S3-1",
      title: "2♣オープン",
      body: "2♣は強い人工的なオープニング（22点以上、またはそれに相当するトリック数）。",
    },
    {
      id: "S3-2",
      title: "ウィーク2",
      body: "2♦・2♥・2♠はウィーク：まずまずの質の6枚スートで5〜11点。",
    },
    {
      id: "S3-3",
      title: "プリエンプト",
      body: "3・4レベルのオープニングはプリエンプトで、ダウンの目安はバル対ノンバルなら2トリック以内、同じバルネラビリティなら3トリック以内、有利なバルネラビリティなら4トリック以内。",
    },
    {
      id: "S4-1",
      title: "ステイマン",
      body: "1NT のあとの2♣はノンフォーシングのステイマン（両メジャーならオープナーは2♥）。",
    },
    {
      id: "S4-2",
      title: "ジャコビー・トランスファー",
      body: "1NT のあとの2♦と2♥はトランスファー。17点で4枚サポートがあれば、オープナーは3レベルにジャンプしてよい。",
    },
    {
      id: "S4-3",
      title: "マイナーでのサインオフ",
      body: "1NT のあとの2♠はオープナーに3♣を言わせ、マイナーでサインオフする。",
    },
    {
      id: "S4-4",
      title: "3レベルの応答",
      body: "1NT のあとの3♣・3♦は6枚スートでインバイト、3♥・3♠は6枚スートでスラムに興味。",
    },
    {
      id: "S4-5",
      title: "ガーバーと4NT",
      body: "1NT のあとの4♣はガーバー、4NT は6NT へのインバイト。",
    },
    {
      id: "S4-6",
      title: "相手が入ったとき",
      body: "相手がダブルしても応答はすべてそのまま使う。相手がビッドしたらナチュラルで、キュービッドがステイマンの代わり。",
    },
    {
      id: "S4-7",
      title: "2NT・3NT のあと",
      body: "2NT のあと：3♣ステイマン、3♦・3♥トランスファー、4♣ガーバー、4NT インバイト。3NT のあと：4♣ステイマン、4♦・4♥トランスファー。",
    },
    {
      id: "S5-1",
      title: "1♥に1♠",
      body: "1♥に対する1♠は4枚以上の♠で6点以上。",
    },
    {
      id: "S5-2",
      title: "1NT の応答",
      body: "1NT は6〜9点でノンフォーシング。",
    },
    {
      id: "S5-3",
      title: "2レベルの新しいスート",
      body: "2レベルの新しいスートは10点以上・4枚以上で、ゲームの手前でもう一度ビッドすることを約束する。",
    },
    {
      id: "S5-4",
      title: "シングルレイズ",
      body: "3枚以上のサポートで6〜10点。",
    },
    {
      id: "S5-5",
      title: "リミットレイズ",
      body: "ジャンプレイズはリミットレイズで、3枚以上のサポートで10〜11点。",
    },
    {
      id: "S5-6",
      title: "ジャコビー2NT",
      body: "2NT は13点以上のゲームフォーシングのレイズ。オープナーはショートスートを3レベルで、2つ目のスートを4レベルで示す。ショートネスがなければ 4M はミニマム、3NT は15〜17点、3M は18点以上。",
    },
    {
      id: "S5-7",
      title: "3NT の応答",
      body: "15〜17点のバランスハンドで2枚サポート。",
    },
    {
      id: "S5-8",
      title: "4M へのジャンプ",
      body: "5枚の切り札とショートスートで10点未満。",
    },
    {
      id: "S5-9",
      title: "ジャンプシフト",
      body: "ジャンプシフトは強く、スラムへのインバイト。",
    },
    {
      id: "S6-1",
      title: "1♦オープンの枚数",
      body: "1♦はふつう4枚（例外は4-4-3-2）。",
    },
    {
      id: "S6-2",
      title: "アップ・ザ・ライン",
      body: "応答のスートはアップ・ザ・ラインでビッドする。",
    },
    {
      id: "S6-3",
      title: "マイナーのレイズ",
      body: "1♦のレイズは4枚、1♣のレイズは5枚。フォーシングのマイナーレイズはない。",
    },
    {
      id: "S6-4",
      title: "NT の応答",
      body: "2NT は13〜15点でゲームフォーシング、3NT は16〜18点。",
    },
    {
      id: "S7-1",
      title: "ミニマム（13〜15点）",
      body: "いちばん低いレベルの NT、シングルレイズ（良い3枚でもよい）、1レベルの新しいスートか2レベルの下位のスート、またはオープニングスートのリビッド。リバースでない新しいスートは13〜18点。",
    },
    {
      id: "S7-2",
      title: "ミディアム（16〜18点）",
      body: "ジャンプレイズ、スートのジャンプリビッド、またはリバース。",
    },
    {
      id: "S7-3",
      title: "マキシマム（19〜21点）",
      body: "NT のジャンプ、ダブルジャンプのレイズやリビッド、またはジャンプシフト。",
    },
    {
      id: "S8-1",
      title: "6〜9点のサインオフ",
      body: "パス、1NT、またはビッド済みのスートの2レベルでサインオフする。",
    },
    {
      id: "S8-2",
      title: "10〜11点のインバイト",
      body: "2NT かビッド済みのスートの3レベルでインバイトする。",
    },
    {
      id: "S8-3",
      title: "新しいスートと4番目のスート",
      body: "オープナーがスートをリビッドしたあとの新しいスートはフォーシングで、4番目のスートは人工的でもよい。",
    },
    {
      id: "S8-4",
      title: "1NT リビッドのあと",
      body: "オープナーの1NT リビッドのあと、2レベルの新しいスートはノンフォーシングで、リバースやジャンプシフトはゲームフォーシング。",
    },
    {
      id: "S8-5",
      title: "2オーバー1のあとのジャンプレイズ",
      body: "2オーバー1の応答のあと、オープナーの最初のスートへのジャンプレイズはゲームフォーシング。",
    },
    {
      id: "S9-1",
      title: "2♣への応答",
      body: "2♦はウェイティング。2♥・2♠・3♣・3♦はナチュラルでゲームフォーシング、5枚スートで8点。2NT はバランスの8点。",
    },
    {
      id: "S9-2",
      title: "2♣-2♦-2NT",
      body: "22〜24点で、2NT への応答がそのまま使える。",
    },
    {
      id: "S9-3",
      title: "オープナーのスートのリビッド",
      body: "オープナーがスートをリビッドしたら、メジャーの3レベルかマイナーの4レベルまではフォーシング。",
    },
    {
      id: "S10-1",
      title: "2NT の問い",
      body: "2NT はフォーシング。オープナーはマキシマムならフィーチャー（エースかキング）を示し、5〜8点なら自分のスートをリビッド、マキシマムでフィーチャーがなければ3NT。",
    },
    {
      id: "S10-2",
      title: "レイズと新しいスート",
      body: "レイズはそこで止めるつもり。新しいスートは1ラウンド・フォーシング。",
    },
    {
      id: "S11-1",
      title: "ブラックウッド",
      body: "4NT はブラックウッド（5♣ 0か4、5♦ 1、5♥ 2、5♠ 3 枚のエース）。そのあと5NT はキングを聞き、エースが全部あることを約束する。",
    },
    {
      id: "S11-2",
      title: "NT からの4NT",
      body: "NT のビッドを直接4NT に上げるのはインバイトで、ブラックウッドではない。",
    },
    {
      id: "S11-3",
      title: "ガーバー",
      body: "パートナーの1NT・2NT（NT のリビッドも含む）に対する4♣はガーバー。",
    },
    {
      id: "S11-4",
      title: "グランドスラム・フォース",
      body: "5NT へのジャンプはグランドスラム・フォース。",
    },
    {
      id: "S12-1",
      title: "オーバーコール",
      body: "オーバーコールは8〜16点（それより強い手はまずダブル）で、フォーシングの応答はキュービッドだけ。",
    },
    {
      id: "S12-2",
      title: "1NT オーバーコール",
      body: "15〜18点のバランスハンドで、できればストッパーあり。応答で使えるのはステイマンだけ。",
    },
    {
      id: "S12-3",
      title: "ジャンプ・オーバーコール",
      body: "ジャンプ・オーバーコールはプリエンプティブ。",
    },
    {
      id: "S12-4",
      title: "アンユージュアル2NT",
      body: "2NT へのジャンプは、ビッドされていない下の2スートの5-5。",
    },
    {
      id: "S12-5",
      title: "マイケルズ",
      body: "相手の唯一のスートへのキュービッドはマイケルズ：マイナーに対しては両メジャー（8点以上）、メジャーに対してはもう一方のメジャーとマイナー（10点以上）。",
    },
    {
      id: "S12-6",
      title: "リオープニング",
      body: "リオープニングのコールは軽くてもよく、リオープニングの1NT は10〜15点。",
    },
    {
      id: "S12-7",
      title: "オープニングへのダブル",
      body: "4♦までのオープニングへのダブルはテイクアウト、4♥以上へのダブルはペナルティ。",
    },
    {
      id: "S12-8",
      title: "テイクアウト・ダブルへの応答",
      body: "ジャンプ応答はインバイト、キュービッドはフォーシング。",
    },
    {
      id: "S13-1",
      title: "オーバーコールのあとのビッド",
      body: "オーバーコールがあってもビッドの意味は変わらない。2レベルで自由にビッドしたメジャーは11点以上で5枚。",
    },
    {
      id: "S13-2",
      title: "ネガティブ・ダブル",
      body: "2♠までのネガティブ・ダブルはビッドされていないメジャーの4枚を約束する（1♣-1♦-X は両メジャー、1♦-1♥-X はちょうど4枚の♠、1♦-1♠-X は6点以上で4枚の♥か、5〜10点で5枚の♥）。",
    },
    {
      id: "S13-3",
      title: "相手のスートへのキュービッド",
      body: "ゲームの強さを示し、たいていはレイズ。",
    },
    {
      id: "S13-4",
      title: "相手のテイクアウト・ダブルのあと",
      body: "1レベルの新しいスートはフォーシング、2レベルは6〜10点でノンフォーシング。2NT はリミットレイズ以上、リダブルは10点以上、ジャンプレイズはプリエンプティブ、ジャンプシフトはそこで止めるつもり。",
    },
    {
      id: "S13-5",
      title: "約束事が使えなくなるとき",
      body: "相手がビッドやダブルをしたら、競り合いのないオークション用の約束事は、ここに書いていない限り使えなくなる。",
    },
    {
      id: "L1",
      title: "オナーのある4枚以上からは4th best",
      body: "連続していない、T以上のオナーを含む4枚以上のスートからは、上から4番目のカードをリードする。",
    },
    {
      id: "L2",
      title: "オナーのない4枚以上からは2番目",
      body: "オナーのない4枚以上のスートからは、上から2番目のカードをリードする。",
    },
    {
      id: "L3",
      title: "3枚からのリード",
      body: "オナーを含む3枚からは低いカードをリードする。小さいカード3枚からは、スーツコントラクトなら低いカード、NT ならいちばん高いカードをリードする。",
    },
    {
      id: "L4",
      title: "連続したオナーのトップ",
      body: "連続したオナーのトップをリードする（AK なら A）。NT に対して4枚以上のスートでは、オナーのすぐ下に3枚目が続いていること（KQJ、KQT）が必要で、KQxx はほかのオナーを含むスートと同じようにリードする。",
    },
    {
      id: "L5",
      title: "インテリア・シークエンスのトップ",
      body: "インテリア・シークエンスのトップをリードする：AQJ・KJT・AJT からは J、KT9 からは T。",
    },
    {
      id: "L6",
      title: "ダブルトンはトップから",
      body: "ダブルトンからは上のカードをリードする。",
    },
    {
      id: "D1",
      title: "パートナーのスートを返す",
      body: "パートナーのスートを返すときは、残り2枚なら上のカード、3枚以上なら元の4th best を出す。",
    },
    {
      id: "D2",
      title: "サードハンド・ハイ（同等のカードは低い方）",
      body: "パートナーのリードに対するサードハンドは、トリックを取るか、ディクレアラーのオナーを追い出すために高いカードを出す。同等のカードは低い方を出し、パートナーがそれより上のカードの位置を読めるようにする。",
    },
    {
      id: "D3",
      title: "ディクレアラーのリードにはカウント",
      body: "ディクレアラーかダミーがリードしたサイドスートの1巡目に、小さいカードだけでフォローするときはカウントを示す：偶数枚なら高いカードから（ハイ・ロー）、奇数枚ならいちばん低いカード。",
    },
    {
      id: "D4",
      title: "アティテュード・シグナル",
      body: "パートナーのリードに勝ちにいかずにフォローするとき、および捨て札では、高いカードはそのスートを歓迎し、低いカードは歓迎しない。",
    },
  ],
};

/** A system card as the prompts show it: the name, then each rule with its id under its section. */
export function cardText(card: SystemCard): string {
  const lines = [card.name];
  card.rules.forEach((rule, i) => {
    const section = sectionOf(rule.id);
    if (
      Object.hasOwn(card.sections, section) &&
      sectionOf(card.rules[i - 1]?.id ?? "") !== section
    ) {
      lines.push(`${section} ${card.sections[section]}`);
    }
    lines.push(renderKnowledge([rule]));
  });
  return lines.join("\n");
}

/**
 * The rule a review cites. A section's id, as reviews written before the split cite it, stands
 * for the whole section: its title, and its rules' bodies one after another.
 */
export function ruleById(card: SystemCard, id: string): KnowledgeEntry | null {
  const rule = card.rules.find((r) => r.id === id);
  if (rule) {
    return rule;
  }
  if (!Object.hasOwn(card.sections, id)) {
    return null;
  }
  const body = card.rules
    .flatMap((r) => (sectionOf(r.id) === id ? [`${r.title}：${r.body}`] : []))
    .join(" ");
  return { id, title: card.sections[id], body };
}

/**
 * The system Funbridge's robots play in East-West, whatever the user picks for North-South.
 * Funbridge publishes the outline only (https://funbridge.com/faq/playing-conventions): always
 * "5-card major" at intermediate level, leads fourth best against notrump and "pair-impair" against
 * a suit, direct signals. The details are the French Federation's SEF 2024 and its lead rules
 * (Ph. Cronier, "La signalisation", Cahiers de l'Université du Bridge 1).
 */
export const FUNBRIDGE_OPPONENTS = `Funbridge robots, "5-card major" (Majeure cinquième: the French Federation's SEF) at intermediate level
Points: HCP plus one length point for each card beyond the fourth in a suit (HL). Open with 12 HCP or 13 HL.
Openings: 1H and 1S show five or more cards. 1C and 1D are the better minor with three or more: 1D with four of each, 1C with three of each; 1D has four or more unless the hand is 4-4-3-2. 1NT: 15-17 HL balanced and may hold a five-card major (5-3-3-2). 2C: "fort indéterminé", forcing one round: 22-23 balanced, a very strong one-suiter, or a very strong 5-5 in the majors; 2D is the forced relay. 2D: game forcing, 24+ HL or about nine tricks. 2H and 2S: weak, a six-card suit, 5-10 HCP. 2NT: 20-21 balanced. Three of a suit: preempt, seven cards, 6-10 HCP.
After 1H or 1S: a single raise shows three or more trumps and 6-10. 2NT ("2SA fitté") shows three trumps and 11-12; opener bids three of the major with a minimum. A jump raise shows four trumps and 11-12, invitational. Four of the major: preemptive, five trumps, under 8 HCP. 1NT: 6-10 without a fit, not forcing. A new suit at the two level: four or more cards, 11+, forcing one round, not to game. A double jump in a new suit is a splinter: a four-card fit, game values, a singleton or void there. After a passed hand, 2C over a third- or fourth-seat 1H/1S is Drury: a fit and 10-11.
After 1C or 1D: suits are bid up the line at the one level; 1NT 6-10; a new suit at the two level 11+ and forcing.
After 1NT: 2C Stayman (2D none, 2H, 2S, 2NT both majors). 2D and 2H are transfers ("Texas") to hearts and spades, five or more cards. 2S is a transfer to clubs, 3C a transfer to diamonds. 2NT invites game, 3NT is to play, 4NT invites slam. After 2NT: 3C Stayman, 3D and 3H transfers.
Later rounds: after opener's 1NT rebid, responder's 2C (Roudi) is an artificial checkback asking about three-card support and strength. The third suit and the fourth suit are forcing.
Defensive bidding: an overcall at the one level shows five or more cards and 8-18 HL; a jump overcall is weak, six cards, about 6-10. 1NT over their opening: 16-18 HCP with a stopper; partner responds as over a 1NT opening. A takeout double is short in their suit with support for the others, or very strong (19+ HL). Two-suiters: a cuebid of their minor shows both majors, of their major the other major and a minor, both five-five; a jump to 2NT shows the two lowest unbid suits.
Competitive bidding: after an opening and an overcall, responder's double (Spoutnik) is not for penalty: it shows values and usually the unbid major or majors.
Slam: Blackwood with five key cards.
Leads against notrump: top of a sequence of three honors (or two touching with the next one close below); otherwise fourth best from a suit headed by an honor (the ten counts), the middle card from three headed by an honor, the second highest from four or more small cards, the highest from three small cards.
Leads against a suit, and in partner's suit at any contract: top of two touching cards that include an honor (A from AK, K from AK doubleton). Otherwise "pair-impair" (count): the lowest from an odd number of cards; the top of a doubleton; from four, the third best with an honor and the second best without; from six, the fifth best with an honor and the third best without.
Signals: direct; following suit or discarding, a high card encourages and a low card discourages.`;

/** Where the user plays. Funbridge's "the user plays both hands" is assumed here and in buildFacts. */
export const FUNBRIDGE_RULES = `Funbridge. Partner is a robot that plays the user's system card. Both opponents are robots that play Funbridge's own system, the OPPONENTS' SYSTEM CARD, whatever the user's side plays: read the opponents' calls, leads and signals by that card, the user's and partner's by the user's. When the user's side declares, the user plays declarer's and dummy's cards.`;

/** The learned entries that fit a board: most shared tags first, input order (newest first) on ties. */
export function selectKnowledge(
  entries: Array<LearnedEntry>,
  tags: Array<Tag>,
  limit: number,
): Array<LearnedEntry> {
  return entries
    .flatMap((e) => {
      const n = e.tags.filter((t) => tags.includes(t)).length;
      return n > 0 ? [{ e, n }] : [];
    })
    .sort((a, b) => b.n - a.n)
    .slice(0, limit)
    .map((x) => x.e);
}

export const renderKnowledge = (entries: Array<KnowledgeEntry>) =>
  entries.map((e) => `[${e.id}] ${e.title}: ${e.body}`).join("\n");
