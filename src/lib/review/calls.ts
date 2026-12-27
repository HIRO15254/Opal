// The verdict on each call of the user without anybody's opinion: whether the hand fits what the
// call showed, what the system has it call, and how the board goes on average after either
// (sim.ts). The texts are put together from the same facts. Pure.
import type { Suit } from "../bridge";
import { partner, SUIT_SYMBOL, SUITS } from "../bridge";
import type { Scored } from "../score";
import { amountText, COUNTED_IN } from "../score";
import { brokenAt, isRuled, near } from "./duty";
import type { Hand, Info, Shows } from "./info";
import { describe, fits, handHcp } from "./info";
import { BANDS, levelOf, sizeOf } from "./odds";
import type { Review } from "./prompt";
import type { Sim } from "./sim";
import { choiceAt } from "./sim";
import type { Option } from "./system";
import { shownBy } from "./system";

export type Judged = Review["bidding"][number];

const count = (h: Hand) => SUITS.map((u) => h[u].length).join("-");

/** Where a hand is not what it showed, in words. */
function misfit(h: Hand, s: Shows): string {
  const parts: Array<string> = [];
  if (s.hcp && (handHcp(h) < s.hcp[0] || handHcp(h) > s.hcp[1])) {
    parts.push(`${describe({ hcp: s.hcp })}を示しますが、${handHcp(h)}HCPです`);
  }
  for (const u of SUITS) {
    const range = s.length?.[u];
    if (range && (h[u].length < range[0] || h[u].length > range[1])) {
      parts.push(
        `${describe({ length: { [u]: range } })}を示しますが、${SUIT_SYMBOL[u]}${h[u].length}枚です`,
      );
    }
  }
  return parts.length > 0 ? parts.join("。") : `${describe(s)}を示しますが、この手とは合いません`;
}

/** Gains this near the largest count as the same. */
const CLOSE = 0.8;

function known(info: Pick<Info, "calls" | "hero" | "mine">, n: number): string {
  const { hero, mine } = info;
  const { hcp, length } = shownBy(info.calls.slice(0, n - 1), partner(hero), hero);
  const said = info.calls.slice(0, n - 1).some((c) => c.seat === partner(hero));
  const suits: Partial<Record<Suit, [number, number]>> = {};
  for (const u of SUITS) {
    if (length[u][0] > 2) {
      suits[u] = length[u];
    }
  }
  const shown = said
    ? describe({ hcp: hcp[0] > 0 || hcp[1] < 20 ? hcp : undefined, length: suits })
    : "";
  return `あなたは${handHcp(mine)}HCPで、♠♥♦♣は${count(mine)}枚です。${shown ? `パートナーは${shown}を示しています。` : ""}`;
}

const cite = (o: Option | null | undefined) => (o?.rule ? ` [${o.rule}]` : "");
const says = (o: Option) => {
  const shows = describe(o.shows);
  return `${o.call}は${o.note}${shows ? `（${shows}）` : ""}`;
};

/**
 * The verdict on one call of the user, from what the system says of it and the numbers of
 * simulateCall. A call the system card has the hand make is sound, whatever the numbers say. Any
 * other is doubtful when the rules left no choice (duty.ts), when it gives up something clear of
 * the sampling error, or when the hand is not what the call showed; a rule broken at a cost, or a
 * large loss against what the card prescribes, makes a mistake. Where the card is silent the
 * auctions went on by judgement alone, so only a large loss counts, and less. There a call is good
 * when the system would not have thought of it and every other call would have been a mistake.
 */
