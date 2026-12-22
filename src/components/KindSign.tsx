// What kind of tournament it is, in Funbridge's own marks: Daily a calendar, a knockout a
// bracket, and the BP Circuit its logo with the rank below it. A Series is a medal with its level.
import { IconCalendar, IconCards, IconTournament } from "@tabler/icons-react";
import { useId } from "react";
import { familyText } from "../lib/format";
import classes from "./Fact.module.css";
import { Sign } from "./Fact";

const B_PATH =
  "M40 30H205C232 30 248 48 248 76C248 96 240 110 228 120C246 130 256 146 256 168C256 200 236 220 206 220H40L118 125ZM130 72H200C209 72 212 79 212 88C212 98 208 104 198 104H158ZM156 140H206C215 140 219 148 219 160C219 174 214 182 204 182H125Z";
const P_PATH =
  "M270 30H395C428 30 446 52 446 92C446 134 426 158 392 158H332V220H270ZM308 72H388C401 72 406 80 406 94C406 110 399 117 386 117H342Z";

/** The colours of the ranks: the B wears them, the rest is the text's own. */
const RANKS = new Map([
  ["100", ["#62e8cc", "#19ad94"]],
  ["200", ["#f2a444", "#a5601f"]],
  ["500", ["#e6e6ea", "#86868d"]],
  ["1000", ["#f7cf3a", "#c48d0a"]],
  ["MASTERS", ["#8f52ff", "#3a2ee0"]],
]);

/** The BP Circuit's logo; with a known coefficient ("BP200"), in its colours and with its number. */
export function BpMark({ coefficient, width }: { coefficient: string | null; width: number }) {
  const id = `bp${useId().replaceAll(/[^a-zA-Z0-9]/g, "")}`;
  const rank = (coefficient ?? "").toUpperCase().replace(/^BP\s*/, "");
  const colours = RANKS.get(rank);
  const masters = rank === "MASTERS";
  const height = colours ? 315 : 210;
  const label = colours ? (masters ? "BP Masters" : `BP${rank}`) : "BP Circuit";
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`30 20 425 ${height}`}
      width={width}
      height={Math.round((width * height) / 425)}
      fill="currentColor"
      className={classes.mark}
    >
      <title>{label}</title>
      {colours && (
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="0.3">
          <stop offset="0" stopColor={colours[0]} />
          <stop offset="1" stopColor={colours[1]} />
        </linearGradient>
      )}
      <path fill={colours ? `url(#${id})` : undefined} fillRule="evenodd" d={B_PATH} />
      <path fillRule="evenodd" d={P_PATH} />
      {colours && (
        <text
          x="446"
          y={masters ? 322 : 328}
          textAnchor="end"
          fontFamily="Inter, Arial, sans-serif"
          fontStyle="italic"
          fontWeight={800}
          fontSize={masters ? 100 : 120}
          {...(masters ? { textLength: 416, lengthAdjust: "spacingAndGlyphs" } : {})}
        >
          {rank}
        </text>
      )}
    </svg>
  );
}

/** A medal with the level of a Series ("S11") on it, drawn with Tabler's line. */
function LevelMedal({ level }: { level: string | null }) {
  const label = `Series ${level ?? ""}`.trim();
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 28 32"
      width={28}
      height={32}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={classes.mark}
    >
      <title>{label}</title>
      <path d="M7.5 20.5 5 30l4.6-2 3.2 3 1.2-7.2M20.5 20.5 23 30l-4.6-2-3.2 3-1.2-7.2" />
      <circle cx={14} cy={12.5} r={10.8} />
      <text
        x={14}
        y={12.5}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={12}
        fontWeight={700}
        fill="currentColor"
        stroke="none"
      >
        {(level ?? "").replace(/^S/i, "")}
      </text>
    </svg>
  );
}

export function KindSign({
  family,
  kind,
  coefficient,
  level,
}: {
  family: string;
  kind: string | null;
  coefficient: string | null;
  /** Of a Series. */
  level: string | null;
}) {
  const label = familyText(family, kind);
  if (family === "BP_CIRCUIT") {
    return <BpMark coefficient={coefficient} width={30} />;
  }
  if (family === "SERIES") {
    return <LevelMedal level={level} />;
  }
  return (
    <Sign
      icon={kind === "KNOCKOUT" ? IconTournament : family === "DAILY" ? IconCalendar : IconCards}
      label={label}
      size={20}
    />
  );
}
