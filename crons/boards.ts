import { defineScheduled } from "void";
import { enqueueLost } from "../src/lib/review/backlog";

// Boards that lack verdicts or figures and are not on their way: messages lost, and everything after
// either was changed (ENGINE, FIGURES).
export const cron = "*/15 * * * *";

export default defineScheduled(async () => {
  await enqueueLost();
});
