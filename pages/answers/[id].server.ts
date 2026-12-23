import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { readLooked } from "../../src/lib/drill/looked";
import { readAnswer } from "../../src/lib/drill/records";
import { nameOf } from "../../src/lib/drill/spec";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const id = Number(c.req.param("id"));
  const looked = readLooked((k) => c.req.query(k));
  const answer = await readAnswer(user.id, id, looked);
  if (!answer) {
    throw new HTTPException(404, { message: "記録が見つかりません" });
  }
  return { id, looked, answer };
});

export const head = defineHead<Props>((_c, props) => ({
  title: `${nameOf(props.answer.spec)}の記録`,
}));
