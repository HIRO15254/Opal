// Suits, cards, calls and contracts as text.
import { IconArrowRight } from "@tabler/icons-react";
import type { Strain, Suit } from "../lib/bridge";
import { isSuit, parseContract, resultText, SUITS } from "../lib/bridge";
import { suitOf } from "../lib/replay";
import type { Hand } from "../lib/review/info";
import classes from "./cards.module.css";

const SHAPE: Record<Suit, string> = {
  S: "M12 1.8C9.2 6.4 3 9.6 3 14.4a4.4 4.4 0 0 0 7.7 2.9c-.2 1.9-1 3.5-2.6 4.9h7.8c-1.6-1.4-2.4-3-2.6-4.9a4.4 4.4 0 0 0 7.7-2.9c0-4.8-6.2-8-9-12.6z",
  H: "M12 21.6C6.2 17 2.4 13.4 2.4 8.8a5.1 5.1 0 0 1 9.6-2.5 5.1 5.1 0 0 1 9.6 2.5c0 4.6-3.8 8.2-9.6 12.8z",
  D: "M12 1.6 20 12l-8 10.4L4 12z",
  C: "M12 1.8a4.7 4.7 0 0 1 4.1 7 4.7 4.7 0 1 1-2.8 7.6c.2 2.3 1 4.3 2.6 5.8H8.1c1.6-1.5 2.4-3.5 2.6-5.8a4.7 4.7 0 1 1-2.8-7.6 4.7 4.7 0 0 1 4.1-7z",
};
export const SUIT_NAME: Record<Suit, string> = {
  S: "スペード",
  H: "ハート",
  D: "ダイヤ",
  C: "クラブ",
};

/** A suit at the size of the text around it. */
export function SuitIcon({ suit }: { suit: Suit }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={classes.suit}
      data-suit={suit}
      role="img"
      aria-label={SUIT_NAME[suit]}
    >
      <path d={SHAPE[suit]} />
    </svg>
  );
}

/** "SK" as ♠K. */
export function CardText({ card }: { card: string }) {
  return (
    <span className={classes.text}>
      <SuitIcon suit={suitOf(card)} />
      {card.slice(1)}
    </span>
  );
}

/** From what was chosen to what is recommended, at the size of the text around it. */
export const Arrow = ({ label = "推奨は" }: { label?: string }) => (
  <IconArrowRight className={classes.arrow} stroke={2.2} role="img" aria-label={label} />
);

export function CardList({ cards }: { cards: Array<string> }) {
  return (
    <span className={classes.list}>
      {cards.map((c) => (
        <CardText key={c} card={c} />
      ))}
    </span>
  );
}

function StrainText({ strain }: { strain: Strain }) {
  return strain === "NT" ? "NT" : <SuitIcon suit={strain} />;
}

/**
 * "1H", "Pass", "X". A bid is framed as a contract is, to tell it from a card; `bare` in the
 * auction itself, where every call has a cell of its own.
 */
export function CallText({ text, bare = false }: { text: string; bare?: boolean }) {
  const m = /^([1-7])(NT|[SHDC])$/.exec(text);
  const strain = m?.[2];
  return m && strain ? (
    <span className={bare ? classes.text : classes.contract}>
      {m[1]}
      <StrainText strain={isSuit(strain) ? strain : "NT"} />
    </span>
  ) : (
    <span className={classes.text}>
      {text === "Pass" ? "パス" : text === "X" ? "ダブル" : text === "XX" ? "リダブル" : text}
    </span>
  );
}

/** "4HX", always in a frame: that is how a contract is told from a card. */
export function ContractText({ contract }: { contract: string | null }) {
  const c = parseContract(contract);
  if (!c) {
    return contract ? <span className={classes.contract}>パスアウト</span> : <span>—</span>;
  }
  return (
    <span className={classes.contract}>
      {c.level}
      <StrainText strain={c.strain} />
      {c.doubled && <small>{c.doubled}</small>}
    </span>
  );
}

/** A contract with its declarer and, when given, the tricks over or under. */
export function PlayedText({
  contract,
  declarer,
  tricks = null,
}: {
  contract: string | null;
  declarer: string | null;
  tricks?: number | null;
}) {
  const result = resultText(parseContract(contract), tricks);
  return (
    <span className={classes.text}>
      <ContractText contract={contract} />
      {declarer && ` ${declarer}`}
      {result && ` ${result}`}
    </span>
  );
}

/** A hand on one line. */
export function HandText({ hand }: { hand: Hand }) {
  return (
    <span className={classes.hand}>
      {SUITS.map((u) => (
        <span key={u} className={classes.text}>
          <SuitIcon suit={u} />
          {hand[u] || "—"}
        </span>
      ))}
    </span>
  );
}
