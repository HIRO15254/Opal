// The sheet given to the reviewer: the board in order as the user saw it, with the ledger of what
// was known and the odds restated at every decision, so nothing has to be carried in memory. The
// hidden hands, double dummy numbers for the real deal and the result are left out on purpose.
import type { Seat } from "../bridge";
import { isSuit, nextSeat, ordinal, partner, sameSide, SUITS } from "../bridge";
import type { Unit } from "../score";
import { amountText } from "../score";
import { isVulnerable } from "../score";
import { brokenAt, isRuled } from "./duty";
import type { Claim, FactCall, FactCard, Info } from "./info";
import { describe, fits, handHcp, showHand } from "./info";
import type { Tag } from "./knowledge";
import { ORDER } from "./leads";
import type { Judged, Odds, Why } from "./odds";
import { judge, sizeOf } from "./odds";
import type { Sim } from "./sim";
import { choiceAt } from "./sim";

export interface ReviewInput {
  info: Info;
  scoring: string; // MP | IMP | RAW
  /** analyseOdds' result: one entry per decision of info.views, in order. */
  odds: Array<Odds>;
  /** simulateCall's results for the calls of the user with something to compare. */
  sims: Array<Sim>;
}

export interface BoardFacts {
  /**
   * `known`: ids of the claims the user had when making the call (the call's own included).
   * `sim`: the call against the others that came into question. `rule`: whether the call kept the
   * rule of the system card for the hand, or broke one that left no choice (duty.ts).
   */
  calls: Array<
    FactCall & { known: Array<string>; sim: Sim | null; rule: "kept" | "broken" | null }
  >;
  /**
   * `judged` is set for the user's decisions: the verdict the odds give. `free`: a decision between
   * cards worth the same, with nothing to signal, of which there is nothing to write.
   */
  cards: Array<FactCard & { known: Array<string>; judged: Judged | null; free: boolean }>;
  claims: Array<Claim>;
  /** Situations this board is in, for picking learned knowledge. */
  tags: Array<Tag>;
  /** The text given to Claude: only what the user could see. */
  sheet: string;
}

const percent = (x: number) => `${Math.round(x * 100)}%`;

/** A loss or a gain as a number: IMPs or tricks, or a share of the matchpoints or of the deals. */
const figure = (x: number, unit: Unit) =>
  unit === "mp" || unit === "pct" ? amountText(Math.max(0, x), unit) : Math.max(0, x).toFixed(2);

/** A loss or a gain in words. */
const differs = (x: number, unit: Unit, worse: boolean) =>
  unit === "mp"
    ? `does ${worse ? "worse" : "better"} on a net ${figure(x, unit)} of the deals`
    : `${worse ? "gives up" : "gains"} ${figure(x, unit)} ${unit === "imp" ? "IMPs" : unit === "pct" ? "of the matchpoints" : "expected tricks"} on average`;

const simRow = (x: Sim["played"]) =>
  `${x.contract === "Pass" ? "mostly passed out" : `mostly ends in ${x.contract} by ${x.declarer}`}${x.share === undefined ? "" : ` (${percent(x.share)})`}${x.contract === "Pass" ? "" : `, which makes ${percent(x.make)}`}; the user's side scores ${Math.round(x.score)} on average`;

const LOSS_HEAD: Record<Unit, string> = {
  imp: "IMPs it gives up on average against the best card",
  pct: "share of the matchpoints it gives up on average against the best card",
  mp: "net share of the deals on which it does worse than the best card",
  tricks: "expected tricks it gives up against the best card",
};

function layout(when: Why["when"]): string {
  if ("card" in when) {
    return `${when.seat} ${when.holds ? "holds" : "does not hold"} the ${when.card}`;
  }
  const [lo, hi] = when.length;
  return `${when.seat} was dealt ${lo === hi ? lo : hi >= 13 ? `${lo} or more` : lo === 0 ? `${hi} or fewer` : `${lo} to ${hi}`} ${when.suit}`;
}

// `gone`: cards that cannot be in the claimed hand any more, to drop holdings they rule out.
const line = (c: Claim, gone: Array<string> = []) =>
  `${c.id} [${c.certainty}] ${c.seat}: ${describe(c.shows, gone)} (${c.note})`;

