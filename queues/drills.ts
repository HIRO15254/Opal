import { defineQueue } from "void";
import type { DrillMessage } from "../src/lib/drill/store";
import { makeAhead } from "../src/lib/drill/store";

// Questions to make ahead (src/lib/drill/store.ts). Apart from the boards, so that an import does
// not keep a drill waiting.
export const maxBatchSize = 1;
export const maxBatchTimeout = 0;
export const maxConcurrency = 5;
export const maxRetries = 2;
export const retryDelay = 30;

export default defineQueue<DrillMessage>(async (batch) => {
  for (const message of batch.messages) {
    await makeAhead(message.body);
  }
});
