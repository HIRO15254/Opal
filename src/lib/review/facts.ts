// The sheet given to the reviewer: the board in order as the user saw it, with the ledger of what
// was known and the odds restated at every decision, so nothing has to be carried in memory. The
// hidden hands, double dummy numbers for the real deal and the result are left out on purpose.
import { isSuit, ordinal, partner, sameSide, SUITS } from "../bridge";
import type { Claim, FactCall, FactCard, Info } from "./info";
import { describe, fits, handHcp, showHand } from "./info";
import type { Tag } from "./knowledge";
import { ORDER } from "./leads";
import type { Judged, Odds } from "./odds";
import { judge } from "./odds";

export interface ReviewInput {
  info: Info;
  scoring: string; // MP | IMP | RAW
  /** analyseOdds' result: one entry per decision of info.views, in order. */
  odds: Array<Odds>;
}

export interface BoardFacts {
  /** `known`: ids of the claims the user had when making the call (the call's own included). */
  calls: Array<FactCall & { known: Array<string> }>;
  /** `judged` is set for the user's decisions: the verdict the odds give. */
  cards: Array<FactCard & { known: Array<string>; judged: Judged | null }>;
  claims: Array<Claim>;
  /** Situations this board is in, for picking learned knowledge. */
  tags: Array<Tag>;
  /** The text given to Claude: only what the user could see. */
  sheet: string;
}

const percent = (x: number) => `${Math.round(x * 100)}%`;

// `gone`: cards that cannot be in the claimed hand any more, to drop holdings they rule out.
const line = (c: Claim, gone: Array<string> = []) =>
  `${c.id} [${c.certainty}] ${c.seat}: ${describe(c.shows, gone)} (${c.note})`;

