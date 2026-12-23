// The verdict on each call of the user without anybody's opinion: whether the hand fits what the
// call showed, what the system has it call, and how the board goes on average after either
// (sim.ts). The texts are put together from the same facts. Pure.
import type { Suit } from "../bridge";
import { partner, SUIT_SYMBOL, SUITS } from "../bridge";
import type { Scored } from "../score";
import { amountText } from "../score";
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

const wide = (r: [number, number]): [number, number] => [r[0] - 1, r[1] + 1];

/** A hand a point away from what it showed is a matter of taste, not a wrong call. */
const near = (h: Hand, s: Shows): boolean => {
  // Two doubletons are as good as balanced.
  const flat = SUITS.every((u) => h[u].length > 1);
  return fits(h, { ...s, hcp: s.hcp && wide(s.hcp), balanced: flat ? undefined : s.balanced });
};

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
 * simulateCall. A call the system card has the hand make is sound. Any other is doubtful when it
 * gives up something clear of the sampling error, or when the hand is not what the call showed;
 * both together, or a large loss against what the card prescribes, make a mistake. Where the card
 * is silent the auctions went on by judgement alone, so only a large loss counts, and less.
 */
export function judgeCall(
  info: Pick<Info, "calls" | "hero" | "mine">,
  n: number,
  unit: Scored,
  sim: Sim | null,
): Judged {
  const call = info.calls[n - 1];
  const hand = info.mine;
  const { menu, want, others } = choiceAt(info, n);
  const meant = menu.filter((o) => o.call === call.text);
  const kept = meant.find((o) => fits(hand, o.shows)) ?? null;
  const promised = meant.some((o) => o.certainty === "agreed");
  // Nor is it broken when the system has nothing better for the hand.
  const broken =
    kept === null &&
    promised &&
    want !== null &&
    want.call !== call.text &&
    !meant.some((o) => near(hand, o.shows));

  const bands = BANDS[unit];
  // The likeliest call among those about as good as the best one.
  const gains = sim?.options.filter((o) => o.sure > 0) ?? [];
  const most = Math.max(...gains.map((o) => o.gain));
  const better = gains.find((o) => o.gain >= most * CLOSE) ?? null;
  const level = better ? levelOf(better.sure, bands) : 0;
  const own = want?.call === call.text || (kept !== null && kept.certainty === "agreed");
  const firm = want?.certainty === "agreed" && better?.bid === want.call;
  const verdict = broken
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
  const unread = meant.length === 0;
  const doubtful = verdict !== "fine" && !unread;
  const choice = doubtful && better ? better.bid : (want?.call ?? call.text);
  const indicated = doubtful
    ? [choice === call.text ? (others[0] ?? choice) : choice]
    : [call.text];
  const best = menu.find((o) => o.call === indicated[0] && fits(hand, o.shows)) ?? null;
  const rules = [doubtful ? best : (kept ?? meant[0]), broken ? meant[0] : null].flatMap(
    (o) => o?.rule ?? [],
  );
  const size = better ? sizeOf(better.sure, unit) : "none";
  const loss = better
    ? unit === "mp"
      ? `${better.bid}と比べて、差し引き${amountText(better.gain, unit)}のディールで悪い結果になります`
      : `${better.bid}と比べて、平均 ${amountText(better.gain, unit)} 損をします`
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
        : kept
          ? `${says(kept)}で、この手に合います${cite(kept)}。`
          : "",
      conflict: broken ? `${call.text}は${misfit(hand, meant[0].shows)}${cite(meant[0])}。` : "",
    },
    because: [],
    indicated,
    verdict: doubtful ? verdict : "fine",
    knowledge: [...new Set(rules)],
    stake: doubtful
      ? {
          level: size === "none" ? "small" : size,
          text: loss ? `${loss}。` : "手の内容を誤って伝えます。",
        }
      : { level: "none", text: "" },
    ...(sim && { sim }),
    ...(unread && { unread }),
  };
}
