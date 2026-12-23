// The server the scripts work for: OPAL_URL, if not the live one, with an API token of an admin as
// OPAL_TOKEN in .compute.env (Void refuses to start beside a .env.*).
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import type { boardToCompute } from "../src/lib/review/backlog";
import type { LocalReview } from "../src/lib/review/local";
import type { Solved } from "../src/lib/review/solved";
import { ENGINE } from "../src/lib/review/solved";

type ToCompute = NonNullable<Awaited<ReturnType<typeof boardToCompute>>>;
type Body = { engine: number } & ({ solved: Solved | null } | LocalReview);

const TIMES = 3;
const BUSY_MS = 2000;

const url = (process.env.OPAL_URL ?? "https://opal.hiro15254.com").replace(/\/$/, "");

// The server is of the same version (main), so what is inside is as the types say.
export const Board = z.custom<ToCompute>(
  (v) => z.object({ board: z.object({}) }).safeParse(v).success,
);
export const Taken = z.object({ ok: z.literal(true) });

/** Asks the server; again after a while when it is out of reach or at fault. */
export async function ask<T>(
  path: string,
  answer: z.ZodType<T>,
  body?: Body,
  time = 1,
): Promise<T> {
  if (!process.env.OPAL_TOKEN) {
    throw new Error(".compute.env に OPAL_TOKEN=opal_… を書いてください（設定画面で発行）");
  }
  const res = await fetch(`${url}/api${path}`, {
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
    throw new Error(`${res?.status} ${(await res?.text())?.slice(0, 500)}`);
  }
  await wait(BUSY_MS * time);
  return ask(path, answer, body, time + 1);
}

/** Stops where the numbers made here would not be the server's. */
export function assertSameEngine(engine: number): void {
  if (engine !== ENGINE) {
    throw new Error(
      `版が違います（サーバー ${engine}、手元 ${ENGINE}）。デプロイの完了を待つか、git pull してください`,
    );
  }
}
