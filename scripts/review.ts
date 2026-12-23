// `pnpm review`: has Claude Code write the reviews of a month's boards on this computer, on the plan
// it is logged in to instead of the API, and sends them to the server, which checks them as it
// checks the API's. Claude is given what the app gives it (src/lib/review/write.ts) and nothing of
// Claude Code's own: no tools, no settings, no instructions. Needs what `pnpm compute` needs.
//
//   pnpm review --month 2026-12 --model opus-5-6
//   pnpm review --board 12,15 --model opus-5-6,sonnet-5-6 --compare
//
// Boards the model has written about are left alone, and so are those with questions about another
// model's review, unless with --again. --compare sends nothing: it puts what the models wrote side
// by side in .void/reviews/compare.html. The answers are kept beside it for the next run.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text as read } from "node:stream/consumers";
import { parseArgs } from "node:util";
import { z } from "zod";
import type { ModelId, TokenUsage } from "../src/lib/claude-models";
import { costUsd, MODEL_IDS, modelLabel, usdText } from "../src/lib/claude-models";
import type { BoardFacts } from "../src/lib/review/facts";
import { buildRetryPrompt } from "../src/lib/review/prompt";
import { ENGINE, readBoard, savedNumbers, solveBoard } from "../src/lib/review/solved";
import { startSolver } from "../src/lib/review/solver";
import { factsOf, readReview, REVIEW_EFFORT, REVIEW_SYSTEM } from "../src/lib/review/write";
import type { Written } from "./compare";
import { comparison } from "./compare";
import { ask, assertSameEngine, Board, Taken } from "./server";

const ATTEMPTS = 3;
const KEPT = join(".void", "reviews");

const Listed = z.object({
  engine: z.number(),
  boards: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      written: z.string().nullable(),
      asked: z.boolean(),
    }),
  ),
});
/** What `claude -p --output-format json` says at the end. */
const Said = z.object({
  is_error: z.boolean(),
  result: z.string(),
  usage: z.object({
    input_tokens: z.number(),
    output_tokens: z.number(),
    cache_creation_input_tokens: z.number(),
    cache_read_input_tokens: z.number(),
  }),
});
const Login = z.object({ loggedIn: z.boolean(), authMethod: z.string() });
const Answer = z.object({
  text: z.string(),
  usage: z.object({
    input: z.number(),
    output: z.number(),
    cacheWrite: z.number(),
    cacheRead: z.number(),
  }),
});
type Answer = z.infer<typeof Answer>;

// With a key in its environment Claude Code would be billed by the token.
const { ANTHROPIC_API_KEY: _key, ANTHROPIC_AUTH_TOKEN: _token, ...env } = process.env;

async function claude(args: Array<string>, input = ""): Promise<string> {
  // Away from the repository, whose instructions are not for this.
  const run = spawn("claude", args, { cwd: tmpdir(), env, windowsHide: true });
  const closed = once(run, "close");
  run.stdin.end(input);
  const [out, wrong] = await Promise.all([read(run.stdout), read(run.stderr)]);
  await closed;
  if (!out) {
    throw new Error(`claude: ${wrong.slice(0, 500)}`);
  }
  return out;
}

const sum = (a: TokenUsage, b: TokenUsage): TokenUsage => ({
  input: a.input + b.input,
  output: a.output + b.output,
  cacheWrite: a.cacheWrite + b.cacheWrite,
  cacheRead: a.cacheRead + b.cacheRead,
});

/** Has a model write about the board until it holds up. */
async function write(model: ModelId, facts: BoardFacts, system: string): Promise<Answer> {
  let usage: TokenUsage = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
  let message = facts.sheet;
  for (let attempt = 1; ; attempt++) {
    const said = Said.parse(
      JSON.parse(
        await claude(
          [
            "-p",
            "--model",
            model,
            "--effort",
            REVIEW_EFFORT,
            "--system-prompt-file",
            system,
            "--tools",
            "",
            "--safe-mode",
            "--strict-mcp-config",
            "--no-session-persistence",
            "--output-format",
            "json",
          ],
          message,
        ),
      ),
    );
    if (said.is_error) {
      throw new Error(said.result);
    }
    usage = sum(usage, {
      input: said.usage.input_tokens,
      output: said.usage.output_tokens,
      cacheWrite: said.usage.cache_creation_input_tokens,
      cacheRead: said.usage.cache_read_input_tokens,
    });
    const checked = readReview(said.result, facts);
    if (checked.ok) {
      return { text: said.result, usage };
    }
    if (attempt === ATTEMPTS) {
      throw new Error(checked.issues.join(" / "));
    }
    message = `${facts.sheet}\n\n---\n\nYour answer was:\n\n${said.result}\n\n---\n\n${buildRetryPrompt(checked.issues)}`;
  }
}

