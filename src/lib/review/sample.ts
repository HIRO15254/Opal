// Which deals to solve, and how much each counts: solving takes nearly all the time, while drawing
// deals and looking at them takes next to none. Of many deals drawn those are solved that stand for
// all of them best, and what chance has still given them is taken out of the averages.
import { SUITS } from "../bridge";

/** The mean of the values and its standard error. */
export function meanOf(values: Array<number>) {
  const n = values.length;
  const mean = values.reduce((sum, x) => sum + x, 0) / n;
  return { mean, error: Math.sqrt(values.reduce((sum, x) => sum + (x - mean) ** 2, 0)) / n };
}

/** The mean of a value over the deals and its standard error. */
export type Mean = typeof meanOf;

/** What is looked at of a deal with two hidden hands: what the first of them has. */
export interface Look {
  /** Its honors, one bit each: five a suit. */
  honors: number;
  /** Its length in each suit. */
  s: number;
  h: number;
  d: number;
  c: number;
}
// How much it matters who has an honor, and a card more or less in a suit: deals further apart than
// about one say little of each other.
const HONORS = [
  { rank: "A", weight: 0.95 },
  { rank: "K", weight: 0.95 },
  { rank: "Q", weight: 0.75 },
  { rank: "J", weight: 0.55 },
  { rank: "T", weight: 0.4 },
];
const LENGTH = 0.68;

/** The unseen cards of the first hidden hand as a look, from who owns each card. */
export function looker(unseen: Array<{ suit: (typeof SUITS)[number]; rank: string }>) {
  const cards = unseen.map(({ suit, rank }) => {
    const at = HONORS.findIndex((h) => h.rank === rank);
    const i = SUITS.indexOf(suit);
    return { i, bit: at < 0 ? 0 : 1 << (HONORS.length * i + at) };
  });
  return (owners: Uint8Array): Look => {
    const lengths = SUITS.map(() => 0);
    let honors = 0;
    cards.forEach(({ i, bit }, j) => {
      if (owners[j] === 0) {
        lengths[i]++;
        honors |= bit;
      }
    });
    const [s, h, d, c] = lengths;
    return { honors, s, h, d, c };
  };
}

/** A number for each look, close together for looks that are like each other. */
export const placeOf = ({ honors, s, h, d }: Look) => ((s * 16 + h) * 16 + d) * 2 ** 20 + honors;

/** How much deals say of each other: 1 of the same, less the further apart they are. */
interface Likeness<T> {
  add(x: T): void;
  /** Writes how alike deal `i`, by the order they were added in, and the first `count` are. */
  row(i: number, count: number, to: Float64Array): void;
}

/** Of points in space. */
export function pointLikeness(): Likeness<Array<number>> {
  const all: Array<Array<number>> = [];
  return {
    add(x) {
      all.push(x);
    },
    row(i, count, to) {
      const x = all[i];
      for (let j = 0; j < count; j++) {
        const y = all[j];
        let apart = 0;
        for (let k = 0; k < x.length; k++) {
          const by = x[k] - y[k];
          apart += by * by;
        }
        to[j] = Math.exp(-apart);
      }
    },
  };
}

// The same for looks, with the exponentials worked out before: by the honors of two suits that
// differ, and by the sum of the squares of the differences in length.
const HALF = 2 * HONORS.length;
const BY_HONORS = Float64Array.from({ length: 1 << HALF }, (_, bits) =>
  Math.exp(
    -Array.from({ length: HALF }, (__, k) =>
      bits & (1 << k) ? HONORS[k % HONORS.length].weight ** 2 : 0,
    ).reduce((sum, x) => sum + x, 0),
  ),
);
const BY_LENGTHS = Float64Array.from({ length: 4 * 13 ** 2 + 1 }, (_, apart) =>
  Math.exp(-apart * LENGTH ** 2),
);

/** Of looks, for `most` deals or fewer. */
export function lookLikeness(most: number): Likeness<Look> {
  const honors = new Int32Array(most);
  const [s, h, d, c] = SUITS.map(() => new Int32Array(most));
  let size = 0;
  return {
    add(x) {
      honors[size] = x.honors;
      s[size] = x.s;
      h[size] = x.h;
      d[size] = x.d;
      c[size] = x.c;
      size++;
    },
    row(i, count, to) {
      const [bits, si, hi, di, ci] = [honors[i], s[i], h[i], d[i], c[i]];
      for (let j = 0; j < count; j++) {
        const differ = bits ^ honors[j];
        const ds = si - s[j];
        const dh = hi - h[j];
        const dd = di - d[j];
        const dc = ci - c[j];
        to[j] =
          BY_HONORS[differ & ((1 << HALF) - 1)] *
          BY_HONORS[differ >> HALF] *
          BY_LENGTHS[ds * ds + dh * dh + dd * dd + dc * dc];
      }
    },
  };
}

// The part of a value that how deals look does not tell, against the part it does.
const UNTOLD = 0.1;

/**
 * Chooses deals to solve among those drawn (kernel herding) and averages over them what stands for
 * all (kernel ridge regression). There may be `most` deals in all. `placeOf` gives deals that are
 * the same to `alike`, and only those, the same number; solving goes by it, for deals solved after
 * ones like them take less time.
 */
