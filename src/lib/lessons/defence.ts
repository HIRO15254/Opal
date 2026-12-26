// The lessons on defence: the opening leads, then the cards that follow. The answers of the latter are
// those of the carding agreements (review/leads.ts) and of the odds (tests/lessons.test.ts).
import type { LeadLesson, PlayLesson } from "./lessons";

export const DEFENCE: Array<LeadLesson | PlayLesson> = [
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
  {
    id: "third-hand",
    kind: "play",
    title: "3番手のカード",
    lead: "パートナーのリードに3番目に出すときの選び方です。目的は、勝つことか、ディクレアラーの絵札を引き出すことです。",
    steps: [
      {
        title: "ダミーが低いカードなら、高いカードを出す",
        text: "ダミーに絵札がないときは、いちばん高いカードを惜しみません。負けても、パートナーのカードが高くなります。",
      },
      {
        title: "同じ強さが並んでいれば、低いほう",
        text: "QJ4ならJ、KQ5ならQです。パートナーは、すぐ上のカードの場所を読めます。[D2]",
      },
      {
        title: "ダミーに絵札が残っていれば、それを見張る",
        text: "ダミーにQが残っているなら、KJ4からはJを出します。Kは、Qを捕まえるために残します。",
      },
      {
        title: "パートナーがもう勝っていれば、合図を送る",
        text: "勝ちにいく必要がないので、そのスートが好きかどうかをカードの高さで伝えます。[D4]",
      },
    ],
    table: [
      {
        when: "K72、ダミー83",
        play: "K",
        text: "出し惜しみすると、ディクレアラーがQやJで取る",
      },
      {
        when: "QJ4、ダミー83",
        play: "J",
        text: "同じ強さなら低いほう [D2]",
      },
      {
        when: "KJ4、ダミーQ83",
        play: "J",
        text: "Kは、ダミーのQの上に残す",
      },
      {
        when: "AJ3、ダミーK85",
        play: "J",
        text: "Aは、ダミーのKを捕まえるために残す",
      },
      {
        when: "QT4、ダミーJ83",
        play: "T",
        text: "Qは、ダミーのJの上に残す",
      },
    ],
    traps: [
      "「Kがもったいない」と低いカードを出さない。ディクレアラーに、いちばん安いトリックを渡します。",
      "KQからKを出さない。パートナーは、Qがディクレアラーにあると思います。",
    ],
    exercises: [
      {
        spot: {
          board: {
            deal: "N:AQT54.T852.K9.63 83.K74.AJ84.Q952 K72.J963.T52.J84 J96.AQ.Q763.AKT7",
            vulnerable: "None",
            contract: "3NT",
            declarer: "W",
            auction: "W\n1NT Pass 3NT Pass\nPass Pass",
            play: "N\nS5 S3 SK -",
          },
          hero: "S",
          unit: "imp",
          card: 3,
        },
        choices: ["SK", "S7", "S2"],
        answer: "SK",
        why: "ダミーに絵札はないので、いちばん高い♠Kです。負けても、ディクレアラーのAかQを使わせます。低いカードでは、安く取られます。",
      },
      {
        spot: {
          board: {
            deal: "N:AT752.Q852.9763. 83.K74.AJ84.Q952 QJ4.J96.T52.K843 K96.AT3.KQ.AJT76",
            vulnerable: "None",
            contract: "3NT",
            declarer: "W",
            auction: "W\n1NT Pass 3NT Pass\nPass Pass",
            play: "N\nS5 S3 SJ -",
          },
          hero: "S",
          unit: "imp",
          card: 3,
        },
        choices: ["SQ", "SJ", "S4"],
        answer: "SJ",
        why: "♠QとJは同じ強さなので、低い♠Jを出します。ディクレアラーがKやAで取れば、パートナーはQの場所を推測できます。[D2]",
      },
      {
        spot: {
          board: {
            deal: "N:T765.Q42.Q93.Q76 Q83.K7.AJ84.T952 KJ4.J963.T52.K84 A92.AT85.K76.AJ3",
            vulnerable: "None",
            contract: "3NT",
            declarer: "W",
            auction: "W\n1NT Pass 3NT Pass\nPass Pass",
            play: "N\nS5 S3 SJ -",
          },
          hero: "S",
          unit: "imp",
          card: 3,
        },
        choices: ["SK", "SJ"],
        answer: "SJ",
        why: "ダミーに♠Qが残っています。♠Jで足りれば、♠KはQを捕まえる位置に残ります。Kを出すと、ダミーのQが勝てるカードになります。",
      },
      {
        spot: {
          board: {
            deal: "N:T764.K42.Q93.K76 K85.Q7.KJ84.T952 AJ3.J963.T52.Q84 Q92.AT85.A76.AJ3",
            vulnerable: "None",
            contract: "3NT",
            declarer: "W",
            auction: "W\n1NT Pass 3NT Pass\nPass Pass",
            play: "N\nS4 S5 SJ -",
          },
          hero: "S",
          unit: "imp",
          card: 3,
        },
        choices: ["SA", "SJ"],
        answer: "SJ",
        why: "ダミーの♠Kはまだ出ていません。♠Jを出し、♠AはKの上に残します。JがQに負けても、Kはもう勝てません。",
      },
      {
        spot: {
          board: {
            deal: "N:K765.Q42.Q93.Q76 J83.K7.AJ84.T952 QT4.J963.T52.K84 A92.AT85.K76.AJ3",
            vulnerable: "None",
            contract: "3NT",
            declarer: "W",
            auction: "W\n1NT Pass 3NT Pass\nPass Pass",
            play: "N\nS5 S3 ST -",
          },
          hero: "S",
          unit: "imp",
          card: 3,
        },
        choices: ["SQ", "ST"],
        answer: "ST",
        why: "ダミーに♠Jが残っています。♠Tで足りるので、♠QはJを捕まえるために残します。",
      },
      {
        spot: {
          board: {
            deal: "N:T6.T42.Q76.JT976 Q983.876.KJ43.A5 74.KQ5.T952.K843 AKJ52.AJ93.A8.Q2",
            vulnerable: "None",
            contract: "4S",
            declarer: "W",
            auction: "W\n1S Pass 2S Pass\n4S Pass Pass Pass",
            play: "N\nH2 H6 HQ -",
          },
          hero: "S",
          unit: "imp",
          card: 3,
        },
        choices: ["HK", "HQ", "H5"],
        answer: "HQ",
        why: "切り札があっても考え方は同じです。♥KとQのうち、低いほうのQを出します。Aで取られれば、パートナーはKの場所が分かります。[D2]",
      },
    ],
  },
  {
    id: "return-suit",
    kind: "play",
    title: "パートナーのスートを返す",
    lead: "手に入ったら、まずパートナーのスートを返します。どのカードで返すかで、残りの枚数も伝わります。",
    steps: [
      {
        title: "まず返すことを考える",
        text: "リードしたスートは、パートナーが育てたいスートです。NTでは、早く続けるほど間に合います。",
      },
      {
        title: "残りが2枚なら、上のカード",
        text: "A84のAで取ったら、8を返します。高いカードが、残りの少ない合図です。[D1]",
      },
      {
        title: "残りが3枚以上なら、元の4枚目",
        text: "A962のAで取ったら、2を返します。低いカードなら、まだ長いと伝わります。[D1]",
      },
      {
        title: "切り札があるときは、短いリードを疑う",
        text: "自分が長く持つスートの低いリードは、1枚だけのことがあります。すぐ返せばラフできます。",
      },
      {
        title: "続けても増えないなら、切り替える",
        text: "ダミーにそのスートの絵札が並んでいるときは、ほかのスートで取る道を探します。",
      },
    ],
    table: [
      {
        when: "A84からAで勝った",
        play: "8",
        text: "残り2枚は上から [D1]",
      },
      {
        when: "A962からAで勝った",
        play: "2",
        text: "残り3枚は、元の4枚目 [D1]",
      },
      {
        when: "自分に6枚、リードは2",
        play: "同じスート",
        text: "パートナーは1枚だけかもしれない",
      },
      {
        when: "ダミーにKQJ",
        play: "ほかのスート",
        text: "続けても、相手のトリックが増えるだけ",
      },
    ],
    traps: [
      "自分の強いスートを、つい先に出さない。1回遅れると、パートナーのスートが間に合いません。",
      "いつも同じカードで返さない。枚数の合図がなければ、パートナーは続けてよいか分かりません。",
    ],
    exercises: [
      {
        spot: {
          board: {
            deal: "N:KJ65.T853.K76.T6 73.K74.AJ84.Q952 A84.J96.T52.K843 QT92.AQ2.Q93.AJ7",
            vulnerable: "None",
            contract: "3NT",
            declarer: "W",
            auction: "W\n1NT Pass 3NT Pass\nPass Pass",
            play: "N\nS5 S3 SA S9\n- - S8 -",
          },
          hero: "S",
          unit: "imp",
          card: 5,
        },
        choices: ["S8", "S4", "HJ"],
        answer: "S8",
        why: "すぐに♠を返します。残りは84の2枚なので、上の♠8です。パートナーは、もう1枚しかないと読めます。[D1]",
      },
      {
        spot: {
          board: {
            deal: "N:QT5.T53.KQ97.T72 73.K74.AJ84.Q953 A962.J96.T52.K84 KJ84.AQ82.63.AJ6",
            vulnerable: "None",
            contract: "3NT",
            declarer: "W",
            auction: "W\n1NT Pass 3NT Pass\nPass Pass",
            play: "N\nS5 S3 SA S8\n- - S2 -",
          },
          hero: "S",
          unit: "imp",
          card: 5,
        },
        choices: ["S9", "S2", "C4"],
        answer: "S2",
        why: "残りは962の3枚です。元の4枚目の♠2を返すと、パートナーは♠がまだ長いと分かります。[D1]",
      },
      {
        spot: {
          board: {
            deal: "N:A965.AT5.962.J62 73.K74.AJT84.Q95 T84.J962.K5.T843 KQJ2.Q83.Q73.AK7",
            vulnerable: "None",
            contract: "3NT",
            declarer: "W",
            auction: "W\n1NT Pass 3NT Pass\nPass Pass",
            play: "N\nS5 S3 ST SK\nD2 D4 DK DQ\n- - S8 -",
          },
          hero: "S",
          unit: "imp",
          card: 9,
        },
        choices: ["S8", "S4", "H2"],
        answer: "S8",
        why: "♦Kで入ったら、迷わず♠に戻ります。残りは84なので、上の♠8です。パートナーの♠は、あと少しで高くなります。[D1]",
      },
      {
        spot: {
          board: {
            deal: "N:96.T862.2.KT9763 QT83.K73.KQJ6.54 74.AJ5.AT9843.J8 AKJ52.Q94.75.AQ2",
            vulnerable: "None",
            contract: "4S",
            declarer: "W",
            auction: "W\n1S Pass 2S Pass\n4S Pass Pass Pass",
            play: "N\nD2 D6 DA D5\n- - D8 -",
          },
          hero: "S",
          unit: "imp",
          card: 5,
        },
        choices: ["S7", "HA", "D8"],
        answer: "D8",
        why: "自分に6枚、ダミーに4枚あるので、♦2は1枚だけの見込みです。すぐに返してラフさせます。♥Aは、もう一度返すための道として残します。",
      },
      {
        spot: {
          board: {
            deal: "N:T962.K632.QT6.62 KQJ5.74.KJ84.Q95 A3.QJT95.952.J84 874.A8.A73.AKT73",
            vulnerable: "None",
            contract: "3NT",
            declarer: "W",
            auction: "W\n1NT Pass 3NT Pass\nPass Pass",
            play: "N\nS2 SJ SA S4\n- - HQ -",
          },
          hero: "S",
          unit: "imp",
          card: 5,
        },
        choices: ["S3", "HQ"],
        answer: "HQ",
        why: "ダミーに♠のKQが残っているので、♠を続けても相手のトリックが増えるだけです。続いた♥のQに切り替えます。",
      },
    ],
  },
  {
    id: "signals",
    kind: "play",
    title: "シグナル",
    lead: "勝ちにいかないカードは、パートナーへの合図になります。高いか低いかの2つだけで、続けるかどうかと枚数を伝えます。",
    steps: [
      {
        title: "誰がリードしたかで、意味が決まる",
        text: "パートナーのリードなら「好きかどうか」、ディクレアラーのリードなら「何枚あるか」です。",
      },
      {
        title: "好きなら高く、続けてほしくなければ低く",
        text: "パートナーがAを出したとき、自分にQがあれば高いカードで歓迎します。[D4]",
      },
      {
        title: "枚数は、偶数なら高く、奇数なら低く",
        text: "2枚か4枚なら高いカードから、3枚か5枚なら、いちばん低いカードです。[D3]",
      },
      {
        title: "捨て札でも、好きなスートを伝える",
        text: "ほしいスートの高いカードを捨てます。トリックになるカードは捨てません。[D4]",
      },
    ],
    table: [
      {
        when: "パートナーのA、自分Q72",
        play: "7",
        text: "Qがあるので続けてほしい [D4]",
      },
      {
        when: "パートナーのA、自分962",
        play: "2",
        text: "続けても取れない [D4]",
      },
      {
        when: "相手のリード、自分84",
        play: "8",
        text: "2枚。偶数は高く [D3]",
      },
      {
        when: "相手のリード、自分872",
        play: "2",
        text: "3枚。奇数はいちばん低く [D3]",
      },
    ],
    traps: [
      "合図のために、勝てるカードを使わない。QやJの代わりに、8や7で足ります。",
      "合図は命令ではありません。パートナーは、ダミーを見て別の判断をすることがあります。",
    ],
    exercises: [
      {
        spot: {
          board: {
            deal: "N:52.AKJ963.5.Q762 QT83.854.KJ6.K54 74.Q72.T9843.J83 AKJ96.T.AQ72.AT9",
            vulnerable: "None",
            contract: "4S",
            declarer: "W",
            auction: "W\n1S Pass 2S Pass\n4S Pass Pass Pass",
            play: "N\nHA H4 H7 -",
          },
          hero: "S",
          unit: "imp",
          card: 3,
        },
        choices: ["HQ", "H7", "H2"],
        answer: "H7",
        why: "♥Qがあるので、続けてほしい場面です。高い♥7で歓迎します。AとKのあとに、Qが3つ目のトリックになります。[D4]",
      },
      {
        spot: {
          board: {
            deal: "N:52.AKT743.5.A962 QT83.QJ5.KJ6.754 74.962.T984.QJ83 AKJ96.8.AQ732.KT",
            vulnerable: "None",
            contract: "4S",
            declarer: "W",
            auction: "W\n1S Pass 2S Pass\n4S Pass Pass Pass",
            play: "N\nHA H5 H2 -",
          },
          hero: "S",
          unit: "imp",
          card: 3,
        },
        choices: ["H9", "H2"],
        answer: "H2",
        why: "♥は小さい3枚で、ダミーにQJがあります。続けるとダミーのカードが高くなるので、いちばん低い♥2で止めます。[D4]",
      },
      {
        spot: {
          board: {
            deal: "N:AT65.Q3.AK973.76 73.K74.J84.KQJT5 J84.J9652.T52.84 KQ92.AT8.Q6.A932",
            vulnerable: "None",
            contract: "3NT",
            declarer: "W",
            auction: "W\n1NT Pass 3NT Pass\nPass Pass",
            play: "N\nS5 S3 SJ SK\nC6 CK C8 C2",
          },
          hero: "S",
          unit: "imp",
          card: 8,
        },
        choices: ["C8", "C4"],
        answer: "C8",
        why: "ディクレアラーが出した♣なので、枚数を伝えます。2枚は上の♣8からです。パートナーは、♣Aをいつまで待てばよいかを決められます。[D3]",
      },
      {
        spot: {
          board: {
            deal: "N:AT65.T82.AKQ93.6 73.K74.J84.KQJT5 J84.J965.T52.872 KQ92.AQ3.76.A943",
            vulnerable: "None",
            contract: "3NT",
            declarer: "W",
            auction: "W\n1NT Pass 3NT Pass\nPass Pass",
            play: "N\nS5 S3 SJ SK\nC6 CK C2 C3",
          },
          hero: "S",
          unit: "imp",
          card: 8,
        },
        choices: ["C8", "C2"],
        answer: "C2",
        why: "同じ場面で、今度は3枚です。奇数なので、いちばん低い♣2を出します。[D3]",
      },
      {
        spot: {
          board: {
            deal: "N:542.AJ93.J7.KJT8 QT83.854.KQ6.654 7.Q72.T984.AQ973 AKJ96.KT6.A532.2",
            vulnerable: "None",
            contract: "4S",
            declarer: "W",
            auction: "W\n1S Pass 2S Pass\n4S Pass Pass Pass",
            play: "N\nDJ DQ D4 D2\nS2 S3 S7 SA\nS5 S8 C9 SK",
          },
          hero: "S",
          unit: "imp",
          card: 12,
        },
        choices: ["HQ", "C9", "C3"],
        answer: "C9",
        why: "切り札がなくなり、捨てる番です。♣にAQがあるので、高い♣9で♣を頼みます。♥Qや♣Qは、取れるかもしれないので残します。[D4]",
      },
    ],
  },
];