export function judgeCall(
  info: Pick<Info, "calls" | "hero" | "mine">,
  n: number,
  unit: Scored,
  sim: Sim | null,
): Judged {
  const call = info.calls[n - 1];
  const hand = info.mine;
  const choice = choiceAt(info, n);
  const { menu, want, others } = choice;
  const meant = menu.filter((o) => o.call === call.text);
  const kept = meant.find((o) => fits(hand, o.shows)) ?? null;
  const promised = meant.some((o) => o.certainty === "agreed");
  const ruled = want !== null && want.call === call.text && isRuled(want);
  const duty = brokenAt(info, n, choice);
  // Nor is it broken when the system has nothing better for the hand.
  const misfits =
    kept === null &&
    promised &&
    want !== null &&
    want.call !== call.text &&
    !meant.some((o) => near(hand, o.shows));
  const broken = duty !== null || misfits;

  const counted = COUNTED_IN[unit];
  const bands = BANDS[counted];
  // The likeliest call among those about as good as the best one.
  const gains = sim?.options.filter((o) => o.sure > 0) ?? [];
  const most = Math.max(...gains.map((o) => o.gain));
  const better = duty
    ? (gains.find((o) => o.bid === duty.want.call) ?? null)
    : (gains.find((o) => o.gain >= most * CLOSE) ?? null);
  const level = better ? levelOf(better.sure, bands) : 0;
  const own = want?.call === call.text || (kept !== null && kept.certainty === "agreed");
  const firm = want?.certainty === "agreed" && better?.bid === want.call;
  const verdict = ruled
    ? "fine"
    : broken
      ? level > 0
        ? "mistake"
        : "questionable"
      : level === 2
        ? own || !firm
          ? "questionable"
          : "mistake"
        : level === 1 && firm && !own
          ? "questionable"
          : "fine";
  // What the systems have no meaning for cannot be judged by them: the auctions after it go astray.
  // Nor can a call neither they nor any numbers speak for.
  const unread = meant.length === 0 || (sim === null && kept === null && want === null && !broken);
  const doubtful = verdict !== "fine" && !unread;
  const found =
    verdict === "fine" &&
    !own &&
    sim !== null &&
    sim.options.length > 0 &&
    sim.options.every((o) => o.sure <= -bands.mistake) &&
    // Nearly any hand fits a pass, so that one says nothing.
    (call.text === "Pass" || !meant.some((o) => fits(hand, o.shows) && (o.when?.(hand) ?? true)));
  const instead = doubtful && better ? better.bid : (want?.call ?? call.text);
  const indicated = doubtful
    ? [instead === call.text ? (others[0] ?? instead) : instead]
    : [call.text];
  const next = found && !unread ? sim.options.reduce((a, b) => (b.gain > a.gain ? b : a)) : null;
  const best = menu.find((o) => o.call === indicated[0] && fits(hand, o.shows)) ?? null;
  const rules = [doubtful ? best : (kept ?? meant[0]), misfits ? meant[0] : null].flatMap(
    (o) => o?.rule ?? [],
  );
  const size = better ? sizeOf(better.sure, counted) : "none";
  const loss = better
    ? counted === "pct"
      ? `${better.bid}と比べて、得点率が平均${amountText(better.gain, counted)}下がります`
      : `${better.bid}と比べて、平均 ${amountText(better.gain, counted)} 損をします`
    : "";
  return {
    call: n,
    seat: call.seat,
    text: call.text,
    reasoning: {
      known: known(info, n),
      follows: doubtful
        ? best
          ? `${says(best)}で、この手に合います${cite(best)}。`
          : ""
        : next
          ? `規則だけでは決まらない場面で、比べた中で次に良い${next.bid}より、${counted === "pct" ? `得点率が平均${amountText(-next.gain, counted)}高くなる` : `平均で${amountText(-next.gain, counted)}良い結果になる`}コールです。`
          : kept
            ? `${says(kept)}で、この手に合います${cite(kept)}。`
            : "",
      conflict: [
        misfits ? `${call.text}は${misfit(hand, meant[0].shows)}${cite(meant[0])}。` : "",
        duty && !unread ? `${duty.why}${cite(duty.want)}。` : "",
      ].join(""),
    },
    because: [],
    indicated,
    verdict: doubtful ? verdict : next ? "good" : "fine",
    knowledge: [...new Set(rules)],
    stake: doubtful
      ? {
          level: size === "none" ? "small" : size,
          text: loss ? `${loss}。` : "手の内容が正しく伝わりません。",
        }
      : { level: "none", text: "" },
    // Beside the call the card makes there is nothing to weigh.
    ...(sim && !ruled && { sim }),
    ...(unread && { unread }),
  };
}