export function sampler<T>(
  alike: Likeness<T>,
  most: number,
  placeOf: (x: T, i: number) => number = (_, i) => i,
) {
  // Deals that are the same to `alike` are one kind and are looked at once.
  const kinds = new Map<number, number>();
  const places: Array<number> = [];
  const waiting: Array<Array<number>> = [];
  const kindOf: Array<number> = [];
  /** The kind of each deal chosen. */
  const chosen: Array<number> = [];
  // Per kind: its deals, how many were chosen, and how alike all deals are to it together and
  // those chosen.
  const size = new Float64Array(most);
  const solved = new Float64Array(most);
  const near = new Float64Array(most);
  const covered = new Float64Array(most);
  const row = new Float64Array(most);
  const cover = (kind: number) => {
    solved[kind]++;
    alike.row(kind, places.length, row);
    for (let j = 0; j < places.length; j++) {
      covered[j] += row[j];
    }
  };
  return {
    /** Adds deals to choose from, in random order. */
    add(more: Array<T>) {
      const known = places.length;
      const fresh = new Float64Array(known + more.length);
      for (const x of more) {
        const place = placeOf(x, kindOf.length);
        let kind = kinds.get(place);
        if (kind === undefined) {
          kind = places.length;
          kinds.set(place, kind);
          places.push(place);
          waiting.push([]);
          alike.add(x);
        }
        waiting[kind].push(kindOf.length);
        kindOf.push(kind);
        fresh[kind]++;
        size[kind]++;
      }
      for (let i = 0; i < places.length; i++) {
        alike.row(i, i, row);
        const counts = i < known ? fresh : size;
        let sum = fresh[i];
        for (let j = 0; j < i; j++) {
          near[j] += fresh[i] * row[j];
          sum += counts[j] * row[j];
        }
        near[i] += sum;
        if (i >= known) {
          for (let j = 0; j < known; j++) {
            covered[i] += solved[j] * row[j];
          }
        }
      }
    },

    /**
     * Chooses `count` more so that together with those before they stand for all: each time the one
     * the most like all and the least like those chosen. Returns their places among those added.
     */
    choose(count: number): Array<number> {
      const found: Array<{ deal: number; kind: number }> = [];
      while (found.length < count) {
        const n = chosen.length + found.length + 1;
        let best = -1;
        let highest = -Infinity;
        for (let i = 0; i < places.length; i++) {
          const worth = near[i] / kindOf.length - covered[i] / n;
          if (worth > highest && solved[i] < size[i]) {
            highest = worth;
            best = i;
          }
        }
        found.push({ deal: waiting[best][solved[best]], kind: best });
        cover(best);
      }
      found.sort((x, y) => places[x.kind] - places[y.kind]);
      chosen.push(...found.map((x) => x.kind));
      return found.map((x) => x.deal);
    },

    /** Has the first `count` deals solved instead. */
    takeFirst(count: number) {
      const first = kindOf.slice(0, count);
      first.forEach(cover);
      chosen.push(...first);
    },

    /** Averages values given for each deal chosen, in the order they were chosen. */
    mean(): Mean {
      const n = chosen.length;
      const all = kindOf.length;
      const likeness = chosen.map((i) => {
        alike.row(i, places.length, row);
        return Float64Array.from(chosen, (j) => row[j]);
      });
      // How alike the deals chosen are to all on average, and all to each other.
      const wanted = chosen.map((i) => near[i] / all);
      const usual = near.reduce((sum, x, i) => sum + x * size[i], 0) / all ** 2;
      const rows = likeness.map((row) => row.reduce((sum, x) => sum + x, 0) / n);
      const whole = rows.reduce((sum, x) => sum + x, 0) / n;
      const lift = wanted.reduce((sum, x) => sum + x, 0) / n;
      const solve = solver(
        likeness.map((row, i) =>
          row.map((x, j) => x - rows[i] - rows[j] + whole + (i === j ? UNTOLD : 0)),
        ),
      );
      const weights = solve(wanted.map((x, i) => x - rows[i] - lift + whole)).map((x) => x + 1 / n);
      // What the weights leave open, for a value that varies by one.
      let open = usual;
      weights.forEach((w, i) => {
        const row = likeness[i];
        open += w * (UNTOLD * w - 2 * wanted[i]);
        weights.forEach((v, j) => {
          open += w * v * row[j];
        });
      });
      return (values) => {
        const plain = values.reduce((sum, x) => sum + x, 0) / n;
        const off = values.map((x) => x - plain);
        const spread = off.reduce((sum, x) => sum + x * x, 0) / (n - 1);
        if (spread === 0) {
          return { mean: plain, error: 0 };
        }
        const varies = solve(off).reduce((sum, x, i) => sum + x * off[i], 0) / (n - 1);
        return {
          mean: values.reduce((sum, x, i) => sum + x * weights[i], 0),
          error: Math.sqrt(varies * Math.max(0, open) + spread / all),
        };
      };
    },
  };
}

/** Solves equations with a symmetric positive definite matrix (Cholesky), which is overwritten. */
function solver(matrix: Array<Float64Array>) {
  const n = matrix.length;
  matrix.forEach((row, i) => {
    for (let j = 0; j <= i; j++) {
      const other = matrix[j];
      let left = row[j];
      for (let k = 0; k < j; k++) {
        left -= row[k] * other[k];
      }
      row[j] = i === j ? Math.sqrt(left) : left / other[j];
    }
  });
  return (values: Array<number>): Array<number> => {
    const found = [...values];
    for (let i = 0; i < n; i++) {
      const row = matrix[i];
      for (let j = 0; j < i; j++) {
        found[i] -= row[j] * found[j];
      }
      found[i] /= row[i];
    }
    for (let i = n - 1; i >= 0; i--) {
      const row = matrix[i];
      found[i] /= row[i];
      for (let j = 0; j < i; j++) {
        found[j] -= row[j] * found[i];
      }
    }
    return found;
  };
}
