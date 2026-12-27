// Makes the questions of a drill (question.ts) from a deal: draws deals that agree with what the
// user knows and compares every call or lead that comes into question on them. Pure; the solver is
// passed in.
import type { Said, Seat } from "../bridge";
import {
  contractText,
  isLegalCall,
  nextSeat,
  parseContract,
  parseDeal,
  SEATS,
  SUITS,
} from "../bridge";
import type { PlaySolver } from "../review/dd";
import type { Judged as JudgedCall } from "../review/calls";
import { judgeCall } from "../review/calls";
import type { Grade } from "../review/grade";
import { DOUBTFUL_GRADES, gradeOfCall, gradeOfCard, gradeOfLoss } from "../review/grade";
import type { Claim, Hand, Shows, View } from "../review/info";
import { buildInfo, fits, handHcp } from "../review/info";
import { agreementsAt } from "../review/leads";
import type { Pause } from "../review/odds";
import { analyseOdds, BANDS, judge, levelOf, rankCards } from "../review/odds";
import { playCalls, simOf } from "../review/sim";
import { chooseCall, menuAt, readCalls } from "../review/system";
import type { Counted, Scored } from "../score";
import { contractScore, isVulnerable } from "../score";
import type { Dealt } from "./deal";
import { bidOn, finished } from "./deal";
import type { BidQuestion, CallOption, Ending, LeadQuestion, Question } from "./question";
import { HERO } from "./spec";

/** Calls compared at most, and deals drawn for a call and for a lead. */
const MOST = 7;
/** A call this far from the hand is nobody's idea of it. */
const FAR = 7;
/** A call no further than this tempts. */
const NEAR = 2.5;
const DEALS = 80;
// A quarter of them are used before dummy is seen (analyseOdds).
const LEAD_DEALS = 240;

const dealText = (hands: Record<Seat, Hand>) =>
  `N:${SEATS.map((s) => SUITS.map((u) => hands[s][u]).join(".")).join(" ")}`;

const seated = (dealer: Seat, calls: Array<string>): Array<Said> =>
  calls.map((text, i) => ({ seat: nextSeat(dealer, i), text }));

const auctionText = (dealer: Seat, calls: Array<string>) => `${dealer}\n${calls.join(" ")}`;

/** What the calls so far show about the hidden hands. */
const claimsOf = (said: Array<Said>): Array<Claim> =>
  readCalls(said, HERO).map((r, i) => ({
    id: `I${i + 1}`,
    seat: said[r.call - 1].seat,
    shows: r.shows,
    certainty: r.certainty,
    phase: "auction",
    n: r.call,
    note: r.note,
  }));

const doubtful = (grade: Grade) => DOUBTFUL_GRADES.includes(grade);

/** How far a hand is from what a call shows. A suit that is not there is worse than one hidden. */
function distance(h: Hand, s: Shows): number {
  const points = handHcp(h);
  const [lo, hi] = s.hcp ?? [points, points];
  return (
    Math.max(0, lo - points, points - hi) +
    SUITS.reduce((sum, u) => {
      const n = h[u].length;
      const [least, most] = s.length?.[u] ?? [n, n];
      return sum + Math.max(0, least - n) * 1.5 + Math.max(0, n - most);
    }, 0) +
    (fits(h, { balanced: s.balanced, compare: s.compare, holding: s.holding }) ? 0 : 1) +
    (s.either ? Math.min(...s.either.map((x) => distance(h, x))) : 0)
  );
}

/** The calls that come into question: the system's, those nearest to the hand, and a pass. */
function candidates(said: Array<Said>, hand: Hand) {
  const menu = menuAt(said, HERO, HERO);
  const want = chooseCall(menu, hand);
  const nearest = menu
    .flatMap((o) =>
      isLegalCall(said, HERO, o.call) ? [{ call: o.call, by: distance(hand, o.shows) }] : [],
    )
    .sort((x, y) => x.by - y.by)
    .flatMap((o) => (o.by < FAR ? [o.call] : []));
  const calls = [...new Set([...(want ? [want.call] : []), ...nearest])].filter(
    (c) => c !== "Pass",
  );
  return { want, calls: [...calls.slice(0, MOST - 1), "Pass"] };
}

