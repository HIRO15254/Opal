import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { routeUrl } from "void/routes";
import { z } from "zod";
import { VISIBILITIES } from "../../src/lib/genui/access";
import { SEED_VIEW } from "../../src/lib/genui/doc";
import { asHttp, chatDefaults, generateDoc, MODEL_FIELDS } from "../../src/lib/genui/edit";
import { PROMPT_MAX } from "../../src/lib/genui/models";
import { canGenerate, canUseWeb, viewerOf } from "../../src/lib/genui/policy";
import { createDoc, findViewByTitle, listDocs, loadAllParts } from "../../src/lib/genui/store";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const viewer = viewerOf(user);
  const docs = await listDocs("view", user.id);
  return {
    mine: docs.filter((d) => d.ownerId === user.id),
    shared: docs.filter((d) => d.ownerId !== user.id),
    viewer: { generate: viewer.generate, web: viewer.web, admin: viewer.admin },
    defaults: viewer.generate ? await chatDefaults(user.id) : null,
  };
});

export const head = defineHead(() => ({ title: "Views" }));

export const actions = {
  create: defineHandler.withValidator({
    body: z.object({
      title: z.string().trim().min(1).max(60),
      prompt: z.string().trim().max(PROMPT_MAX),
      visibility: z.enum(VISIBILITIES),
      ...MODEL_FIELDS,
    }),
  })(async (c, { body }) => {
    const user = requireAuth(c);
    if (!canGenerate(user) || (body.web && !canUseWeb(user))) {
      throw new HTTPException(403, { message: "Not allowed" });
    }
    if (await findViewByTitle(user.id, body.title)) {
      throw new HTTPException(409, { message: "同じ名前のビューがあります" });
    }
    const doc = {
      kind: "view" as const,
      title: body.title,
      ownerId: user.id,
      visibility: body.visibility,
      spec: SEED_VIEW,
    };
    const generated = body.prompt
      ? await asHttp(async () =>
          generateDoc({
            doc,
            request: body.prompt,
            model: body.model,
            effort: body.effort,
            web: body.web,
            userId: user.id,
            docId: null,
            all: await loadAllParts(),
          }),
        )
      : null;
    const id = await createDoc({
      ...doc,
      description: "",
      spec: generated?.spec ?? SEED_VIEW,
      note: body.prompt || "作成",
      model: generated ? body.model : null,
      costUsd: generated?.costUsd ?? null,
      sources: generated?.sources.length ? generated.sources : null,
      userId: user.id,
    });
    return c.redirect(routeUrl("/views/[id]", { params: { id: String(id) } }));
  }),
};
