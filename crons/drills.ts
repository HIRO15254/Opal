import { defineScheduled } from "void";
import { tend } from "../src/lib/drill/store";

// Questions of every preset ready for whoever starts one, also after they were changed.
export const cron = "7,37 * * * *";

export default defineScheduled(async () => {
  await tend();
});
