// Solves deals for net.py to learn from (about three quarters of an hour on 16 cores):
//   node --import ./scripts/resolve.ts ./scripts/solver/net-deals.ts <folder>
// The deals are random and bid by the systems, for the network is to estimate the contracts auctions
// end in. Each is written as 54 bytes: the inputs of the network that are on (estimate.h; 209
// stands for no input), then the tricks the side on lead takes.
import { mkdirSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import type { Seat, Suit } from "../../src/lib/bridge";
import { SEATS, SUITS } from "../../src/lib/bridge";
import { bidOn, finished } from "../../src/lib/drill/deal";
import { empty } from "../../src/lib/review/draw";
import type { Hand } from "../../src/lib/review/info";
import { ORDER } from "../../src/lib/review/leads";
import { mulberry } from "../../src/lib/review/odds";
import { localSolver } from "../solver";

const DEALS = 1_000_000;
const PARTS = 4;
const NOTRUMP = 208;
const NOTHING = 209;
const CARDS = SUITS.flatMap((suit) => ORDER.split("").map((rank) => ({ suit, rank })));

function solve(seed: number, deals: number) {
  const solver = localSolver();
  const rand = mulberry(seed);
  const below = (n: number) => Math.floor(rand() * n);
  const out: Array<number> = [];
  for (let i = 0; i < deals; i++) {
    const owners = CARDS.map((_, c) => c % 4);
    for (let c = owners.length - 1; c > 0; c--) {
      const other = below(c + 1);
      [owners[c], owners[other]] = [owners[other], owners[c]];
    }
    const hands: Record<Seat, Hand> = { N: empty(), E: empty(), S: empty(), W: empty() };
    CARDS.forEach(({ suit, rank }, c) => {
      hands[SEATS[owners[c]]][suit] += rank;
    });
    const end = finished(bidOn([], SEATS[below(4)], hands));
    if (!end) {
      continue;
    }
    const { strain } = end.contract;
    const by = SEATS.indexOf(end.declarer);
    const longest = (seat: number) => {
      const length = (suit: Suit) =>
        hands[SEATS[seat % 4]][suit].length + hands[SEATS[(seat + 2) % 4]][suit].length;
      return SUITS.filter((suit) => suit !== strain).reduce((x, y) =>
        length(y) > length(x) ? y : x,
      );
    };
    // The contract, another of the same side and one of the other: what a call is set against.
    const contracts = [
      { trump: strain === "NT" ? null : strain, declarer: by },
      { trump: strain === "NT" || rand() < 0.5 ? longest(by) : null, declarer: by },
      { trump: longest(by + 1), declarer: by + (rand() < 0.5 ? 1 : 3) },
    ];
    for (const { trump, declarer } of contracts) {
      const leader = (declarer + 1) % 4;
      const order = trump ? [trump, ...SUITS.filter((suit) => suit !== trump)] : SUITS;
      order.forEach((suit, place) => {
        for (let after = 0; after < 4; after++) {
          for (const rank of hands[SEATS[(leader + after) % 4]][suit]) {
            out.push((place * 4 + after) * 13 + ORDER.indexOf(rank));
          }
        }
      });
      out.push(
        trump ? NOTHING : NOTRUMP,
        solver.leaderTricks({ trump, leader: SEATS[leader], hands }),
      );
    }
  }
  return Uint8Array.from(out);
}

const [, , first, second] = process.argv;
if (isMainThread) {
  if (!first) {
    throw new Error("a folder for the deals is needed");
  }
  mkdirSync(first, { recursive: true });
  const threads = availableParallelism();
  for (let i = 0; i < threads; i++) {
    const worker = new Worker(new URL(import.meta.url), {
      argv: [9_000_000 + i, Math.ceil(DEALS / threads / PARTS)],
    });
    let part = 0;
    worker.on("message", (solved: Uint8Array) => {
      writeFileSync(join(first, `${part}-${i}.bin`), solved);
      part += 1;
    });
  }
} else {
  for (let part = 0; part < PARTS; part++) {
    parentPort?.postMessage(solve(Number(first) + 1000 * part, Number(second)));
  }
}
