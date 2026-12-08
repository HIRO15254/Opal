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
    body: "A decision is right when sound reasoning from what the player could know then leads to it: own hand, the auction, dummy once it is down, the cards played so far. How the board turned out is not evidence either way: a sound action can lose to the lie of the cards, and a careless one can cost nothing. One or two decisions usually decide a board: find them.",
  },
  {
    id: "F2",
    title: "ハンド評価とレベル",
    body: "HCP: A4 K3 Q2 J1. Open with about 12+ HCP, or when HCP plus the two longest suits reach 20. Combined strength: about 25 for 3NT or four of a major, 28-29 for five of a minor, 33 for a small slam, 37 for a grand slam. With an 8+ card major fit prefer the major to notrump; a 9+ card fit with shortness makes game on fewer HCP. Honors in long suits and in partner's suits are worth more; honors in the opponents' suits in front of the bidder are worth less.",
  },
  {
    id: "F3",
    title: "相手のオークションへの参加",
    body: "One-level overcall: a good 5+ card suit, about 8-16 HCP. Two-level overcall: opening values and a good suit. Takeout double: opening values, shortness in their suit and support for the unbid suits, or a hand too strong to overcall (17+). 1NT overcall: 15-18 balanced with a stopper. In the balancing seat act with about 3 HCP less. Passing an opening hand that has length in the opener's suit and no suitable call is normal, not timid.",
  },
  {
    id: "F4",
    title: "競り合いの判断",
    body: "Law of Total Tricks: compete to the level equal to the side's combined trumps (8 trumps: two level, 9: three level). Bid once more with extra trumps or shape, not with extra HCP in their suits. Double for penalty with trump tricks and misfit; sacrifice only when the penalty is less than their game at the vulnerability.",
  },
  {
    id: "F5",
    title: "スコアリング別の戦略",
    body: "IMPs: making or beating the contract is everything; overtricks and undertricks of 50 are nearly irrelevant, so take safety plays and risk an overtrick to defeat a contract. Bid vulnerable games at about 37%, non-vulnerable at about 45%, small slams at about 50%. Matchpoints: frequency matters; every overtrick counts, minus 200 on a partscore deal is a bottom, and the contract the field reaches is the yardstick.",
  },
  {
    id: "F6",
    title: "ノートランプへのオープニングリード",
    body: "Lead partner's suit if partner bid. Otherwise the longest and strongest unbid suit: fourth best from a broken honor holding, top of a three-card sequence (KQJ, QJT, JT9), top of the touching cards of an interior sequence (KJT: J). Avoid suits the opponents bid, above all declarer's. With a weak hand and no entries, look for partner's suit (an unbid major). From small cards lead a high one so partner does not read an honor.",
  },
  {
    id: "F7",
    title: "スーツコントラクトへのオープニングリード",
    body: "Top of touching honors, partner's suit, or a short suit when holding a trump entry and partner can gain the lead. Do not underlead an ace, and avoid leading an unsupported ace. Lead trumps when declarer will need ruffs in dummy. Lead actively (cash or set up tricks) when dummy has a side suit that will provide discards; lead passively when the auction shows no source of tricks.",
  },
  {
    id: "F8",
    title: "ディフェンスのカードプレイ",
    body: "Second hand low, third hand high with the lowest of touching cards. Cover an honor only when that can promote a trick for the defence. Returning partner's suit: the top card from two remaining, the original fourth best from three or more. Keep the same length as dummy or declarer's known suit when discarding. Follow the partnership's signals (attitude on partner's lead, count on declarer's lead, suit preference when neither matters).",
  },
  {
    id: "F9",
    title: "ディフェンスの計画",
    body: "Count. Declarer's HCP range comes from the auction; 40 minus dummy minus your own leaves declarer plus partner. Count declarer's tricks and the tricks the defence needs. Against notrump, keep establishing the suit the defence started while there is still an entry to the long cards; switching throws away the tempo. Opening a new suit usually costs a trick, and leading declarer's or dummy's long suit sets up their tricks for them. Be active when declarer has a suit ready to run, passive when declarer must break suits alone. Keep aces to capture kings and queens and as entries: cashing them early gives declarer the rest of the suit.",
  },
  {
    id: "F10",
    title: "ノートランプのディクレアラープレイ",
    body: "Count sure winners, then find the extra tricks in the longest combined suit and establish them first, while stoppers in the other suits remain. Hold up with one stopper in the suit led (Rule of 7: 7 minus the cards held in the suit by both hands is the number of hold-ups). Keep the dangerous opponent off lead, and check entries to the long suit before touching it.",
  },
  {
    id: "F11",
    title: "スーツコントラクトのディクレアラープレイ",
    body: "Count losers from the hand with the long trumps, then remove them: ruff in the short trump hand, finesse, or discard on an established side suit. Draw trumps at once unless they are needed for ruffs or as entries. Lose the tricks that must be lost early, while trumps still control the other suits.",
  },
  {
    id: "F12",
    title: "確率とスーツコンビネーション",
    body: "A finesse is 50%. Missing 4 cards: 3-1 50%, 2-2 40%, 4-0 10%. Missing 5: 3-2 68%, 4-1 28%, 5-0 4%. Missing 6: 4-2 48%, 3-3 36%, 5-1 15%. Missing the queen: finesse with 8 cards, play for the drop with 9. Combine chances in an order that keeps the second chance alive, and let the auction and the lead shift the odds (an opening bidder holds most of the missing honors).",
  },
];