/** Whether the user's call is anybody's guess: something else than the system's call is near. */
export function isOpen(d: Dealt): boolean {
  const menu = menuAt(d.calls, HERO, HERO);
  const hand = d.hands[HERO];
  const want = chooseCall(menu, hand)?.call;
  return menu.some(
    (o) => o.call !== want && isLegalCall(d.calls, HERO, o.call) && distance(hand, o.shows) <= NEAR,
  );
}

function gradeOf(j: JudgedCall, loss: number, sure: number, unit: Counted, want: boolean): Grade {
  if (j.unread) {
    // Partner cannot read it: doubtful whatever it costs.
    const grade = gradeOfLoss(loss, sure, unit);
    return doubtful(grade) ? grade : "questionable";
  }
  const grade = gradeOfCall(j);
  if (doubtful(grade) || grade === "good") {
    return grade;
  }
  // The answer the drill teaches is the one best call.
  return want ? "best" : levelOf(loss, BANDS[unit]) > 0 ? "close" : "fine";
}

/** Null when only one call comes into question. `also`: a call the user made besides those. */
export async function askCall(
  solver: PlaySolver,
  d: Dealt,
  unit: Scored,
  pause?: Pause,
  also?: string,
): Promise<BidQuestion | null> {
  const hand = d.hands[HERO];
  const { want, calls } = candidates(d.calls, hand);
  const bids = also && !calls.includes(also) ? [...calls, also] : calls;
  if (bids.length < 2 || !want) {
    return null;
  }
  const deal = dealText(d.hands);
  const run = await playCalls(
    solver,
    {
      hero: HERO,
      mine: hand,
      vulnerable: d.vulnerable,
      key: deal,
      before: d.calls,
      claims: claimsOf(d.calls),
    },
    bids,
    unit,
    DEALS,
    undefined,
    pause,
  );
  const { options: ranked } = rankCards(
    new Map(bids.map((bid, i) => [bid, run.results[i]])),
    run.gain,
    0,
    run.mean,
  );
  const n = d.calls.length + 1;
  const said = d.calls.map((c, i) => ({ ...c, n: i + 1, hero: c.seat === HERO }));
  let known = "";
  const options = ranked.map((r): CallOption => {
    const i = bids.indexOf(r.card);
    const judged = judgeCall(
      {
        hero: HERO,
        mine: hand,
        calls: [...said, { n, seat: HERO, text: r.card, hero: true }],
      },
      n,
      unit,
      simOf(run, i, n),
    );
    const { reasoning } = judged;
    known = typeof reasoning === "string" ? "" : reasoning.known;
    const end = run.ends[i];
    return {
      call: r.card,
      grade: gradeOf(judged, r.loss, r.sure, run.unit, r.card === want.call),
      loss: r.loss,
      sure: r.sure,
      end: {
        contract: end.contract,
        declarer: end.declarer,
        share: end.share ?? 1,
        make: end.make,
      },
      conflict: typeof reasoning === "string" ? "" : reasoning.conflict,
      follows: typeof reasoning === "string" ? "" : reasoning.follows,
    };
  });
  // Whatever was compared, the text ends with the call the system has the hand make.
  const why = options.find((o) => o.call === want.call)?.follows ?? "";
  return {
    kind: "bid",
    unit,
    counted: run.unit,
    dealer: d.dealer,
    vulnerable: d.vulnerable,
    deal,
    calls: d.calls.map((c) => c.text),
    deals: run.deals,
    want: want.call,
    known,
    options: options.map((o) => (doubtful(o.grade) ? { ...o, follows: why } : o)),
  };
}

