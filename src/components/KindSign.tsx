// What kind of tournament it is, in Funbridge's own marks: Daily a calendar, a knockout a
// bracket, a Series a medal with its level, and the BP Circuit its logo with the rank below it.
import type { Icon } from "@tabler/icons-react";
import {
  IconAward,
  IconCalendar,
  IconCards,
  IconNumber10Small,
  IconNumber11Small,
  IconNumber1Small,
  IconNumber2Small,
  IconNumber3Small,
  IconNumber4Small,
  IconNumber5Small,
  IconNumber6Small,
  IconNumber7Small,
  IconNumber8Small,
  IconNumber9Small,
  IconTournament,
} from "@tabler/icons-react";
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

/** What the ranks are written with, as lines in a box 8.6 high and so wide. */
const GLYPHS = new Map<string, [width: number, d: string]>([
  ["0", [5, "M2.5 0A2.5 2.5 0 0 1 5 2.5V6.1A2.5 2.5 0 0 1 0 6.1V2.5A2.5 2.5 0 0 1 2.5 0Z"]],
  ["1", [2.2, "M0 1.9 2.2 0V8.6"]],
  ["2", [5, "M.1 2.4A2.45 2.45 0 1 1 4.4 4L0 8.6H5"]],
  ["5", [5, "M4.6 0H.8L.4 3.7A2.75 2.75 0 1 1 0 7.2"]],
  ["A", [6, "M0 8.6 3 0 6 8.6M1.1 5.6H4.9"]],
  ["E", [4.4, "M4.4 0H0V8.6H4.4M0 4.2H3.8"]],
  ["M", [6.4, "M0 8.6V0L3.2 5 6.4 0V8.6"]],
  ["R", [5, "M0 8.6V0H2.6A2.4 2.4 0 0 1 2.6 4.8H0M2.7 4.8 5 8.6"]],
  [
    "S",
    [
      5,
      "M4.7 1.5C4.2.5 3.4 0 2.5 0 1.1 0 .2.9.2 2.1c0 3 4.6 1.5 4.6 4.3 0 1.3-1 2.2-2.4 2.2C1.3 8.6.4 8 0 6.9",
    ],
  ],
  ["T", [5.2, "M0 0H5.2M2.6 0V8.6"]],
]);
const LINE = 2.2;
/** From the end of one glyph to the next, clear of their lines. */
const STEP = LINE + 0.9;

/** The rank below the logo, slanted, ending at (430, 283). */
function Rank({ text, height }: { text: string; height: number }) {
  const row = text.split("").flatMap((c) => {
    const glyph = GLYPHS.get(c);
    return glyph ? [glyph] : [];
  });
  const upTo = (n: number) => row.slice(0, n).reduce((sum, [width]) => sum + width + STEP, 0);
  return (
    <g
      transform={`translate(430 283) skewX(-10) scale(${height / 8.6}) translate(${STEP - upTo(row.length)} -4.3)`}
      fill="none"
      stroke="currentColor"
      strokeWidth={LINE}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {row.map(([, d], i) => (
        <path key={i} d={d} transform={`translate(${upTo(i)} 0)`} />
      ))}
    </g>
  );
}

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
      {colours && <Rank text={rank} height={masters ? 60 : 80} />}
    </svg>
  );
}

/** The number of each level of a Series, and where across its box of 24 the middle of it is. */
const LEVELS = new Map<string, [icon: Icon, middle: number]>([
  ["S1", [IconNumber1Small, 11.5]],
  ["S2", [IconNumber2Small, 12]],
  ["S3", [IconNumber3Small, 12]],
  ["S4", [IconNumber4Small, 12]],
  ["S5", [IconNumber5Small, 12]],
  ["S6", [IconNumber6Small, 12]],
  ["S7", [IconNumber7Small, 12]],
  ["S8", [IconNumber8Small, 12]],
  ["S9", [IconNumber9Small, 12]],
  ["S10", [IconNumber10Small, 13]],
  ["S11", [IconNumber11Small, 11.5]],
]);
const NUMBER = 16;

/** The medal of a Series with its level ("S11") on it; SNC has no number. */
function LevelMedal({ level }: { level: string | null }) {
  const label = `Series ${level ?? ""}`.trim();
  const number = LEVELS.get((level ?? "").toUpperCase());
  const [Level, middle] = number ?? [];
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="2.4 2 19.2 20"
      width={30}
      height={31}
      className={classes.mark}
    >
      <title>{label}</title>
      <IconAward stroke={1.1} />
      {Level && middle && (
        // The disc of the medal is around (12, 9).
        <Level x={12 - (middle * NUMBER) / 24} y={9 - NUMBER / 2} size={NUMBER} stroke={1.9} />
      )}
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
  if (family === "BP_CIRCUIT") {
    return <BpMark coefficient={coefficient} width={30} />;
  }
  if (family === "SERIES") {
    return <LevelMedal level={level} />;
  }
  return (
    <Sign
      icon={kind === "KNOCKOUT" ? IconTournament : family === "DAILY" ? IconCalendar : IconCards}
      label={familyText(family, kind)}
      size={20}
    />
  );
}
