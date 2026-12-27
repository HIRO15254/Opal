// The double dummy solver for the simulations: it takes most of the time a board does, so it is a
// faster one than DDS (solver.ts), made for this (scripts/solver, which builds tricks.wasm).
// Deals solved one after another with the same trumps share what was found. Pure.
import type { Seat, Suit } from "../bridge";
import { SEATS, SUITS } from "../bridge";
import type { Hand } from "./info";
import { ORDER } from "./leads";

/** The cards still held, the current trick and who led it. */
export interface Position {
  trump: Suit | null;
  leader: Seat;
  /** Cards played to the current trick, from the leader on. */
  trick: Array<string>;
  hands: Record<Seat, Hand>;
}

/** `near`: a number of tricks the answer is probably close to; it only saves time. */
export interface TrickSolver {
  /**
   * Every legal card of the player to move, by suit from the highest down, with the tricks that
   * player's side still takes, the current trick included.
   */
  cardTricks(p: Position, near?: number): Array<[card: string, tricks: number]>;
  /** The most tricks the side on lead takes with all four hands in view. */
  leaderTricks(p: Omit<Position, "trick">, near?: number): number;
  /**
   * About what `leaderTricks` answers on a whole deal: off by about half a trick, but a thousand times
   * quicker (scripts/solver/estimate.h).
   */
  leaderEstimate(p: Omit<Position, "trick">): number;
}

type Raw = (...args: Array<number>) => number;
interface Exports {
  memory: WebAssembly.Memory;
  hands_at: Raw;
  trick_at: Raw;
  tricks_at: Raw;
  solve_cards: Raw;
  solve_lead: Raw;
  estimate_lead: Raw;
  _initialize: Raw;
}
const isExports = (v: WebAssembly.Exports): v is WebAssembly.Exports & Exports =>
  "solve_cards" in v && "memory" in v;

const none = () => 0;
const CARDS = SUITS.flatMap((suit, i) =>
  ORDER.split("").map((rank, k) => ({ card: suit + rank, at: 16 * i + k })),
);

const trumpOf = (trump: Suit | null) => (trump ? SUITS.indexOf(trump) : SUITS.length);

/** Starts the solver from tricks.wasm, compiled. */
export function startTricks(compiled: WebAssembly.Module): TrickSolver {
  const { exports } = new WebAssembly.Instance(compiled, {
    env: { emscripten_notify_memory_growth: none },
    wasi_snapshot_preview1: { fd_close: none, fd_write: none, fd_seek: none },
  });
  if (!isExports(exports)) {
    throw new Error("tricks.wasm is not the solver");
  }
  exports._initialize();
  const at = { hands: exports.hands_at(), trick: exports.trick_at(), tricks: exports.tricks_at() };
  const setHands = (hands: Record<Seat, Hand>) => {
    const to = new Uint16Array(exports.memory.buffer, at.hands, 16);
    SEATS.forEach((seat, s) => {
      SUITS.forEach((suit, u) => {
        let bits = 0;
        for (const rank of hands[seat][suit]) {
          bits |= 1 << ORDER.indexOf(rank);
        }
        to[4 * s + u] = bits;
      });
    });
  };
  return {
    cardTricks({ trump, leader, trick, hands }, near = 6) {
      setHands(hands);
      const to = new Int32Array(exports.memory.buffer, at.trick, 3);
      trick.forEach((card, i) => {
        to[i] = CARDS.find((c) => c.card === card)?.at ?? 0;
      });
      exports.solve_cards(trumpOf(trump), SEATS.indexOf(leader), trick.length, near);
      const tricks = new Int8Array(exports.memory.buffer, at.tricks, 64);
      return CARDS.flatMap((c): Array<[string, number]> =>
        tricks[c.at] < 0 ? [] : [[c.card, tricks[c.at]]],
      );
    },
    leaderTricks({ trump, leader, hands }, near = 6) {
      setHands(hands);
      return exports.solve_lead(trumpOf(trump), SEATS.indexOf(leader), near);
    },
    leaderEstimate({ trump, leader, hands }) {
      setHands(hands);
      return exports.estimate_lead(trumpOf(trump), SEATS.indexOf(leader));
    },
  };
}