/** Null when there is no contract to lead against. */
export async function askLead(
  solver: PlaySolver,
  d: Dealt,
  unit: Scored,
  pause?: Pause,
): Promise<LeadQuestion | null> {
  const end = finished(d.calls);
  if (!end) {
    return null;
  }
  const deal = dealText(d.hands);
  const calls = d.calls.map((c) => c.text);
  const contract = contractText(end.contract);
  const info = buildInfo({
    board: {
      boardNo: 0,
      vulnerable: d.vulnerable,
      deal,
      declarer: end.declarer,
      contract,
      auction: auctionText(d.dealer, calls),
      play: null,
    },
    hero: HERO,
    cards: [],
    read: readCalls(d.calls, HERO),
  });
  if (!info) {
    return null;
  }
  const hand = d.hands[HERO];
  const hidden = SEATS.filter((s) => s !== HERO);
  const { strain } = end.contract;
  const { agreements, attitude } = agreementsAt({
    hand,
    seat: HERO,
    trumps: strain === "NT" ? null : strain,
    sofar: [],
    leads: [],
    gone: [],
  });
  const view: View = {
    n: 1,
    seat: HERO,
    leader: HERO,
    sofar: [],
    visible: [{ seat: HERO, hand }],
    hidden: hidden.map((seat) => ({ seat, left: 13, played: [], out: [] })),
    unseen: hidden.flatMap((s) => SUITS.flatMap((u) => d.hands[s][u].split("").map((r) => u + r))),
    won: { declarer: 0, defence: 0 },
    claims: info.claims.map((c) => c.id),
    agreements,
    attitude,
  };
  const [odds] = (
    await analyseOdds(solver, { ...info, views: [view] }, unit, LEAD_DEALS, undefined, pause, true)
  ).values();
  const options = odds.options.map((o) => {
    const judged = judge(odds, o.card, agreements);
    return { card: o.card, grade: gradeOfCard(judged), rule: judged.rule };
  });
  return {
    kind: "lead",
    unit,
    dealer: d.dealer,
    vulnerable: d.vulnerable,
    deal,
    calls,
    deals: odds.deals,
    contract,
    declarer: end.declarer,
    indicated: judge(odds, odds.options[0].card, agreements).indicated,
    options,
    odds,
  };
}

/**
 * Whether a question teaches anything: the numbers bear out what the system says, and some other
 * choice is clearly worse. For a lead, the choice of the suit has to matter.
 */
export function isWorth(q: Question): boolean {
  if (q.kind === "bid") {
    const want = q.options.find((o) => o.call === q.want);
    const bands = BANDS[q.counted ?? q.unit];
    return (
      want !== undefined &&
      !doubtful(want.grade) &&
      levelOf(want.sure, bands) === 0 &&
      want.loss * 2 < bands.mistake &&
      q.options.some((o) => doubtful(o.grade) && levelOf(o.sure, bands) > 0)
    );
  }
  const suits = SUITS.flatMap((u) => q.odds.options.find((o) => o.card[0] === u) ?? []);
  return (
    q.indicated.length * 2 <= q.options.length &&
    suits.some((o) => levelOf(o.sure, BANDS[q.odds.unit ?? q.unit]) > 0)
  );
}

const dealtOf = (q: Question): Dealt | null => {
  const hands = parseDeal(q.deal);
  return (
    hands && {
      hands,
      dealer: q.dealer,
      vulnerable: q.vulnerable,
      calls: seated(q.dealer, q.calls),
    }
  );
};

/** The same question with one more call compared. */
export async function withCall(
  solver: PlaySolver,
  q: BidQuestion,
  call: string,
  pause?: Pause,
): Promise<BidQuestion | null> {
  const d = dealtOf(q);
  return d && isLegalCall(d.calls, HERO, call) ? askCall(solver, d, q.unit, pause, call) : null;
}

/** The auction bid on after the user's call: their next decision, or how it ended. */
export async function followCall(
  solver: PlaySolver,
  q: BidQuestion,
  call: string,
  pause?: Pause,
): Promise<BidQuestion | Ending | null> {
  const d = dealtOf(q);
  if (!d || !isLegalCall(d.calls, HERO, call)) {
    return null;
  }
  let calls: Array<Said> = [...d.calls, { seat: HERO, text: call }];
  for (;;) {
    calls = bidOn(calls, d.dealer, d.hands, (_, seat) => seat === HERO);
    const texts = calls.map((c) => c.text);
    const end = finished(calls);
    if (end) {
      const { contract, declarer } = end;
      const trump = contract.strain === "NT" ? null : contract.strain;
      const tricks =
        13 - solver.leaderTricks({ trump, leader: nextSeat(declarer), hands: d.hands });
      const score = contractScore(contract, isVulnerable(d.vulnerable, declarer), tricks);
      return {
        calls: texts,
        contract: contractText(contract),
        declarer,
        tricks,
        score: declarer === "N" || declarer === "S" ? score : -score,
      };
    }
    if (nextSeat(d.dealer, calls.length) !== HERO || calls.every((c) => !parseContract(c.text))) {
      return { calls: texts, contract: null, declarer: null, tricks: null, score: 0 };
    }
    const next = await askCall(solver, { ...d, calls }, q.unit, pause);
    if (next) {
      return next;
    }
    // Nothing to decide: the call the system has, and on.
    calls.push({ seat: HERO, text: candidates(calls, d.hands[HERO]).want?.call ?? "Pass" });
  }
}
