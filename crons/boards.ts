import { defineScheduled } from "void";
import { enqueueLost } from "../src/lib/review/backlog";

// Boards that have no verdicts and are not on their way: messages lost, and everything after the
// verdicts were changed (ENGINE).
export const cron = "*/15 * * * *";

export default defineScheduled(async () => {
  await enqueueLost();
});