const RULE = {
  kept: "; the user made it: the one right call",
  broken: "; it left no choice, and the user's call BREAKS it",
};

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

  const vul = (seat: Seat) =>
    isVulnerable(info.vulnerable, seat) ? "vulnerable" : "not vulnerable";
  const myHcp = handHcp(mine);
  const lines: Array<string> = [
    `BOARD ${info.boardNo} | scoring ${a.scoring} | dealer ${info.dealer} | the user's side ${vul(hero)}, the opponents ${vul(nextSeat(hero))}`,
    `The user sits ${hero}; partner is ${partner(hero)}. Only what the user could see is listed: the other hands and the result are not shown.`,
    "",
    "THE USER'S HAND",
    `${showHand(mine)} | ${myHcp} HCP, shape ${SUITS.map((u) => mine[u].length).join("-")} (S-H-D-C)`,
    "",
    "AUCTION (in order; DECIDE = the user's turn, the call made follows ->; indented: what the call shows)",
  ];
  // Each claim as it was last written out: it is written again only when the play has narrowed it.
  const written = new Map<string, string>();
  const choices = info.calls.map((c) => {
    const choice = c.hero ? choiceAt(info, c.n) : null;
    const want = choice?.want ?? null;
    const rule: BoardFacts["calls"][number]["rule"] =
      choice === null || want === null
        ? null
        : want.call === c.text && isRuled(want)
          ? "kept"
          : brokenAt(info, c.n, choice)
            ? "broken"
            : null;
    return { want, rule };
  });
  for (const c of info.calls) {
    lines.push(`${c.n} ${c.seat} ${c.hero ? `DECIDE -> ${c.text}` : c.text}`);
    for (const claim of info.claims) {
      if (claim.phase === "auction" && claim.n === c.n) {
        const own = c.hero
          ? ` | the user's hand ${fits(mine, claim.shows) ? "fits" : "does NOT fit"}`
          : "";
        written.set(claim.id, line(claim));
        lines.push(`    ${line(claim)}${own}`);
      }
    }
    const { want, rule } = choices[c.n - 1];
    if (want) {
      lines.push(
        `    SYSTEM: ${want.call}${want.rule ? ` (${want.rule})` : ", by judgement"}${rule ? RULE[rule] : ""}`,
      );
    }
    const sim = a.sims.find((s) => s.call === c.n);
    if (c.hero && sim) {
      lines.push(
        `    SIMULATION at this call, over ${sim.deals} deals drawn to fit the user's hand and the claims above it${sim.loose > 0 ? ` (${sim.loose} of them fit the hand only: the claims could not all hold)` : ""}, the auction bid on after each call and the contract played double dummy:`,
        `      as bid (${c.text}) -> ${simRow(sim.played)}`,
        ...sim.options.map((o) => {
          const versus = `against ${c.text} it ${differs(Math.abs(o.gain), sim.unit, o.gain < 0)}`;
          return `      ${o.bid} instead -> ${simRow(o)}; ${versus}${
            o.sure === 0
              ? ", which is within the sampling error: no clear difference"
              : ` (${figure(Math.abs(o.sure), sim.unit)} clear of the sampling error)${o.sure > 0 ? `: a ${sizeOf(o.sure, sim.unit)} stake` : ""}`
          }`;
        }),
      );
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
    sim: (c.hero && a.sims.find((s) => s.call === c.n)) || null,
    rule: choices[c.n - 1].rule,
  }));
  const judged = info.views.map((v, i) => judge(a.odds[i], info.cards[v.n - 1].card, v.agreements));
  const cards = info.cards.map((c) => {
    const i = info.views.findIndex((v) => v.n === c.n);
    const view = info.views.at(i);
    return i < 0 || !view
      ? { ...c, known: [], judged: null, free: false }
      : {
          ...c,
          known: view.claims,
          judged: judged[i],
          free:
            judged[i].verdict === "fine" &&
            !view.attitude &&
            view.agreements.length === 0 &&
            a.odds[i].options.every(
              (o, _, [first]) => o.loss === 0 && o.tricks === first.tricks && o.goal === first.goal,
            ),
        };
  });
  if (cards.length === 0) {
    lines.push("PLAY: not recorded.");
    return { calls, cards, claims: info.claims, tags, sheet: lines.join("\n") };
  }

  const goal = declaring ? "makes" : "sets";
  lines.push(
    "PLAY (in order; at each DECIDE:",
    "  Known: the claims about each hidden hand, by id; below it those that are new, or that the cards played have narrowed since they were last written out",
    "  Odds: each hidden hand as dealt (HCP; the most likely length of each suit), who holds the unseen honors",
    `  Cards: each legal card with the expected tricks for the user's side on the whole deal, how often it ${goal} the contract, and the ${LOSS_HEAD[judged[0]?.unit ?? "tricks"]}; cards joined by / are equal)`,
  );
  const hidden = info.views.at(-1)?.hidden ?? [];
  if (hidden.length === 2) {
    lines.push(
      `  ${hidden.map((h) => h.seat).join(" and ")} started with ${info.unseenHcp} HCP between them.`,
    );
  }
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
      } else if (c.free) {
        plain.push(`#${c.n} ${c.seat} ${c.card} (every legal card was worth the same)`);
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
            ? `    Tricks so far: declarer ${v.won.declarer}, defence ${v.won.defence}.`
            : `    The other three hands hold ${40 - myHcp} HCP between them.`,
        );
        const news: Array<string> = [];
        const known = v.hidden.flatMap((h) => {
          // A holding claimed for this hand can only use its own played cards and unseen ones.
          const gone = SUITS.flatMap((u) => ORDER.split("").map((r) => u + r)).filter(
            (card) => !v.unseen.includes(card) && !h.played.includes(card),
          );
          const own = info.claims.filter((x) => x.seat === h.seat && v.claims.includes(x.id));
          for (const claim of own) {
            const text = line(claim, gone);
            if (written.get(claim.id) !== text) {
              written.set(claim.id, text);
              news.push(`      ${text}`);
            }
          }
          return own.length > 0 ? [`${h.seat} ${own.map((x) => x.id).join(" ")}`] : [];
        });
        // Cards worth the same share one entry.
        const worth = new Map<string, Array<string>>();
        for (const o of odds.options) {
          const figures = `${o.tricks.toFixed(2)} ${percent(o.goal)} ${figure(o.loss, verdict.unit)}`;
          worth.set(figures, [...(worth.get(figures) ?? []), o.card]);
        }
        lines.push(
          `    Known: ${known.join(" | ") || "no claims"}`,
          ...news,
          `    Odds over ${odds.deals} deals drawn to fit all of the above${odds.loose > 0 ? ` (${odds.loose} of them fit only part of the claims, which could not all hold)` : ""}:`,
          ...odds.seats.map(
            (s) =>
              `      ${s.seat}: ${s.hcp[0]}-${s.hcp[1]} HCP; ${s.lengths.map((l) => `${l.length} ${l.suit} ${percent(l.chance)}`).join(", ")}`,
          ),
          `      Honors: ${odds.honors.map((h) => `${h.card} ${h.seat} ${percent(h.chance)}`).join(", ") || "none"}`,
          `    Cards: ${[...worth].map(([figures, group]) => `${group.join("/")} ${figures}`).join(" | ")}`,
        );
        if (v.agreements.length > 0) {
          lines.push(
            `    Carding agreements (the cards each rule allows): ${v.agreements.map((g) => `${g.rule} in ${g.suit}: ${g.allowed.join(" ")}`).join(" | ")}`,
          );
        }
        if (v.attitude) {
          lines.push(
            "    Signal: a card that does not try to win this trick is an attitude signal (D4).",
          );
        }
        const rule = verdict.rule
          ? `; ${verdict.rule.kept ? "keeps" : "BREAKS"} ${verdict.rule.id}`
          : "";
        const best = odds.options[0].card;
        lines.push(
          `    -> played ${c.card} (${ordinal(held.indexOf(c.card[1]) + 1)} of ${held}). COMPUTED: ${verdict.verdict}${verdict.unsettled ? " (not settled: the average loss is within the sampling error)" : ""}; ${best === c.card ? "it is the best card" : `against the best card ${best} it ${differs(verdict.loss, verdict.unit, true)} (${figure(verdict.sure, verdict.unit)} clear of the sampling error), takes ${verdict.tricks.played.toFixed(2)} expected tricks against ${verdict.tricks.best.toFixed(2)} and ${goal} the contract ${percent(verdict.chance.played)} against ${percent(verdict.chance.best)}`}${rule}; indicated: ${verdict.indicated.join(" ")}`,
        );
        const { why } = verdict;
        if (why) {
          lines.push(
            `    Where it loses: when ${layout(why.when)} (${percent(why.share)} of the deals) it ${differs(why.loss, verdict.unit, true)} against ${why.against}; on the other deals it ${differs(Math.abs(why.otherwise), verdict.unit, why.otherwise >= 0)}. One such deal as drawn (an example, not the real layout), the cards still held: ${why.example.hands.map((h) => `${h.seat} ${showHand(h.hand)}`).join(" | ")}: ${why.against} takes ${why.example.best} tricks for the user's side, ${c.card} ${why.example.played}.`,
          );
        }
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
