import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { listDrills } from "../../src/lib/drill/store";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => ({
  drills: await listDrills(requireAuth(c, { throwRedirect: "/login" }).id),
}));

export const head = defineHead<Props>(() => ({ title: "練習" }));
