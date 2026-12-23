// The lessons: for each situation one can drill, how to think about it, the system's calls or leads
// at a glance, what goes wrong, and hands to try. Written in the notation of lib/notation.ts. The
// tables and the answers are held against the rules that grade the drills (tests/lessons.test.ts).
// Pure; shared by the pages and the server.
import type { Seat } from "../bridge";
import type { Spec } from "../drill/spec";
import { PRESETS, situationOf } from "../drill/spec";

/** Calls that say much the same, and what they show. */
export interface CallRow {
  calls: Array<string>;
  text: string;
  /** The rule of the system card. */
  rule: string;
}
/** A holding in a suit and the card to lead from it. */
export interface LeadRow {
  held: string;
  lead: string;
  text: string;
  rule: string;
  /** Against which contracts; both when left out. */
  against?: "nt" | "suit";
}

/** A hand to try. The user is South. */
export interface Exercise {
  /** Who made the first of `calls`; everybody before passed. */
  first: Seat;
  calls: Array<string>;
  /** ♠.♥.♦.♣ */
  hand: string;
  /** What is asked when it is not simply the call or the lead. */
  ask?: string;
  choices: Array<string>;
  answer: string;
  why: string;
}

interface Common {
  id: string;
  title: string;
  /** What the lesson is for, in a sentence or two. */
  lead: string;
  /** In the order to think in. */
  steps: Array<{ title: string; text: string }>;
  traps: Array<string>;
  exercises: Array<Exercise>;
}
export interface BidLesson extends Common {
  kind: "bid";
  /** The auctions the table is about; a row belongs to at least one of them. */
  after: Array<Pick<Exercise, "first" | "calls">>;
  table: Array<CallRow>;
}
export interface LeadLesson extends Common {
  kind: "lead";
  table: Array<LeadRow>;
}
export type Lesson = BidLesson | LeadLesson;