function readKept(file: string): Answer | null {
  try {
    return Answer.parse(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return null; // not written yet
  }
}

const list = (v: string) => v.split(",").map((x) => x.trim());

async function main() {
  const { values: o } = parseArgs({
    // pnpm hands over the "--" before the options.
    args: process.argv.slice(2).filter((a) => a !== "--"),
    options: {
      month: { type: "string", default: new Date().toISOString().slice(0, 7) },
      board: { type: "string" },
      model: { type: "string", default: "opus-5-6" },
      compare: { type: "boolean", default: false },
      again: { type: "boolean", default: false },
      jobs: { type: "string", default: "4" },
    },
  });
  const models = list(o.model).map((name) => {
    const id = MODEL_IDS.find((m) => m === name || m === `claude-${name}`);
    if (!id) {
      throw new Error(`${name} というモデルはありません（${MODEL_IDS.join(", ")}）`);
    }
    return id;
  });
  if (models.length > 1 && !o.compare) {
    throw new Error("複数のモデルに書かせるときは --compare を付けてください");
  }
  const { engine, boards } = await ask(`/reviews?month=${o.month}`, Listed);
  assertSameEngine(engine);
  const only = o.board === undefined ? null : new Set(list(o.board).map(Number));
  const picked = boards.filter((b) => !only || only.has(b.id));
  const jobs = models.flatMap((model) =>
    picked.flatMap((b) => {
      if (!o.compare && !o.again) {
        if (b.written === model) {
          return [];
        }
        if (b.asked) {
          console.log(`${b.name}（${b.id}）は質問があるので残します（--again で書き直し）`);
          return [];
        }
      }
      return [{ ...b, model }];
    }),
  );
  if (jobs.length === 0) {
    console.log("書くレビューはありません");
    return;
  }
  const login = Login.parse(JSON.parse(await claude(["auth", "status"])));
  if (!login.loggedIn || login.authMethod !== "claude.ai") {
    throw new Error("claude に契約プランのアカウントでログインしてください（claude auth login）");
  }

  mkdirSync(KEPT, { recursive: true });
  const system = join(process.cwd(), KEPT, "system.txt");
  const instructions = REVIEW_SYSTEM.map((s) => s.text).join("\n\n");
  writeFileSync(system, instructions);
  const wasm = readFileSync(new URL("../src/lib/review/dds.wasm", import.meta.url));
  const solver = startSolver(new WebAssembly.Module(wasm));

  const written: Array<Written> = [];
  const review = async ({ id, name, model }: (typeof jobs)[number]): Promise<string> => {
    const { board, heroSeat, scoring, saved } = await ask(`/compute/${id}`, Board);
    const found = readBoard(solver, board, heroSeat);
    if (!found) {
      throw new Error("評価できる記録がありません");
    }
    const { info } = found;
    const from = savedNumbers(saved, info, scoring);
    const solved = await solveBoard({ solver, info, scoring, from });
    if (!solved) {
      throw new Error("計算が終わりませんでした");
    }
    const facts = factsOf(info, scoring, solved);
    const asked = createHash("sha256").update(instructions).update(facts.sheet).digest("hex");
    const file = join(KEPT, `${asked.slice(0, 16)}-${model}.json`);
    const kept = o.again ? null : readKept(file);
    const answer = kept ?? (await write(model, facts, system));
    writeFileSync(file, JSON.stringify(answer));
    const usd = costUsd(model, answer.usage);
    if (o.compare) {
      const checked = readReview(answer.text, facts);
      if (checked.ok) {
        written.push({ board: id, name, model, usd, review: checked.review });
      }
    } else {
      await ask(`/reviews/${id}`, Taken, { engine: ENGINE, model, text: answer.text, solved });
    }
    return kept ? "書いてあったもの" : `APIなら ${usdText(usd)}`;
  };

  console.log(`${jobs.length}件のレビューを書きます`);
  const rest = jobs.values();
  let done = 0;
  let failed = 0;
  const run = async () => {
    for (const job of rest) {
      const began = Date.now();
      const said = await review(job).catch((error: unknown) => {
        failed += 1;
        return `失敗: ${error instanceof Error ? error.message : String(error)}`;
      });
      done += 1;
      const seconds = Math.round((Date.now() - began) / 1000);
      console.log(
        `${done}/${jobs.length} ${job.name}（${job.id}）${modelLabel(job.model)} ${seconds}秒 ${said}`,
      );
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Number(o.jobs) || 1) }, run));
  if (o.compare) {
    const file = join(KEPT, "compare.html");
    writeFileSync(file, comparison(written, models));
    console.log(`比較: ${file}`);
  }
  if (failed > 0) {
    throw new Error(`${failed}件を書けませんでした。もう一度実行すると残りだけ書きます`);
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
