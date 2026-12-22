// The review's prose, drawn in the notation it is written in (lib/notation.ts): cards, contracts
// and calls as everywhere in the app, and references that open to what they name.
import { Popover, Text } from "@mantine/core";
import type { ReactNode } from "react";
import { createContext, useContext } from "react";
import { readNotation } from "../lib/notation";
import type { CardMoment } from "../lib/replay";
import type { Claim } from "../lib/review/info";
import { describe } from "../lib/review/info";
import { FRAMEWORK, ruleById, SAYC } from "../lib/review/knowledge";
import type { DecisionKey } from "../lib/review/prompt";
import { CallText, CardText, ContractText, SuitIcon } from "./cards";
import classes from "./cards.module.css";

/** What a text can refer to besides the rules: the board it is about. */
export interface ProseBoard {
  claims: Array<Claim>;
  cards: Array<CardMoment>;
  onGo: (key: DecisionKey) => void;
}
const Board = createContext<ProseBoard | null>(null);
export const ProseOf = Board.Provider;

function Opening({ id, children }: { id: string; children: ReactNode }) {
  return (
    <Popover width={290} withArrow shadow="md">
      <Popover.Target>
        <button type="button" className={classes.ref}>
          {id}
        </button>
      </Popover.Target>
      <Popover.Dropdown>{children}</Popover.Dropdown>
    </Popover>
  );
}

function Ref({ id }: { id: string }) {
  const board = useContext(Board);
  if (id.startsWith("#")) {
    const card = board?.cards.find((c) => `#${c.n}` === id);
    return card ? (
      <button type="button" className={classes.ref} onClick={() => board?.onGo(card.key)}>
        {card.trick}トリック目の
        <CardText card={card.card} />
      </button>
    ) : (
      <span className={classes.ref}>{id}</span>
    );
  }
  const claim = board?.claims.find((c) => c.id === id);
  if (claim) {
    return (
      <Opening id={id}>
        <Text component="div" fz="sm">
          <b>{claim.seat}</b>: <Prose text={describe(claim.shows)} />
        </Text>
        <Text component="div" fz="xs" c="dimmed" mt={4}>
          <Prose text={claim.note} />
        </Text>
      </Opening>
    );
  }
  const rule = FRAMEWORK.find((e) => e.id === id) ?? ruleById(SAYC, id);
  return rule ? (
    <Opening id={id}>
      <Text component="div" fz="sm" fw={650}>
        <Prose text={rule.title} />
      </Text>
      <Text component="div" fz="sm" c="dimmed" mt={4} lh={1.7}>
        <Prose text={rule.body} />
      </Text>
    </Opening>
  ) : (
    <span className={classes.ref}>{id}</span>
  );
}

const NO_RULES: ReadonlySet<string> = new Set();

/**
 * `rules`: the ids the text may cite, some of which ("D2") read like cards. `plain`: references do
 * not open, for texts inside something that is itself pressed.
 */
export function Prose({
  text,
  rules = NO_RULES,
  plain = false,
}: {
  text: string;
  rules?: ReadonlySet<string>;
  plain?: boolean;
}) {
  return readNotation(text, rules).map((p, i) => {
    switch (p.kind) {
      case "text": {
        return p.text;
      }
      case "suit": {
        return (
          <span key={i} className={classes.text}>
            <SuitIcon suit={p.suit} />
            {p.count}
          </span>
        );
      }
      case "cards": {
        return (
          <span key={i} className={classes.text}>
            <SuitIcon suit={p.suit} />
            {p.ranks}
          </span>
        );
      }
      case "contract": {
        return <ContractText key={i} contract={p.contract} />;
      }
      case "call": {
        return <CallText key={i} text={p.call} />;
      }
      case "ref": {
        return plain ? (
          <span key={i} className={classes.ref}>
            {p.id}
          </span>
        ) : (
          <Ref key={i} id={p.id} />
        );
      }
      default: {
        return (
          <b key={i} className={classes.text}>
            {p.from} → {p.to}
          </b>
        );
      }
    }
  });
}
