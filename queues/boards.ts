import { defineQueue } from "void";
import type { BoardMessage } from "../src/lib/review/backlog";
import { computeBoard } from "../src/lib/review/backlog";

// The boards to compute (src/lib/review/backlog.ts), one at a time: each takes its share of CPU.
export const maxBatchSize = 1;
export const maxBatchTimeout = 1;
export const maxConcurrency = 5;
export const maxRetries = 3;
export const retryDelay = 60;

export default defineQueue<BoardMessage>(async (batch) => {
  for (const message of batch.messages) {
    await computeBoard(message.body);
  }
});