export function buildFacts(a: ReviewInput): BoardFacts {
  const { info } = a;
  const { hero, declarer, dummy, declaring, contract, mine } = info;

  const bidders = new Set(
    info.calls.filter((c) => /^\d/.test(c.text)).map((c) => sameSide(c.seat, hero)),
  );
  const game =
    contract.level >= (contract.strain === "NT" ? 3 : "SH".includes(contract.strain) ? 4 : 5);
  const tags: Array<Tag> = [
    "bidding",
    declaring ? "declarer" : "defense",
    contract.strain === "NT" ? "notrump" : "suit-contract",
    contract.level >= 6 ? "slam" : game ? "game" : "partscore",
  ];
  if (bidders.size === 2) {
    tags.push("competitive");
  }
  if (info.cards[0]?.hero && !declaring) {
    tags.push("opening-lead");
  }
  if (a.scoring === "IMP") {
    tags.push("imp");
  } else if (a.scoring === "MP") {
    tags.push("matchpoints");
  }

  const both = info.vulnerable === "All" || info.vulnerable === "Both";
  const ns = sameSide(hero, "N");
  const vul = (side: boolean) =>
    both || info.vulnerable === (side ? "NS" : "EW") ? "vulnerable" : "not vulnerable";
  const myHcp = handHcp(mine);
  const lines: Array<string> = [
    `BOARD ${info.boardNo} | scoring ${a.scoring} | dealer ${info.dealer} | the user's side ${vul(ns)}, the opponents ${vul(!ns)}`,
    `The user sits ${hero}; partner is ${partner(hero)}. Only what the user could see is listed: the other hands and the result are not shown.`,
    "",
    "THE USER'S HAND",
    `${showHand(mine)} | ${myHcp} HCP, shape ${SUITS.map((u) => mine[u].length).join("-")} (S-H-D-C)`,
    "",
    "AUCTION (in order; DECIDE = the user's turn, the call made follows ->; indented: what the call shows)",
  ];
  for (const c of info.calls) {
    lines.push(`${c.n} ${c.seat} ${c.hero ? `DECIDE -> ${c.text}` : c.text}`);
    for (const claim of info.claims) {
      if (claim.phase === "auction" && claim.n === c.n) {
        const own = c.hero
          ? ` | the user's hand ${fits(mine, claim.shows) ? "fits" : "does NOT fit"}`
          : "";
        lines.push(`    ${line(claim)}${own}`);
      }
    }
  }
  lines.push(
    `Contract: ${contract.level}${contract.strain} by ${declarer}. Declarer needs ${contract.level + 6} tricks; the defence needs ${8 - contract.level} to defeat it.`,
    declaring
      ? `The user's side declares: the user chose the cards of both ${declarer} (declarer) and ${dummy} (dummy).`
      : `The user defends. Dummy is ${dummy}.`,
    "",
  );

  const calls = info.calls.map((c) => ({
    ...c,
    known: info.claims.flatMap((x) => (x.phase === "auction" && x.n <= c.n ? [x.id] : [])),
  }));
  const judged = info.views.map((v, i) => judge(a.odds[i], info.cards[v.n - 1].card, v.systemic));
  const cards = info.cards.map((c) => {
    const i = info.views.findIndex((v) => v.n === c.n);
    return { ...c, known: info.views[i]?.claims ?? [], judged: i >= 0 ? judged[i] : null };
  });
  if (cards.length === 0) {
    lines.push("PLAY: not recorded.");
    return { calls, cards, claims: info.claims, tags, sheet: lines.join("\n") };
  }

  lines.push("PLAY (in order; each DECIDE lists everything known at that moment)");
  const goal = declaring ? "makes" : "sets";
  info.winners.forEach((winner, ti) => {
    const row = cards.filter((c) => c.trick === ti + 1);
    let plain: Array<string> = [];
    const flush = () => {
      if (plain.length > 0) {
        lines.push(`  ${plain.join(", ")}`);
        plain = [];
      }
    };
    row.forEach((c, k) => {
      const vi = info.views.findIndex((v) => v.n === c.n);
      if (vi < 0) {
        plain.push(`#${c.n} ${c.seat} ${c.card}${c.hero ? " (the only legal card)" : ""}`);
      } else {
        flush();
        const v = info.views[vi];
        const odds = a.odds[vi];
        const verdict = judged[vi];
        const suit = c.card[0];
        const held = (isSuit(suit) && v.visible.find((x) => x.seat === c.seat)?.hand[suit]) || "";
        const dummyDown = v.hidden.length === 2;
        lines.push(
          `#${c.n} DECIDE: ${c.seat} ${k === 0 ? `to lead to trick ${ti + 1}` : `to play ${ordinal(k + 1)} to trick ${ti + 1} (so far: ${v.sofar.map((p) => `${p.seat} ${p.card}`).join(", ")})`}.`,
          `    Hands: ${v.visible.map((x) => `${x.seat === dummy ? "dummy" : declaring ? "declarer" : "the user"} ${x.seat} ${showHand(x.hand)}`).join(" | ")}${dummyDown ? "" : " | dummy not visible yet"}`,
          `    Played by the hidden hands: ${v.hidden.map((h) => `${h.seat}: ${h.played.join(" ") || "nothing"}${h.out.length > 0 ? ` (out of ${h.out.join(", ")})` : ""}`).join(" | ")}`,
          dummyDown
            ? `    ${v.hidden.map((h) => h.seat).join(" and ")} started with ${info.unseenHcp} HCP between them. Tricks so far: declarer ${v.won.declarer}, defence ${v.won.defence}.`
            : `    The other three hands hold ${40 - myHcp} HCP between them.`,
        );
        for (const h of v.hidden) {
          // A holding claimed for this hand can only use its own played cards and unseen ones.
          const gone = SUITS.flatMap((u) => ORDER.split("").map((r) => u + r)).filter(
            (card) => !v.unseen.includes(card) && !h.played.includes(card),
          );
          for (const claim of info.claims) {
            if (claim.seat === h.seat && v.claims.includes(claim.id)) {
              lines.push(`    Known: ${line(claim, gone)}`);
            }
          }
        }
        lines.push(
          `    Odds over ${odds.deals} deals drawn to fit all of the above${odds.loose > 0 ? ` (${odds.loose} of them fit only the cards seen: the claims could not all hold)` : ""}:`,
          ...odds.seats.map(
            (s) =>
              `      ${s.seat} as dealt: ${s.hcp[0]}-${s.hcp[1]} HCP; most often ${s.lengths.map((l) => `${l.length} ${l.suit} (${percent(l.chance)})`).join(", ")}`,
          ),
          `      Unseen honors: ${odds.honors.map((h) => `${h.card} with ${h.seat} ${percent(h.chance)}`).join(", ") || "none"}`,
          `      Each legal card (expected tricks for the user's side on the whole deal, how often it ${goal} the contract): ${odds.options.map((o) => `${o.card} ${o.tricks.toFixed(2)} ${percent(o.goal)}`).join(" | ")}`,
        );
        if (v.systemic.length > 0) {
          lines.push(`    The lead agreements pick in each suit: ${v.systemic.join(" ")}`);
        }
        lines.push(
          `    -> played ${c.card} (${ordinal(held.indexOf(c.card[1]) + 1)} of ${held}). COMPUTED: ${verdict.verdict}; gives up ${verdict.loss.toFixed(2)} expected tricks (${verdict.sure.toFixed(2)} clear of sampling error); indicated: ${verdict.indicated.join(" ")}`,
        );
      }
      if (c.n === 1) {
        flush();
        lines.push(
          `  Dummy ${dummy} comes down: ${showHand(info.table)} | ${handHcp(info.table)} HCP`,
        );
      }
    });
    if (winner) {
      plain.push(`${winner} wins trick ${ti + 1}`);
    }
    flush();
  });
  if (info.winners.length < 13) {
    lines.push("The remaining tricks were claimed.");
  }
  return { calls, cards, claims: info.claims, tags, sheet: lines.join("\n") };
}