export const LESSONS: Array<Lesson> = [
  {
    id: "opening",
    kind: "bid",
    title: "オープンするかどうか",
    lead: "最初のコールで、手の強さと形のおおよそを伝えます。上から順に当てはめれば、オープンは1つに決まります。",
    steps: [
      {
        title: "強さを数える",
        text: "A=4、K=3、Q=2、J=1で数え、12点以上ならオープンします。11点のときは、長い2つのスートの枚数を足して20以上ならオープンします。",
      },
      {
        title: "バランス型で15〜17点なら1NT",
        text: "4-3-3-3、4-4-3-2、5-3-3-2がバランス型です。20〜21点なら2NTです。5枚のメジャーがある手は、1NTではなく1Hか1Sにします。",
      },
      {
        title: "5枚以上のメジャーがあれば、それをビッドする",
        text: "1Hと1Sは5枚以上の約束です。5枚スートが2つあるときは、上のスートから始めます。",
      },
      {
        title: "なければ、長いほうのマイナー",
        text: "4-4なら1D、3-3なら1Cです。マイナーのオープンは3枚のこともあります。",
      },
      {
        title: "弱くても、長いスートがあれば相手の場所を奪う",
        text: "良い6枚スートで5〜11点なら2D・2H・2S、7枚なら3レベルから始めます。",
      },
    ],
    after: [{ first: "S", calls: [] }],
    table: [
      { calls: ["1NT"], text: "15〜17点のバランス型", rule: "S2-1" },
      { calls: ["2NT"], text: "20〜21点のバランス型", rule: "S2-1" },
      { calls: ["1H", "1S"], text: "5枚以上、12点以上", rule: "S1-1" },
      { calls: ["1D", "1C"], text: "5枚メジャーなし。長いほうのマイナー", rule: "S1-2" },
      { calls: ["2C"], text: "22点以上の強い手（♣とは関係ない）", rule: "S3-1" },
      { calls: ["2D", "2H", "2S"], text: "良い6枚スートの弱い手", rule: "S3-2" },
      { calls: ["3C", "3D", "3H", "3S"], text: "7枚スートの弱い手", rule: "S3-3" },
    ],
    traps: [
      "4枚のメジャーでオープンしない。4-4-3-2で♠と♥が4枚ずつなら、♦が3枚でも1Dです。",
      "18〜19点のバランス型は、1NTでも2NTでもありません。スートでオープンして、次に2NTへジャンプします。",
    ],
    exercises: [
      {
        first: "S",
        calls: [],
        hand: "AK5.KQ4.K96.J432",
        choices: ["1C", "1NT", "2NT"],
        answer: "1NT",
        why: "16点で4-3-3-3のバランス型です。1Cでは強さが伝わりません。[S2-1]",
      },
      {
        first: "S",
        calls: [],
        hand: "KJ84.AQ93.K72.65",
        choices: ["1C", "1D", "1H"],
        answer: "1D",
        why: "13点でオープンします。♥は4枚なので1Hとは言えません。長いほうのマイナーは、3枚の♦です。[S1-2]",
      },
      {
        first: "S",
        calls: [],
        hand: "AQ964.KJ852.7.K4",
        choices: ["1H", "1S", "Pass"],
        answer: "1S",
        why: "5枚スートが2つなら上から始めます。次に♥をビッドすれば、パートナーは2レベルのまま選べます。[S1-2]",
      },
      {
        first: "S",
        calls: [],
        hand: "KQT52.AJ764.J3.5",
        choices: ["Pass", "1S", "2S"],
        answer: "1S",
        why: "11点ですが、11+5+5=21で20を超えます。形が強さを補うのでオープンします。[S1-1]",
      },
      {
        first: "S",
        calls: [],
        hand: "74.KQJ985.Q83.62",
        choices: ["Pass", "1H", "2H"],
        answer: "2H",
        why: "8点では1Hに足りませんが、♥KQJ985は良い6枚です。相手より先に2Hで場所を奪います。[S3-2]",
      },
    ],
  },
  {
    id: "respond-1nt",
    kind: "bid",
    title: "1NTへの応答",
    lead: "1NTは15〜17点と狭いので、合計点はあなたにだけ見えています。どこで止まるかは、あなたが決めます。",
    steps: [
      {
        title: "ゲームに届くかを数える",
        text: "3NTや4H・4Sの目安は、2人で25点です。0〜7点ならゲームはなし、8〜9点なら誘う、10点以上ならゲームまで進みます。",
      },
      {
        title: "5枚以上のメジャーは、弱くてもトランスファー",
        text: "2Dは♥、2Hは♠を5枚以上持つ合図です。強い手がディクレアラーになり、リードを受けやすくなります。点数の下限はありません。",
      },
      {
        title: "4枚のメジャーは、8点以上なら2Cで聞く",
        text: "4-4のフィットが見つかればメジャー、なければNTです。4-3-3-3の手はラフで得をしにくいので、聞かずにNTで進みます。",
      },
      {
        title: "どちらもなければNT",
        text: "8〜9点は2NTで誘い、10点以上は3NTです。",
      },
      {
        title: "弱くて長いマイナーは2S",
        text: "6枚以上のマイナーで8点以下なら、2Sでパートナーに3Cを言わせます。♦が長ければ3Dに直します。",
      },
    ],
    after: [{ first: "N", calls: ["1NT", "Pass"] }],
    table: [
      { calls: ["2C"], text: "4枚のメジャーを聞く。8点以上", rule: "S4-1" },
      { calls: ["2D"], text: "♥が5枚以上。パートナーは2Hと答える", rule: "S4-2" },
      { calls: ["2H"], text: "♠が5枚以上。パートナーは2Sと答える", rule: "S4-2" },
      { calls: ["2S"], text: "6枚以上のマイナーで、弱い手", rule: "S4-3" },
      { calls: ["3C", "3D"], text: "6枚のマイナーで、3NTへ誘う", rule: "S4-4" },
      { calls: ["4NT"], text: "15〜17点で、6NTへ誘う", rule: "S4-5" },
    ],
    traps: [
      "2Hを♥のつもりで言わない。♠のトランスファーです。",
      "弱い手で2Cを使わない。答えのあとに、安全に止まる場所がありません。",
      "弱い5枚メジャーを「点がないから」とパスしない。切り札にしたほうが、手の弱い側でもトリックが取れます。",
    ],
    exercises: [
      {
        first: "N",
        calls: ["1NT", "Pass"],
        hand: "J9863.72.Q84.T53",
        choices: ["Pass", "2H", "2S"],
        answer: "2H",
        why: "3点でも、5枚の♠ならトランスファーです。パートナーの2Sにパスします。[S4-2]",
      },
      {
        first: "N",
        calls: ["1NT", "Pass"],
        hand: "KQ84.J2.A763.T95",
        choices: ["2C", "2NT", "3NT"],
        answer: "2C",
        why: "10点でゲームには届きます。4枚の♠があるので、4-4のフィットを先に探します。[S4-1]",
      },
      {
        first: "N",
        calls: ["1NT", "Pass"],
        hand: "KQ3.AT74.JT9.JT8",
        choices: ["2C", "2NT", "3NT"],
        answer: "3NT",
        why: "11点でゲームです。♥は4枚ですが、4-3-3-3ではラフの得がほとんどないので、まっすぐ3NTにします。",
      },
      {
        first: "N",
        calls: ["1NT", "Pass"],
        hand: "Q95.K84.KJ73.962",
        choices: ["Pass", "2NT", "3NT"],
        answer: "2NT",
        why: "9点なので合計は24〜26点です。パートナーが上限ならゲーム、下限ならここで止まります。",
      },
      {
        first: "N",
        calls: ["1NT", "Pass"],
        hand: "84.73.KT9842.J65",
        choices: ["Pass", "2D", "2S"],
        answer: "2S",
        why: "2Dは♥の合図になってしまいます。2Sと言い、3Cに3Dと直して止まります。[S4-3]",
      },
    ],
  },
  {
    id: "respond-major",
    kind: "bid",
    title: "メジャーのオープンへの応答",
    lead: "パートナーの1Hと1Sは5枚以上です。3枚あれば、もう8枚のフィットが見つかっています。",
    steps: [
      {
        title: "まず、3枚以上のサポートがあるかを見る",
        text: "あれば切り札は決まりです。残る仕事は、強さをレイズの高さで伝えることだけです。",
      },
      {
        title: "強さで高さを決める",
        text: "6〜9点なら2レベル、10〜12点なら3レベルに上げます。13点以上で4枚サポートなら2NTで、ゲームまで止まれないと伝えます。",
      },
      {
        title: "弱くても、5枚サポートとショートスートなら4レベル",
        text: "10枚の切り札は、点がなくてもトリックになります。相手が入る前に場所をふさぎます。",
      },
      {
        title: "サポートがなければ、新しいスートか1NT",
        text: "1Hには、4枚の♠があれば6点から1Sです。10点以上なら2レベルの新しいスート、6〜9点で行き場がなければ1NTです。",
      },
    ],
    after: [
      { first: "N", calls: ["1H", "Pass"] },
      { first: "N", calls: ["1S", "Pass"] },
    ],
    table: [
      { calls: ["2H", "2S"], text: "同じスートへのレイズ。3枚以上で6〜10点", rule: "S5-4" },
      { calls: ["3H", "3S"], text: "3枚以上で10〜12点。ゲームへ誘う", rule: "S5-5" },
      { calls: ["2NT"], text: "4枚以上で13点以上。ゲームまで進む", rule: "S5-6" },
      { calls: ["4H", "4S"], text: "5枚以上とショートスートの弱い手", rule: "S5-8" },
      { calls: ["1S"], text: "1Hに対して。4枚以上で6点以上", rule: "S5-1" },
      { calls: ["2C", "2D"], text: "4枚以上で10点以上", rule: "S5-3" },
      { calls: ["3NT"], text: "強いバランス型で、サポートは2〜3枚", rule: "S5-7" },
      { calls: ["1NT"], text: "サポートがなく、6〜9点", rule: "S5-2" },
    ],
    traps: [
      "1NTはバランス型の約束ではありません。サポートがなく、2レベルに行く力もない手の受け皿です。",
      "強い手で、いきなり4H・4Sに上げない。弱い手の合図なので、スラムを逃します。",
    ],
    exercises: [
      {
        first: "N",
        calls: ["1S", "Pass"],
        hand: "Q84.K973.J62.Q85",
        choices: ["1NT", "2S", "3S"],
        answer: "2S",
        why: "3枚の♠で8枚フィットです。8点なので、2レベルのレイズで十分です。[S5-4]",
      },
      {
        first: "N",
        calls: ["1H", "Pass"],
        hand: "85.KJ4.AQ73.J962",
        choices: ["2H", "3H", "4H"],
        answer: "3H",
        why: "11点で3枚サポートです。ゲームには少し足りないかもしれないので、3Hで判断を任せます。[S5-5]",
      },
      {
        first: "N",
        calls: ["1S", "Pass"],
        hand: "KJ84.A5.KQ73.962",
        choices: ["2NT", "3S", "4S"],
        answer: "2NT",
        why: "4枚サポートで13点です。3Sでは止まられ、4Sでは弱い手に見えます。2NTならゲームまで進めます。[S5-6]",
      },
      {
        first: "N",
        calls: ["1H", "Pass"],
        hand: "KJ85.72.Q964.J83",
        choices: ["Pass", "1S", "1NT"],
        answer: "1S",
        why: "7点で♥のサポートはありません。4枚の♠は、1レベルで見せられます。[S5-1]",
      },
      {
        first: "N",
        calls: ["1S", "Pass"],
        hand: "8.K952.A4.KQJ863",
        choices: ["1NT", "2C", "2H"],
        answer: "2C",
        why: "13点あるので、9点までの1NTでは弱すぎます。1Sへの2Hは5枚の約束なので、まず長い♣を2レベルで見せます。[S5-3]",
      },
    ],
  },
  {
    id: "respond-minor",
    kind: "bid",
    title: "マイナーのオープンへの応答",
    lead: "1Cと1Dのあとは、まずメジャーの4-4フィットを探します。マイナーのゲームは遠いので、レイズは後回しです。",
    steps: [
      {
        title: "4枚以上のスートを、下から順に見せる",
        text: "6点以上あれば、1レベルでビッドします。4枚のスートが2つなら安いほうからです。長さが違えば、長いほうを先に見せます。",
      },
      {
        title: "4枚メジャーがなければNT",
        text: "6〜10点なら1NT、13〜15点なら2NT、16〜18点なら3NTです。2NTと3NTはバランス型に限ります。",
      },
      {
        title: "マイナーが長く、ほかにないときだけレイズ",
        text: "1Dには4枚、1Cには5枚で上げます。6〜9点なら2レベル、10〜12点なら3レベルです。",
      },
    ],
    after: [
      { first: "N", calls: ["1C", "Pass"] },
      { first: "N", calls: ["1D", "Pass"] },
    ],
    table: [
      { calls: ["1D", "1H", "1S"], text: "4枚以上で6点以上。上限はない", rule: "S6-2" },
      { calls: ["1NT"], text: "4枚メジャーがなく、6〜10点", rule: "S6-4" },
      { calls: ["2NT"], text: "4枚メジャーがなく、13〜15点のバランス型", rule: "S6-4" },
      { calls: ["3NT"], text: "同じ形で16〜18点", rule: "S6-4" },
      { calls: ["2C", "2D"], text: "同じマイナーへのレイズ。6〜10点", rule: "S6-3" },
      { calls: ["3C", "3D"], text: "同じマイナーへのレイズ。10〜12点", rule: "S6-3" },
    ],
    traps: [
      "♥と♠が4枚ずつなら1Hからです。1Sと言うと、♥のフィットを見落とします。",
      "強い手でも、最初の新しいスートはジャンプしません。1レベルの新しいスートは、パートナーがパスできない約束です。",
    ],
    exercises: [
      {
        first: "N",
        calls: ["1C", "Pass"],
        hand: "KJ73.Q964.84.K52",
        choices: ["1H", "1S", "1NT"],
        answer: "1H",
        why: "4枚のメジャーが2つなら下からです。パートナーに4枚の♠があれば、次に1Sと言ってくれます。[S6-2]",
      },
      {
        first: "N",
        calls: ["1D", "Pass"],
        hand: "KQ964.J853.7.K84",
        choices: ["1H", "1S", "1NT"],
        answer: "1S",
        why: "5枚の♠と4枚の♥では、長いほうが先です。[S6-2]",
      },
      {
        first: "N",
        calls: ["1D", "Pass"],
        hand: "K84.J95.Q62.Q973",
        choices: ["1NT", "2C", "2D"],
        answer: "1NT",
        why: "8点で4枚メジャーがありません。2Cには10点が必要で、2Dには♦が1枚足りません。[S6-4]",
      },
      {
        first: "N",
        calls: ["1D", "Pass"],
        hand: "72.K85.KJ964.T83",
        choices: ["1NT", "2D", "3D"],
        answer: "2D",
        why: "メジャーがなく、♦が5枚で7点です。1NTより、フィットのある♦のほうが安全です。[S6-3]",
      },
      {
        first: "N",
        calls: ["1C", "Pass"],
        hand: "KJ4.QJ5.K73.K942",
        choices: ["1NT", "2NT", "3NT"],
        answer: "2NT",
        why: "13点のバランス型で、4枚メジャーがありません。1NTは10点までなので、ゲームを逃します。[S6-4]",
      },
    ],
  },
  {
    id: "rebid",
    kind: "bid",
    title: "オープンしたあとのリビッド",
    lead: "オープンは12〜21点と広いままです。2回目のコールで、強さを3つの段階のどれかに絞ります。",
    steps: [
      {
        title: "自分の段階を決める",
        text: "15点までがミニマム、16〜18点がミディアム、19〜21点がマキシマムです。ジャンプの大きさで段階を伝えます。",
      },
      {
        title: "応答のメジャーに4枚あれば、レイズ",
        text: "15点までなら2レベル、16〜18点なら3レベル、19点以上なら4レベルです。",
      },
      {
        title: "1レベルで見せられるスートがあれば、見せる",
        text: "1D–1Hのあとの4枚の♠のように、安いうちに見せます。",
      },
      {
        title: "バランス型ならNT",
        text: "12〜14点なら1NT、18〜19点なら2NTです。15〜17点なら、最初に1NTでオープンしているはずです。",
      },
      {
        title: "残りは、2つ目のスートか6枚スート",
        text: "4枚以上の下のスートを2レベルで見せるか、6枚あればオープンしたスートを繰り返します。16点以上の6枚スートは、3レベルへジャンプします。",
      },
    ],
    after: [
      { first: "S", calls: ["1D", "Pass", "1H", "Pass"] },
      { first: "S", calls: ["1H", "Pass", "1S", "Pass"] },
    ],
    table: [
      { calls: ["2H", "2S"], text: "応答のスートに4枚。15点まで", rule: "S7-1" },
      { calls: ["3H", "3S"], text: "応答のスートに4枚。16〜18点", rule: "S7-2" },
      { calls: ["4H", "4S"], text: "応答のスートに4枚。19〜21点", rule: "S7-3" },
      { calls: ["1NT"], text: "ミニマムのバランス型", rule: "S7-1" },
      { calls: ["2NT"], text: "18〜19点のバランス型", rule: "S7-3" },
      { calls: ["2C", "2D"], text: "2つ目のスート、または6枚の繰り返し", rule: "S7-1" },
    ],
    traps: [
      "5枚しかないスートを、すぐに繰り返さない。6枚あると思われます。",
      "応答が1レベルの新しいスートなら、パスはできません。相手の強さに上限がないからです。",
    ],
    exercises: [
      {
        first: "S",
        calls: ["1D", "Pass", "1H", "Pass"],
        hand: "K5.KJ73.AQ964.82",
        choices: ["1NT", "2D", "2H"],
        answer: "2H",
        why: "4-4の♥フィットです。13点なので2レベルで伝えます。[S7-1]",
      },
      {
        first: "S",
        calls: ["1D", "Pass", "1H", "Pass"],
        hand: "KJ84.73.AQ95.K62",
        choices: ["1S", "1NT", "2D"],
        answer: "1S",
        why: "バランス型ですが、4枚の♠を1レベルで見せられます。1NTと言うと♠のフィットが隠れます。[S7-1]",
      },
      {
        first: "S",
        calls: ["1H", "Pass", "1S", "Pass"],
        hand: "Q5.AJ964.K83.K72",
        choices: ["1NT", "2C", "2H"],
        answer: "1NT",
        why: "13点の5-3-3-2です。♥は5枚しかないので繰り返さず、形と強さを1NTで伝えます。[S7-1]",
      },
      {
        first: "S",
        calls: ["1H", "Pass", "1S", "Pass"],
        hand: "KQ84.AQJ73.KJ.62",
        choices: ["2S", "3S", "4S"],
        answer: "3S",
        why: "4枚サポートで16点です。2Sは15点まで、4Sは19点からなので、その間の3Sで伝えます。[S7-2]",
      },
      {
        first: "S",
        calls: ["1D", "Pass", "1H", "Pass"],
        hand: "AQ5.K4.AKJ73.Q85",
        choices: ["1NT", "2NT", "3NT"],
        answer: "2NT",
        why: "19点のバランス型は、最初の1NTには強すぎた手です。ジャンプの2NTで伝えます。[S7-3]",
      },
    ],
  },
  {
    id: "after-overcall",
    kind: "bid",
    title: "割り込まれたあとの応答",
    lead: "相手のオーバーコールで場所は減りますが、ダブルと相手のスートという新しい言葉が増えます。",
    steps: [
      {
        title: "サポートがあれば、早く上げる",
        text: "相手も競ってきます。3枚サポートで6〜9点なら2レベル、10〜12点なら3レベルまで、フィットをすぐ伝えます。",
      },
      {
        title: "強いサポートは、相手のスートをビッドする",
        text: "相手のスートのビッドは、サポートとゲームの強さを示します。ただのジャンプは12点までなので、区別できます。",
      },
      {
        title: "見せたいメジャーが4枚なら、ダブル",
        text: "この場面のダブルは罰ではなく、まだ出ていないメジャーを4枚持つ合図です。",
      },
      {
        title: "5枚以上で強ければ、自分のスート",
        text: "1レベルなら6点から、2レベルなら11点からです。",
      },
      {
        title: "相手のスートを止められるなら1NT",
        text: "7〜11点で、相手のスートにAや、Kと小さいカードがある手です。",
      },
    ],
    after: [
      { first: "N", calls: ["1H", "1S"] },
      { first: "N", calls: ["1D", "1S"] },
      { first: "N", calls: ["1C", "1H"] },
    ],
    table: [
      { calls: ["X"], text: "出ていないメジャーを4枚。6点以上", rule: "S13-2" },
      { calls: ["2S", "2H"], text: "相手のスートなら、サポートとゲームの強さ", rule: "S13-3" },
      { calls: ["2H", "2D"], text: "パートナーのスートへのレイズ。6〜9点", rule: "S13-1" },
      { calls: ["3H", "3D"], text: "パートナーのスートへのジャンプ。10〜12点", rule: "S13-1" },
      { calls: ["1S"], text: "1C–1Hのあと。5枚以上で6点以上", rule: "S13-1" },
      { calls: ["2C", "2D"], text: "5枚以上の新しいスート。11点以上", rule: "S13-1" },
    ],
    traps: [
      "2レベルの新しいスートに6〜9点で進まない。強い手だと思われます。4枚のメジャーならダブルです。",
      "無理に何か言わなくてもかまいません。パートナーには、もう一度コールの番が来ます。",
    ],
    exercises: [
      {
        first: "N",
        calls: ["1H", "1S"],
        hand: "8532.K74.A62.T53",
        choices: ["Pass", "2H", "3H"],
        answer: "2H",
        why: "7点ですが3枚サポートがあります。パスすると、フィットを伝えないまま競り負けます。3Hには3点ほど足りません。[S13-1]",
      },
      {
        first: "N",
        calls: ["1D", "1S"],
        hand: "84.KQ73.K52.J964",
        choices: ["X", "1NT", "2H"],
        answer: "X",
        why: "♥は4枚です。2Hは5枚で11点以上なので、ダブルで4枚を示します。[S13-2]",
      },
      {
        first: "N",
        calls: ["1H", "1S"],
        hand: "A5.KJ84.KQ73.962",
        choices: ["2S", "3H", "4H"],
        answer: "2S",
        why: "13点と4枚サポートでゲームの強さです。3Hは12点までなので、相手のスートで区別します。[S13-3]",
      },
      {
        first: "N",
        calls: ["1D", "1S"],
        hand: "KJ5.Q74.Q83.J962",
        choices: ["Pass", "X", "1NT"],
        answer: "1NT",
        why: "9点で♠KJ5が相手のスートを止めています。♥は3枚なので、ダブルではありません。",
      },
      {
        first: "N",
        calls: ["1C", "1H"],
        hand: "AT963.74.KJ5.983",
        choices: ["Pass", "X", "1S"],
        answer: "1S",
        why: "♠は5枚です。ダブルは4枚、1Sは5枚と使い分けます。[S13-1]",
      },
    ],
  },
  {
    id: "overcall",
    kind: "bid",
    title: "オーバーコールとダブル",
    lead: "相手がオープンしたら、点数より先に形を見ます。長いスートがあるのか、残り3つのスートがそろっているのかで、言い方が変わります。",
    steps: [
      {
        title: "良い5枚スートなら、オーバーコール",
        text: "1レベルなら8点ほどから入れます。2レベルはオープンできる強さと、6枚か良い5枚が目安です。",
      },
      {
        title: "相手のスートが短く、ほかがそろえばダブル",
        text: "12点以上で、相手のスートが2枚以下、残りのスートが3枚以上の形です。パートナーに選んでもらいます。",
      },
      {
        title: "15〜18点のバランス型なら1NT",
        text: "相手のスートを止められることが条件です。",
      },
      {
        title: "弱くて長いスートは、ジャンプ",
        text: "良い6枚で11点以下なら、1つ飛ばして入ります。オープンのウィーク2と同じ考え方です。",
      },
      {
        title: "18点以上は、まずダブル",
        text: "ただのオーバーコールは17点ほどまでです。ダブルのあとに自分のスートを言えば、強い手と伝わります。",
      },
    ],
    after: [
      { first: "E", calls: ["1D"] },
      { first: "E", calls: ["1S"] },
    ],
    table: [
      { calls: ["1H", "1S"], text: "良い5枚以上。8〜17点", rule: "S12-1" },
      { calls: ["2C", "2D", "2H"], text: "6枚か良い5枚で、オープンできる強さ", rule: "S12-1" },
      { calls: ["X"], text: "12点以上で、残りの3スートに3枚以上", rule: "S12-1" },
      { calls: ["1NT"], text: "15〜18点のバランス型で、相手のスートを止める", rule: "S12-2" },
      { calls: ["2S", "3C"], text: "ジャンプは、良い6枚の弱い手", rule: "S12-3" },
      { calls: ["2NT"], text: "出ていない下の2スートが5枚ずつ", rule: "S12-4" },
    ],
    traps: [
      "相手のスートに長さがある12点の手は、パスで正しいことがよくあります。",
      "弱い5枚のマイナーで2レベルに入らない。ダブルされると大きく負けます。",
    ],
    exercises: [
      {
        first: "E",
        calls: ["1D"],
        hand: "AQJ84.K63.72.T85",
        choices: ["Pass", "X", "1S"],
        answer: "1S",
        why: "10点ですが、♠AQJ84は良い5枚です。リードの目印にもなります。[S12-1]",
      },
      {
        first: "E",
        calls: ["1D"],
        hand: "KJ84.AQ73.5.K962",
        choices: ["Pass", "X", "1H"],
        answer: "X",
        why: "♦が1枚で、残りの3スートが4枚ずつ、13点です。ダブルの見本のような手です。[S12-1]",
      },
      {
        first: "E",
        calls: ["1H"],
        hand: "AQ5.KJ4.K973.A62",
        choices: ["X", "1NT", "2D"],
        answer: "1NT",
        why: "17点のバランス型で、♥KJ4が止めています。♥が3枚あるので、ダブルには向きません。[S12-2]",
      },
      {
        first: "E",
        calls: ["1S"],
        hand: "83.K95.KJ764.Q52",
        choices: ["Pass", "X", "2D"],
        answer: "Pass",
        why: "9点で♦も5枚だけです。2レベルに入るには足りません。",
      },
      {
        first: "E",
        calls: ["1C"],
        hand: "KQJ974.83.T65.72",
        choices: ["Pass", "1S", "2S"],
        answer: "2S",
        why: "6点の良い6枚スートです。ジャンプで弱さと長さを一度に伝え、場所も奪います。[S12-3]",
      },
    ],
  },
  {
    id: "lead-3nt",
    kind: "lead",
    title: "3NTへのリード",
    lead: "NTでは長いスートがトリックになります。ディクレアラーより先に、自分たちの長いスートを育てる競走です。",
    steps: [
      {
        title: "パートナーのビッドしたスートがあれば、それを選ぶ",
        text: "パートナーに長さがあると分かっている、いちばん確かな場所です。",
      },
      {
        title: "なければ、自分のいちばん長いスート",
        text: "相手がビッドしたスートは避けます。オークションにメジャーが出ていなければ、相手はメジャーが短いことが多く、狙い目です。",
      },
      {
        title: "弱すぎる手なら、パートナーの長いスートを探す",
        text: "スートを育てても、あとで手に入る道がなければ取れません。その場合は、出ていないメジャーを試します。",
      },
      {
        title: "スートの中のカードは、約束で決まる",
        text: "下の表のとおりに出せば、パートナーが残りの枚数とオナーを読めます。",
      },
    ],
    table: [
      {
        held: "KJ852",
        lead: "5",
        text: "オナーのある4枚以上は、上から4番目",
        rule: "L1",
        against: "nt",
      },
      { held: "QJT7", lead: "Q", text: "3枚続いていれば、いちばん上", rule: "L4", against: "nt" },
      {
        held: "KQ85",
        lead: "5",
        text: "続きが2枚だけなら、上から4番目",
        rule: "L1",
        against: "nt",
      },
      { held: "KJT6", lead: "J", text: "途中から続くなら、続きのいちばん上", rule: "L5" },
      { held: "9853", lead: "8", text: "オナーがなければ、上から2番目", rule: "L2" },
      { held: "852", lead: "8", text: "小さい3枚は、いちばん上", rule: "L3", against: "nt" },
      { held: "Q83", lead: "3", text: "オナーのある3枚は、いちばん下", rule: "L3" },
      { held: "94", lead: "9", text: "2枚なら上から", rule: "L6" },
    ],
    traps: [
      "KやQを「取れそうだから」と先に出さない。小さいカードで始めれば、同じスートをもう一度攻められます。",
      "相手がビッドしたスートから始めない。相手のトリックを育てる手伝いになります。",
    ],
    exercises: [
      {
        first: "E",
        calls: ["1NT", "Pass", "3NT", "Pass", "Pass", "Pass"],
        hand: "84.KJ752.T96.Q83",
        choices: ["HK", "H5", "DT"],
        answer: "H5",
        why: "いちばん長い♥から、上から4番目の♥5です。♥Kを出すと、パートナーにAかQがあっても続きが取りにくくなります。[L1]",
      },
      {
        first: "E",
        calls: ["1NT", "Pass", "3NT", "Pass", "Pass", "Pass"],
        hand: "QJT73.85.K62.974",
        choices: ["SQ", "S7", "H8"],
        answer: "SQ",
        why: "♠QJTと3枚続いています。上から出せば、相手に安いトリックを渡しません。[L4]",
      },
      {
        first: "E",
        calls: ["1NT", "Pass", "3NT", "Pass", "Pass", "Pass"],
        hand: "KQ85.73.J964.T82",
        ask: "♠からリードすると決めました。どのカードですか？",
        choices: ["SK", "S8", "S5"],
        answer: "S5",
        why: "NTに対する♠KQ85は、続きが2枚だけです。3枚目の支えがないので、上から4番目を出します。[L4]",
      },
      {
        first: "E",
        calls: ["1NT", "Pass", "3NT", "Pass", "Pass", "Pass"],
        hand: "KJT64.Q5.863.972",
        ask: "♠からリードすると決めました。どのカードですか？",
        choices: ["SK", "SJ", "S6"],
        answer: "SJ",
        why: "♠JTが途中で続いています。♠Jを出せば、Qを追い出しながら♠Kを守れます。[L5]",
      },
    ],
  },
  {
    id: "lead-major",
    kind: "lead",
    title: "4♥・4♠へのリード",
    lead: "切り札があるので、長いスートはすぐ止められます。早く取れるトリックを作り、相手の捨て札の前に取り切ります。",
    steps: [
      {
        title: "続いたオナーがあれば、いちばん安全",
        text: "AKやQJTの上から出せば、失敗しにくく、次のトリックも作れます。",
      },
      {
        title: "パートナーのスートか、短いスート",
        text: "1枚か2枚のスートは、自分の切り札でラフできます。小さい切り札が余っているときに向きます。",
      },
      {
        title: "Aの下からは出さない",
        text: "切り札のあるコントラクトでは、相手の1枚だけのKに取られて、Aが生きないことがあります。Aだけを先に出すのも、Kを助けがちです。",
      },
      {
        title: "決め手がなければ、おとなしく",
        text: "危ない組み合わせのスートを自分から開けず、小さいカードだけのスートか切り札を選びます。",
      },
    ],
    table: [
      { held: "AK64", lead: "A", text: "AKは上から", rule: "L4", against: "suit" },
      { held: "KQ85", lead: "K", text: "2枚続いていれば上から", rule: "L4", against: "suit" },
      { held: "KJT6", lead: "J", text: "途中から続くなら、続きのいちばん上", rule: "L5" },
      { held: "K973", lead: "3", text: "オナーのある4枚以上は、上から4番目", rule: "L1" },
      { held: "852", lead: "2", text: "小さい3枚は、いちばん下", rule: "L3", against: "suit" },
      { held: "84", lead: "8", text: "2枚なら上から", rule: "L6" },
    ],
    traps: [
      "小さい3枚の出し方は、NTと切り札ありで逆です。切り札があるときは、いちばん下です。",
      "切り札に確かなトリックがある手で、無理にラフを狙わない。もともと取れるカードを使うだけになります。",
    ],
    exercises: [
      {
        first: "E",
        calls: ["1S", "Pass", "3S", "Pass", "4S", "Pass", "Pass", "Pass"],
        hand: "73.AK64.J852.T93",
        choices: ["HA", "H4", "D2"],
        answer: "HA",
        why: "♥AKの上からです。1つ取ったうえで、ダミーを見て次を決められます。[L4]",
      },
      {
        first: "E",
        calls: ["1S", "Pass", "3S", "Pass", "4S", "Pass", "Pass", "Pass"],
        hand: "65.AJ74.9832.QJT",
        choices: ["HA", "H4", "CQ"],
        answer: "CQ",
        why: "♥Aは、下からも上からも出したくありません。♣QJTは、何も渡さずに次のトリックを作ります。[L4]",
      },
      {
        first: "E",
        calls: ["1H", "Pass", "3H", "Pass", "4H", "Pass", "Pass", "Pass"],
        hand: "852.Q4.KJ73.T964",
        ask: "♠からリードすると決めました。どのカードですか？",
        choices: ["S8", "S5", "S2"],
        answer: "S2",
        why: "切り札のあるコントラクトで小さい3枚なら、いちばん下です。♠8から出すと、2枚だと思われます。[L3]",
      },
      {
        first: "E",
        calls: ["1S", "Pass", "3S", "Pass", "4S", "Pass", "Pass", "Pass"],
        hand: "A62.84.QT73.J952",
        ask: "♥からリードすると決めました。どのカードですか？",
        choices: ["H8", "H4"],
        answer: "H8",
        why: "2枚なら上からです。♠Aで手に入れるので、パートナーに♥を続けてもらい、3巡目をラフできます。[L6]",
      },
    ],
  },
  {
    id: "lead-part",
    kind: "lead",
    title: "パートスコアへのリード",
    lead: "点は両側に分かれています。1トリックの差が結果を決めるので、相手に安いトリックを渡さないことが大事です。",
    steps: [
      {
        title: "パートナーがビッドしていれば、そのスート",
        text: "パートスコアではパートナーにも点があります。ビッドしたスートは、強さの場所を教えてくれています。",
      },
      {
        title: "続いたオナーがあれば、そこから",
        text: "攻めながら安全です。1NTに対しても、切り札があっても同じです。",
      },
      {
        title: "1NTなら長いスート、切り札があれば危ないスートを避ける",
        text: "KJやAQを含むスートは、相手がそのスートに手をつけるまで待つほうが得なことがあります。",
      },
      {
        title: "カードの選び方は同じ",
        text: "NTなら3NTのとき、切り札があれば4H・4Sのときと同じ約束です。",
      },
    ],
    table: [
      { held: "K4", lead: "K", text: "パートナーのスートの2枚は上から", rule: "L6" },
      { held: "Q73", lead: "3", text: "オナーのある3枚は下から", rule: "L3" },
      { held: "JT98", lead: "J", text: "続いていれば上から", rule: "L4" },
      { held: "A9853", lead: "5", text: "1NTには、上から4番目", rule: "L1", against: "nt" },
      { held: "9742", lead: "7", text: "オナーがなければ、上から2番目", rule: "L2" },
    ],
    traps: [
      "パートナーのスートなら何でも上、ではありません。上から出すのは、2枚のときと続いているときです。",
      "1NTに対して、点が少ないからとあきらめない。相手も合計で20点台前半しかありません。",
    ],
    exercises: [
      {
        first: "N",
        calls: ["1S", "2H", "Pass", "Pass", "Pass"],
        hand: "K4.862.QT73.9854",
        choices: ["SK", "S4", "D3"],
        answer: "SK",
        why: "パートナーのスートが2枚なので、上の♠Kからです。続けて♠4を出し、3巡目をラフできます。[L6]",
      },
      {
        first: "N",
        calls: ["1S", "2H", "Pass", "Pass", "Pass"],
        hand: "Q73.95.J9642.J85",
        choices: ["SQ", "S3", "D4"],
        answer: "S3",
        why: "パートナーのスートですが、オナーのある3枚なのでいちばん下です。♠Qは、相手のオナーを取るために残します。[L3]",
      },
      {
        first: "E",
        calls: ["1NT", "Pass", "Pass", "Pass"],
        hand: "Q5.JT982.A64.973",
        choices: ["HJ", "H8", "SQ"],
        answer: "HJ",
        why: "長くて続いた♥が、攻めても安全なスートです。♦Aで手に戻れるので、育てたあとに取れます。[L4]",
      },
    ],
  },
];

export const findLesson = (id: string): Lesson | null => LESSONS.find((l) => l.id === id) ?? null;

/** The drill on the situation a lesson is about: the two have the same title. */
export const drillOf = (lesson: Lesson): Spec | null =>
  PRESETS.find((p) => p.name === lesson.title)?.spec ?? null;

/** The lesson on the situation of a drill, whatever it asks of the hand. */
export const lessonFor = (spec: Spec): Lesson | null =>
  LESSONS.find((l) => {
    const drill = drillOf(l);
    return drill !== null && situationOf(drill) === situationOf(spec);
  }) ?? null;
