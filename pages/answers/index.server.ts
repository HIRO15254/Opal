import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { readLooked } from "../../src/lib/drill/looked";
import { countAnswers, listAnswers } from "../../src/lib/drill/records";
import { listDrills } from "../../src/lib/drill/store";

export type Props = InferProps<typeof loader>;

const MOST = 600;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const looked = readLooked((k) => c.req.query(k));
  const asked = Number(c.req.query("show"));
  const show = Number.isInteger(asked) && asked > 0 ? Math.min(asked, MOST) : 30;
  const [answers, counts, drills] = await Promise.all([
    // One more tells whether there are any left.
    listAnswers(user.id, looked, show + 1),
    countAnswers(user.id),
    listDrills(user.id),
  ]);
  return {
    looked,
    show,
    answers: answers.slice(0, show),
    more: answers.length > show && show < MOST,
    counts,
    drills: drills.flatMap((d) => (d.answers > 0 ? [{ id: d.id, spec: d.spec }] : [])),
  };
});

export const head = defineHead<Props>(() => ({ title: "練習の記録" }));
