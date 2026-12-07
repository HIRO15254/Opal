import { IconCalendar, IconStarFilled, IconTournament } from "@tabler/icons-react";
import { useId } from "react";

// Tournament type marks after Funbridge: Daily = calendar, Series = star in a circle,
// BP Circuit = the BP logo, knockout = bracket.

const B_PATH =
  "M40 30H205C232 30 248 48 248 76C248 96 240 110 228 120C246 130 256 146 256 168C256 200 236 220 206 220H40L118 125ZM130 72H200C209 72 212 79 212 88C212 98 208 104 198 104H158ZM156 140H206C215 140 219 148 219 160C219 174 214 182 204 182H125Z";
const P_PATH =
  "M270 30H395C428 30 446 52 446 92C446 134 426 158 392 158H332V220H270ZM308 72H388C401 72 406 80 406 94C406 110 399 117 386 117H342Z";

export function BpLogo({ size = 16, color = "currentColor" }: { size?: number; color?: string }) {
  return (
    <svg
      viewBox="30 20 425 210"
      width={Math.round(size * 1.15)}
      height={Math.round(size * 0.57)}
      fill={color}
      fillRule="evenodd"
      aria-label="BP Circuit"
      role="img"
      style={{ flexShrink: 0 }}
    >
      <path d={B_PATH} />
      <path d={P_PATH} />
    </svg>
  );
}

export function StarCircle({
  size = 16,
  color = "currentColor",
}: {
  size?: number;
  color?: string;
}) {
  return (
    <span
      aria-label="Series"
      role="img"
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        border: `1.5px solid ${color}`,
        color,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        boxSizing: "border-box",
        flexShrink: 0,
      }}
    >
      <IconStarFilled size={Math.round(size * 0.55)} />
    </span>
  );
}

/** Number in a circle: a Series level such as 11. */
export function LevelCircle({ level, size = 36 }: { level: string; size?: number }) {
  const label = level.replace(/^S/, "");
  return (
    <span
      aria-label={`Level ${level}`}
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        border: "1.5px solid var(--mantine-color-dimmed)",
        color: "var(--mantine-color-dimmed)",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "var(--mantine-font-family-monospace)",
        fontSize: Math.round(size * 0.4),
        fontWeight: 600,
        flexShrink: 0,
      }}
    >
      {label}
    </span>
  );
}

export function TypeIcon({
  family,
  kind,
  size = 16,
}: {
  family: string;
  kind: string | null;
  size?: number;
}) {
  const color = "var(--mantine-color-dimmed)";
  if (kind === "KNOCKOUT") {
    return (
      <IconTournament size={size} color={color} aria-label="Knockout" style={{ flexShrink: 0 }} />
    );
  }
  if (family === "DAILY") {
    return <IconCalendar size={size} color={color} aria-label="Daily" style={{ flexShrink: 0 }} />;
  }
  if (family === "SERIES") {
    return <StarCircle size={size} color={color} />;
  }
  if (family === "BP_CIRCUIT") {
    return <BpLogo size={size} color={color} />;
  }
  return null;
}

// BP rank badges: the B in the rank's gradient, the P and the rank in text colour.
const BP_GRADIENT = new Map([
  ["100", ["#62e8cc", "#19ad94"]],
  ["200", ["#f2a444", "#a5601f"]],
  ["500", ["#e6e6ea", "#86868d"]],
  ["1000", ["#f7cf3a", "#c48d0a"]],
  ["MASTERS", ["#8f52ff", "#3a2ee0"]],
]);

/** "BP200" → badge. Unknown values render nothing. */
export function BpBadge({
  coefficient,
  height = 18,
}: {
  coefficient: string | null;
  height?: number;
}) {
  const id = useId();
  const r = (coefficient ?? "").toUpperCase().replace(/^BP\s*/, "");
  const g = BP_GRADIENT.get(r);
  if (!g) {
    return null;
  }
  const gid = `bp${id.replaceAll(/[^a-zA-Z0-9]/g, "")}`;
  const masters = r === "MASTERS";
  return (
    <svg
      role="img"
      aria-label={masters ? "BP Masters" : `BP${r}`}
      viewBox="30 20 425 315"
      width={Math.round((height * 425) / 315)}
      height={height}
      style={{ flexShrink: 0, color: "var(--mantine-color-text)" }}
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="0.3">
          <stop offset="0" stopColor={g[0]} />
          <stop offset="1" stopColor={g[1]} />
        </linearGradient>
      </defs>
      <path fill={`url(#${gid})`} fillRule="evenodd" d={B_PATH} />
      <path fill="currentColor" fillRule="evenodd" d={P_PATH} />
      <text
        x="446"
        y={masters ? 322 : 328}
        textAnchor="end"
        fontFamily="Inter, Arial, sans-serif"
        fontStyle="italic"
        fontWeight={800}
        fontSize={masters ? 100 : 120}
        fill="currentColor"
        {...(masters ? { textLength: 416, lengthAdjust: "spacingAndGlyphs" } : {})}
      >
        {masters ? "MASTERS" : r}
      </text>
    </svg>
  );
}
