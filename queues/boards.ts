import { defineQueue } from "void";
import type { BoardMessage } from "../src/lib/review/backlog";
import { computeBoard } from "../src/lib/review/backlog";

// The boards to compute (src/lib/review/backlog.ts), one at a time: each takes its share of CPU,
// and many at once, for a board takes half a minute and there can be hundreds. The CPU they take
// in all, which is what costs, stays the same.
export const maxBatchSize = 1;
export const maxBatchTimeout = 1;
export const maxConcurrency = 30;
export const maxRetries = 3;
export const retryDelay = 60;

export default defineQueue<BoardMessage>(async (batch) => {
  for (const message of batch.messages) {
    await computeBoard(message.body);
  }
});