/**
 * The user's system card, under the headings of a convention card so that a card read from a file
 * fills the same sections. This one is SAYC as written in the ACBL SAYC System Booklet (rev. 2006).
 */
export const SAYC = `SAYC (ACBL Standard American Yellow Card)
General approach: five-card majors in all seats (a four-card major in third seat is a judgement call). Open the higher of two five- or six-card suits; 1D with 4-4 in the minors, 1C with 3-3. Notrump openings are balanced and may include a five-card suit: 1NT 15-17, 2NT 20-21, 3NT 25-27. 2C is strong and artificial (22+ or the playing equivalent). 2D, 2H, 2S are weak: a six-card suit of reasonable quality, 5-11 HCP. Three- and four-level openings are preempts, within two tricks of the bid vulnerable against not, three at equal vulnerability, four at favourable.
After 1NT: 2C non-forcing Stayman (opener bids 2H with both majors). 2D and 2H are Jacoby transfers; opener may jump to three with 17 and four-card support. 2S makes opener bid 3C, to sign off in a minor. 3C/3D: six-card suit, invitational. 3H/3S: six-card suit, slam interest. 4C Gerber; 4NT invites 6NT. If they double, all of this is on; if they bid, bids are natural and a cuebid replaces Stayman. After 2NT: 3C Stayman, 3D/3H transfers, 4C Gerber, 4NT invitational. After 3NT: 4C Stayman, 4D/4H transfers.
After 1H or 1S: 1S over 1H shows 4+ spades and 6+ points. 1NT 6-9, not forcing. A new suit at the two level shows 10+ points and 4+ cards, and promises another bid below game. Single raise: 3+ support, 6-10. Jump raise: limit, 10-11 with 3+ support. 2NT: Jacoby, a game-forcing raise with 13+ (opener shows a short suit at the three level, a second suit at the four level; without shortness 4M is a minimum, 3NT 15-17, 3M 18+). 3NT: 15-17 balanced with two-card support. 4M: five trumps, a short suit, under 10 HCP. A jump shift is strong and invites slam.
After 1C or 1D: 1D usually shows four (the exception is 4-4-3-2). Suits are bid up the line. Raise 1D with four, 1C with five. 2NT 13-15 and game forcing, 3NT 16-18. There is no forcing minor raise.
Opener's rebid: minimum (13-15): notrump at the lowest level, a single raise (may be three good cards), a new suit at the one level or a lower-ranking one at the two level, or the opening suit again. Medium (16-18): a jump raise, a jump rebid of the suit, or a reverse; a new suit that is not a reverse covers 13-18. Maximum (19-21): a jump in notrump, a double jump raise or rebid, or a jump shift.
Responder's rebid: 6-9 signs off with pass, 1NT or two of a suit already bid. 10-11 invites with 2NT or three of a suit already bid. After opener rebids a suit a new suit is forcing, and the fourth suit may be artificial. After opener's 1NT rebid a new suit at the two level is not forcing; a reverse or a jump shift forces to game. After a two-over-one response a jump raise of opener's first suit is game forcing.
After 2C: 2D is waiting. 2H, 2S, 3C, 3D are natural and game forcing with a five-card suit and 8 points; 2NT is a balanced 8. 2C-2D-2NT shows 22-24 and the 2NT responses apply. After opener rebids a suit the auction is forcing to three of the major or four of the minor.
After a weak two: 2NT is forcing; opener shows a feature (ace or king) with a maximum, rebids the suit with 5-8, or bids 3NT with a maximum and no feature. A raise is to play. A new suit is forcing for one round.
Slam: 4NT is Blackwood (5C 0 or 4 aces, 5D 1, 5H 2, 5S 3); then 5NT asks for kings and promises all the aces. A direct raise of a notrump bid to 4NT is invitational, not Blackwood. 4C over partner's 1NT or 2NT, a notrump rebid included, is Gerber. A jump to 5NT is the grand slam force.
Defensive bidding: an overcall shows 8-16 (stronger hands double first); the only forcing response is a cuebid. 1NT overcall: 15-18 balanced, preferably with a stopper, with Stayman only. Jump overcalls are preemptive. A jump to 2NT shows 5-5 in the two lowest unbid suits. A cuebid of their only suit is Michaels: both majors over a minor (8+), the other major and a minor over a major (10+). A reopening call may be lighter; a reopening 1NT is 10-15. Doubles of openings up to 4D are for takeout, of 4H and higher for penalty. A jump response to a takeout double is invitational; a cuebid forces.
Competitive bidding: bids keep their meaning after an overcall. Negative doubles through 2S promise four cards in an unbid major (1C-1D-X both majors; 1D-1H-X exactly four spades; 1D-1S-X four hearts with 6+ or five hearts with 5-10); a major bid freely at the two level shows 11+ and five cards. A cuebid of their suit shows game values, usually a raise. Over their takeout double: a new suit at the one level is forcing, at the two level 6-10 and not forcing; 2NT is a limit raise or better; redouble shows 10+; a jump raise is preemptive; a jump shift is to play. Any bid or double by an opponent cancels a convention meant for an uncontested auction unless stated here.
Leads: fourth best from four or more cards with an honor; second highest from four or more without an honor; from three low cards, low against a suit and high against notrump; top of touching honors and top of an interior sequence; the ace from AKx against a suit.
Signals: following suit or discarding, a high card encourages and a low card discourages; when count is given, high-low shows an even number.`;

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
