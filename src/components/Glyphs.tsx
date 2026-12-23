// Figures and capitals drawn as lines, for the signs that carry some: text sits differently in
// every font, and none of them puts it in the very middle.

/** A line in a box 8.6 high and `width` wide. */
const GLYPHS = new Map<string, { width: number; d: string }>([
  [
    "0",
    { width: 5, d: "M2.5 0A2.5 2.5 0 0 1 5 2.5V6.1A2.5 2.5 0 0 1 0 6.1V2.5A2.5 2.5 0 0 1 2.5 0Z" },
  ],
  ["1", { width: 2.2, d: "M0 1.9 2.2 0V8.6" }],
  ["2", { width: 5, d: "M.1 2.4A2.45 2.45 0 1 1 4.4 4L0 8.6H5" }],
  ["3", { width: 5, d: "M.2 0H4.8L2.3 3.3A2.65 2.65 0 1 1 .1 7.3" }],
  ["4", { width: 5, d: "M3.6 8.6V0L0 6.2H5" }],
  ["5", { width: 5, d: "M4.6 0H.8L.4 3.7A2.75 2.75 0 1 1 0 7.2" }],
  ["6", { width: 5, d: "M3.9 0C1.8 1.6 0 3.6 0 6.1a2.5 2.5 0 1 0 5 0a2.5 2.5 0 0 0-5 0" }],
  ["7", { width: 5, d: "M0 0H5L1.8 8.6" }],
  [
    "8",
    {
      width: 5,
      d: "M2.5 0a2.1 2.1 0 1 1 0 4.2a2.1 2.1 0 1 1 0-4.2ZM2.5 4.2a2.2 2.2 0 1 1 0 4.4a2.2 2.2 0 1 1 0-4.4Z",
    },
  ],
  ["9", { width: 5, d: "M1.1 8.6C3.2 7 5 5 5 2.5a2.5 2.5 0 1 0-5 0a2.5 2.5 0 0 0 5 0" }],
  ["A", { width: 6, d: "M0 8.6 3 0 6 8.6M1.1 5.6H4.9" }],
  ["C", { width: 4.8, d: "M4.8 1.6A2.5 2.5 0 0 0 0 2.7V5.9A2.5 2.5 0 0 0 4.8 7" }],
  ["E", { width: 4.4, d: "M4.4 0H0V8.6H4.4M0 4.2H3.8" }],
  ["M", { width: 6.4, d: "M0 8.6V0L3.2 5 6.4 0V8.6" }],
  ["N", { width: 5, d: "M0 8.6V0L5 8.6V0" }],
  ["R", { width: 5, d: "M0 8.6V0H2.6A2.4 2.4 0 0 1 2.6 4.8H0M2.7 4.8 5 8.6" }],
  [
    "S",
    {
      width: 5,
      d: "M4.7 1.5C4.2.5 3.4 0 2.5 0 1.1 0 .2.9.2 2.1c0 3 4.6 1.5 4.6 4.3 0 1.3-1 2.2-2.4 2.2C1.3 8.6.4 8 0 6.9",
    },
  ],
  ["T", { width: 5.2, d: "M0 0H5.2M2.6 0V8.6" }],
]);
const HEIGHT = 8.6;
/** Between two glyphs, clear of their lines. */
const GAP = 0.9;

/**
 * Part of an svg: the text with its middle at (x, y), or its right end there, in the colour of the
 * text around it.
 */
export function Glyphs({
  text,
  x,
  y,
  height,
  weight,
  slant = 0,
  end = false,
}: {
  /** Of the figures and capitals above; others are left out. */
  text: string;
  x: number;
  y: number;
  height: number;
  /** The width of the line, for a height of 8.6. */
  weight: number;
  /** In degrees. */
  slant?: number;
  /** x is the right end. */
  end?: boolean;
}) {
  const row = text.split("").flatMap((c) => GLYPHS.get(c) ?? []);
  const step = weight + GAP;
  const width = row.reduce((sum, g) => sum + g.width + step, -step);
  return (
    <g
      transform={`translate(${x} ${y}) skewX(${-slant}) scale(${height / HEIGHT}) translate(${end ? -width : -width / 2} ${-HEIGHT / 2})`}
      fill="none"
      stroke="currentColor"
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {row.map((g, i) => (
        <path
          key={i}
          d={g.d}
          transform={`translate(${row.slice(0, i).reduce((sum, h) => sum + h.width + step, 0)} 0)`}
        />
      ))}
    </g>
  );
}
