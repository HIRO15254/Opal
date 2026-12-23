// `pnpm compute`: computes the boards the server has left (src/lib/review/backlog.ts) on every core
// of this computer and sends the numbers; the server makes the verdicts from them. Needs an API
// token of an admin as OPAL_TOKEN in .compute.env (Void refuses to start beside a .env.*).
// OPAL_URL is the server, if not the live one.
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import { z } from "zod";
import type { boardToCompute } from "../src/lib/review/backlog";
import type { Solved } from "../src/lib/review/solved";
import { ENGINE, readBoard, savedNumbers, solveBoard } from "../src/lib/review/solved";
import { startSolver } from "../src/lib/review/solver";

type ToCompute = NonNullable<Awaited<ReturnType<typeof boardToCompute>>>;

const TIMES = 3;
const BUSY_MS = 2000;

const url = (process.env.OPAL_URL ?? "https://opal.hiro15254.com").replace(/\/$/, "");

const Left = z.object({ engine: z.number(), boards: z.array(z.number()) });
// The server is of the same version (main), so what is inside is as the types say.
const Board = z.custom<ToCompute>((v) => z.object({ board: z.object({}) }).safeParse(v).success);
const Taken = z.object({ ok: z.literal(true) });
/** What a worker says of a board: what went wrong, or null. */
const Wrong = z.tuple([z.string().nullable()]);

interface Numbers {
  engine: number;
  solved: Solved | null;
}

/** Asks the server; again after a while when it is out of reach or at fault. */
async function ask<T>(path: string, answer: z.ZodType<T>, body?: Numbers, time = 1): Promise<T> {
  const res = await fetch(`${url}/api/compute${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      authorization: `Bearer ${process.env.OPAL_TOKEN}`,
      "content-type": "application/json",
    },
    body: body && JSON.stringify(body),
  }).catch((error: unknown) => {
    if (time < TIMES) {
      return null;
    }
    throw error;
  });
  if (res?.ok) {
    return answer.parse(await res.json());
  }
  if (time === TIMES || (res && res.status < 500 && res.status !== 429)) {
    throw new Error(`${res?.status} ${(await res?.text())?.slice(0, 200)}`);
  }
  await wait(BUSY_MS * time);
  return ask(path, answer, body, time + 1);
}

/** A worker: computes the boards it is given the ids of; answers with what went wrong, or null. */
function work(port: NonNullable<typeof parentPort>) {
  const wasm = readFileSync(new URL("../src/lib/review/dds.wasm", import.meta.url));
  const solver = startSolver(new WebAssembly.Module(wasm));
  const compute = async (id: number) => {
    const { board, heroSeat, scoring, saved } = await ask(`/${id}`, Board);
    const read = readBoard(solver, board, heroSeat);
    if (!read) {
      throw new Error("nothing to judge");
    }
    const from = savedNumbers(saved, read.info, scoring);
    const solved = await solveBoard({ solver, info: read.info, scoring, from });
    await ask(`/${id}`, Taken, { engine: ENGINE, solved });
  };
  port.on("message", (id: number) => {
    compute(id).then(
      () => port.postMessage(null),
      (error: unknown) => port.postMessage(String(error)),
    );
  });
}

async function main() {
  if (!process.env.OPAL_TOKEN) {
    throw new Error(".compute.env に OPAL_TOKEN=opal_… を書いてください（設定画面で発行）");
  }
  const { engine, boards } = await ask("", Left);
  if (engine !== ENGINE) {
    throw new Error(
      `版が違います（サーバー ${engine}、手元 ${ENGINE}）。デプロイの完了を待つか、git pull してください`,
    );
  }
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
