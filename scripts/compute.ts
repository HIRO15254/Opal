// `pnpm compute`: computes the boards the server has left (src/lib/review/backlog.ts) on every core
// of this computer and sends the numbers; the server makes the verdicts from them. Needs an API
// token of an admin (scripts/server.ts).
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import { z } from "zod";
import { ENGINE, readBoard, savedNumbers, solveBoard } from "../src/lib/review/solved";
import { startSolver } from "../src/lib/review/solver";
import { ask, assertSameEngine, Board, Taken } from "./server";

const Left = z.object({ engine: z.number(), boards: z.array(z.number()) });
/** What a worker says of a board: what went wrong, or null. */
const Wrong = z.tuple([z.string().nullable()]);

/** A worker: computes the boards it is given the ids of; answers with what went wrong, or null. */
function work(port: NonNullable<typeof parentPort>) {
  const wasm = readFileSync(new URL("../src/lib/review/dds.wasm", import.meta.url));
  const solver = startSolver(new WebAssembly.Module(wasm));
  const compute = async (id: number) => {
    const { board, heroSeat, scoring, saved } = await ask(`/compute/${id}`, Board);
    const read = readBoard(solver, board, heroSeat);
    if (!read) {
      throw new Error("nothing to judge");
    }
    const from = savedNumbers(saved, read.info, scoring);
    const solved = await solveBoard({ solver, info: read.info, scoring, from });
    await ask(`/compute/${id}`, Taken, { engine: ENGINE, solved });
  };
  port.on("message", (id: number) => {
    compute(id).then(
      () => port.postMessage(null),
      (error: unknown) => port.postMessage(String(error)),
    );
  });
}

async function main() {
  const { engine, boards } = await ask("/compute", Left);
  assertSameEngine(engine);
  if (boards.length === 0) {
    console.log("計算するボードはありません");
    return;
  }
  // One core is left to whoever sits here.
  const many = Math.min(boards.length, Math.max(1, availableParallelism() - 1));
  console.log(`${boards.length}ボードを${many}並列で計算します`);
  const began = Date.now();
  // Shared by the workers: each takes the next one.
  const rest = boards.values();
  let done = 0;
  let failed = 0;
  const run = async () => {
    const worker = new Worker(new URL(import.meta.url));
    for (const id of rest) {
      worker.postMessage(id);
      const [wrong] = Wrong.parse(await once(worker, "message"));
      done += 1;
      if (wrong !== null) {
        failed += 1;
        console.error(`ボード ${id}: ${wrong}`);
      }
      if (done % 10 === 0 || done === boards.length) {
        console.log(`${done}/${boards.length}（${Math.round((Date.now() - began) / 1000)}秒）`);
      }
    }
    await worker.terminate();
  };
  await Promise.all(Array.from({ length: many }, run));
  if (failed > 0) {
    throw new Error(`${failed}ボードを計算できませんでした。もう一度実行すると残りだけ計算します`);
  }
  console.log("数字を送りました。評価は数分以内にサーバーで付きます");
}

if (isMainThread) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
} else if (parentPort) {
  work(parentPort);
}
