import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { nameOf } from "../../src/lib/drill/spec";
import { findDrill, questionsReady } from "../../src/lib/drill/store";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const drill = await findDrill(user.id, Number(c.req.param("id")));
  if (!drill) {
    throw new HTTPException(404, { message: "練習が見つかりません" });
  }
  return { id: drill.id, spec: drill.spec, ready: await questionsReady(user.id, drill.key) };
});

export const head = defineHead<Props>((_c, props) => ({ title: nameOf(props.spec) }));
