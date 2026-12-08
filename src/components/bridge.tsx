import { Box, Group, Text } from "@mantine/core";
import {
  IconClubsFilled,
  IconDiamondsFilled,
  IconHeartFilled,
  IconSpadeFilled,
} from "@tabler/icons-react";
import type { CSSProperties, ReactNode } from "react";
import type { Call, Strain, Suit } from "../lib/bridge";
import { isSuit, parseContract } from "../lib/bridge";

// Standard four-colour deck: spades in text colour, hearts red, diamonds blue, clubs green.
export const SUIT_COLOR: Record<Suit, string> = {
  S: "var(--mantine-color-text)",
  H: "var(--mantine-color-red-text)",
  D: "var(--mantine-color-blue-text)",
  C: "var(--mantine-color-green-text)",
};

const SUIT_ICON = {
  S: IconSpadeFilled,
  H: IconHeartFilled,
  D: IconDiamondsFilled,
  C: IconClubsFilled,
};

export function SuitIcon({ suit, size = 14 }: { suit: Suit; size?: number }) {
  const I = SUIT_ICON[suit];
  return (
    <I
      size={size}
      color={SUIT_COLOR[suit]}
      aria-label={suit}
      style={{ flexShrink: 0, verticalAlign: "-0.12em" }}
    />
  );
}

export function StrainText({ strain, size = 14 }: { strain: Strain; size?: number }) {
  return strain === "NT" ? <span>NT</span> : <SuitIcon suit={strain} size={size} />;
}

const MONO = "var(--mantine-font-family-monospace)";

function Chip({
  children,
  w,
  h,
  muted,
}: {
  children: ReactNode;
  w?: number;
  h: number;
  muted?: boolean;
}) {
  const style: CSSProperties = {
    width: w,
    minWidth: w,
    height: h,
    padding: w ? 0 : "0 8px",
    borderRadius: 6,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
    fontFamily: MONO,
    fontSize: h >= 26 ? 13 : 12,
    fontWeight: 500,
    boxSizing: "border-box",
    border: muted ? "none" : "1px solid var(--mantine-color-default-border)",
    background: muted ? "var(--mantine-color-default-hover)" : "var(--mantine-color-default)",
    color: muted ? "var(--mantine-color-dimmed)" : undefined,
    flexShrink: 0,
  };
  return <span style={style}>{children}</span>;
}

export const X_SLOT = 24;

/**
 * A contract as chips: level + strain in one, X / XX in a second chip.
 * With `slot`, an empty space the size of the X chip keeps table columns aligned.
 */
export function ContractChip({
  contract,
  w = 48,
  h = 24,
  slot = false,
}: {
  contract: string | null;
  w?: number;
  h?: number;
  slot?: boolean;
}) {
  const c = parseContract(contract);
  if (!c) {
    return (
      <Group gap={3} wrap="nowrap" style={{ flexShrink: 0 }}>
        <Chip w={w} h={h} muted>
          {contract === "Pass" ? "Pass" : "—"}
        </Chip>
        {slot && <span style={{ width: X_SLOT }} />}
      </Group>
    );
  }
  return (
    <Group gap={3} wrap="nowrap" style={{ flexShrink: 0 }}>
      <Chip w={w} h={h}>
        {c.level}
        <StrainText strain={c.strain} size={h >= 26 ? 14 : 13} />
      </Chip>
      {c.doubled ? (
        <Chip w={X_SLOT} h={h}>
          {c.doubled}
        </Chip>
      ) : (
        slot && <span style={{ width: X_SLOT }} />
      )}
    </Group>
  );
}

/** A single call in the auction. */
export function CallChip({ call, w = 56, h = 26 }: { call: Call; w?: number; h?: number }) {
  if (call.kind === "pass") {
    return (
      <Chip w={w} h={h} muted>
        Pass
      </Chip>
    );
  }
  if (call.kind !== "bid") {
    return (
      <Chip w={w} h={h}>
        {call.kind.toUpperCase()}
      </Chip>
    );
  }
  return (
    <Chip w={w} h={h}>
      {call.level}
      <StrainText strain={call.strain} />
    </Chip>
  );
}

/** A card such as "♥Q". */
export function CardText({
  suit,
  rank,
  underline,
}: {
  suit: Suit;
  rank: string;
  underline?: boolean;
}) {
  return (
    <Box
      component="span"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 1,
        fontFamily: MONO,
        textDecoration: underline ? "underline" : undefined,
        textUnderlineOffset: 3,
      }}
    >
      <SuitIcon suit={suit} size={12} />
      {rank}
    </Box>
  );
}

/** A card written as suit and rank, such as "HQ". */
export function PlayingCard({ card }: { card: string }) {
  const suit = card[0];
  return isSuit(suit) ? <CardText suit={suit} rank={card.slice(1)} /> : <span>{card}</span>;
}

export function CardList({ cards }: { cards: Array<string> }) {
  return (
    <Box component="span" style={{ display: "inline-flex", flexWrap: "wrap", gap: 6 }}>
      {cards.map((c) => (
        <PlayingCard key={c} card={c} />
      ))}
    </Box>
  );
}

/** A call written as text, such as "1NT", "2H", "X" or "Pass". */
export function CallText({ text }: { text: string }) {
  const strain = text.slice(1);
  return (
    <Box
      component="span"
      style={{ display: "inline-flex", alignItems: "center", gap: 1, fontFamily: MONO }}
    >
      {isSuit(strain) ? (
        <>
          {text[0]}
          <SuitIcon suit={strain} size={12} />
        </>
      ) : (
        text
      )}
    </Box>
  );
}

export function Mono({
  children,
  c,
  fz = "sm",
  fw,
}: {
  children: ReactNode;
  c?: string;
  fz?: string | number;
  fw?: number;
}) {
  return (
    <Text component="span" ff="monospace" fz={fz} fw={fw} style={{ color: c }}>
      {children}
    </Text>
  );
}
