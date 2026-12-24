// The double dummy solver without its JavaScript: bridge-dds decodes its WebAssembly from text and
// compiles it when it is loaded, which Cloudflare Workers do not allow, and its loader does not
// start there. So the server has the same WebAssembly as a file (dds.wasm, taken from bridge-dds;
// a test holds the two together) and calls the functions the app needs here. Pure.
import type { PlaySolver, Solver } from "./dd";

const INT = 4;
const PAGE = 65_536;
// The C structures of DDS's dll.h: where their parts start, in bytes.
const DEAL = { trump: 0, first: 4, suit: 8, rank: 20, cards: 32, size: 112 };
const TRACE = { count: 0, cards: 4, size: 112 };
const FUTURE = { nodes: 0, cards: 4, suit: 8, rank: 60, equals: 112, score: 164, size: 216 };
const SOLVED = { count: 0, tricks: 4, size: 216 };
const TABLE = { cards: 80, size: 80 };
const PAR = { count: 0, score: 4, contracts: 8, each: 10, size: 108 };
const STRAINS = 5;
const HANDS = 4;

type Raw = (...args: Array<number>) => number;
type DealPbn = Parameters<PlaySolver["SolveBoardPBN"]>[0];

// The exports of dds.wasm the solver is run by; the test starts it, so a change of theirs shows.
interface Exports {
  memory: WebAssembly.Memory;
  malloc: Raw;
  free: Raw;
  SolveBoardPBN: Raw;
  AnalysePlayPBN: Raw;
  CalcDDtablePBN: Raw;
  DealerPar: Raw;
  SetMaxThreads: Raw;
  emscripten_stack_init: Raw;
  __wasm_call_ctors: Raw;
}
const isExports = (v: WebAssembly.Exports): v is WebAssembly.Exports & Exports =>
  "SolveBoardPBN" in v && "memory" in v;

const never = (name: string) => () => {
  throw new Error(`The solver stopped at ${name}`);
};
const none = () => 0;
const check = (code: number) => {
  if (code !== 1) {
    throw new Error(`DDS error ${code}`);
  }
};

/** Starts the solver from its compiled WebAssembly. */
export function startSolver(compiled: WebAssembly.Module): Solver {
  let memory: WebAssembly.Memory | null = null;
  const view = () => {
    if (!memory) {
      throw new Error("The solver has no memory");
    }
    return new DataView(memory.buffer);
  };
  const instance = new WebAssembly.Instance(compiled, {
    env: {
      __cxa_throw: never("an exception"),
      __assert_fail: never("an assertion"),
      exit: never("exit"),
      _abort_js: never("abort"),
      emscripten_resize_heap(size: number) {
        const have = view().byteLength;
        // A fifth more than asked for, as Emscripten does, so that it is not asked at every turn.
        memory?.grow(Math.ceil((Math.max(size, have * 1.2) - have) / PAGE));
        return 1;
      },
      __syscall_openat: none,
      __syscall_fcntl64: none,
      __syscall_ioctl: none,
      _tzset_js: none,
    },
    wasi_snapshot_preview1: {
      fd_close: none,
      fd_write: none,
      fd_seek: none,
      fd_read: none,
      environ_get: none,
      environ_sizes_get(count: number, size: number) {
        view().setUint32(count, 0, true);
        view().setUint32(size, 0, true);
        return 0;
      },
    },
  });
  const { exports } = instance;
  if (!isExports(exports)) {
    throw new Error("dds.wasm is not the solver");
  }
  const { malloc, free, SolveBoardPBN: solve, AnalysePlayPBN: analyse } = exports;
  const { CalcDDtablePBN: calculate, DealerPar: par } = exports;
  memory = exports.memory;
  exports.emscripten_stack_init();
  exports.__wasm_call_ctors();
  exports.SetMaxThreads(0);

  const setInt = (at: number, v: number) => view().setInt32(at, v, true);
  const getInt = (at: number) => view().getInt32(at, true);
  const getInts = (at: number, n: number) =>
    Array.from({ length: n }, (_, i) => getInt(at + INT * i));
  const setText = (at: number, text: string) => {
    const to = view();
    for (let i = 0; i < text.length; i++) {
      to.setUint8(at + i, text.charCodeAt(i));
    }
    to.setUint8(at + text.length, 0);
  };
  /** Text that ends at its first zero, or after `most` characters. */
  const getText = (at: number, most: number) => {
    const from = view();
    let text = "";
    for (let i = 0; i < most && from.getUint8(at + i) !== 0; i++) {
      text += String.fromCharCode(from.getUint8(at + i));
    }
    return text;
  };
  const setDeal = (at: number, d: DealPbn) => {
    setInt(at + DEAL.trump, d.trump);
    setInt(at + DEAL.first, d.first);
    for (let i = 0; i < 3; i++) {
      setInt(at + DEAL.suit + INT * i, d.currentTrickSuit[i] ?? 0);
      setInt(at + DEAL.rank + INT * i, d.currentTrickRank[i] ?? 0);
    }
    setText(at + DEAL.cards, d.remainCards);
  };
  /** Room for structures of these sizes while `work` runs. */
  const within = <T>(sizes: Array<number>, work: (...at: Array<number>) => T): T => {
    const at = sizes.map((size) => malloc(size));
    try {
      return work(...at);
    } finally {
      at.forEach((p) => free(p));
    }
  };
  return {
    SolveBoardPBN: (deal, target, solutions, mode) =>
      within([DEAL.size, FUTURE.size], (at, out) => {
        setDeal(at, deal);
        check(solve(at, target, solutions, mode, out, 0));
        const cards = getInt(out + FUTURE.cards);
        return {
          nodes: getInt(out + FUTURE.nodes),
          cards,
          suit: getInts(out + FUTURE.suit, cards),
          rank: getInts(out + FUTURE.rank, cards),
          equals: getInts(out + FUTURE.equals, cards),
          score: getInts(out + FUTURE.score, cards),
        };
      }),
    AnalysePlayPBN: (deal, trace) =>
      within([DEAL.size, TRACE.size, SOLVED.size], (at, cards, out) => {
        setDeal(at, deal);
        setInt(cards + TRACE.count, trace.cards.length / 2);
        setText(cards + TRACE.cards, trace.cards);
        check(analyse(at, cards, out, 0));
        return { tricks: getInts(out + SOLVED.tricks, getInt(out + SOLVED.count)) };
      }),
    CalcDDTablePBN: (deal) =>
      within([TABLE.cards, TABLE.size], (at, out) => {
        setText(at, deal.cards);
        check(calculate(at, out));
        return {
          resTable: Array.from({ length: STRAINS }, (_, i) =>
            getInts(out + INT * HANDS * i, HANDS),
          ),
        };
      }),
    DealerPar: (table, dealer, vulnerable) =>
      within([TABLE.size, PAR.size], (at, out) => {
        table.resTable.flat().forEach((n, i) => setInt(at + INT * i, n));
        check(par(at, out, dealer, vulnerable));
        return {
          score: getInt(out + PAR.score),
          contracts: Array.from({ length: getInt(out + PAR.count) }, (_, i) =>
            getText(out + PAR.contracts + PAR.each * i, PAR.each),
          ),
        };
      }),
  };
}
