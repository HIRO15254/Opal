import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import type { AuthUser } from "void/auth";
import { requireAuth } from "void/auth";
import { routeUrl } from "void/routes";
import { z } from "zod";
import type { Viewer } from "../../src/lib/genui/access";
import { canEdit, canManage, canRead, VISIBILITIES } from "../../src/lib/genui/access";
import { checkStoredDoc, expandParts, partsFor } from "../../src/lib/genui/doc";
import {
  asHttp,
  chatInfo,
  generateDoc,
  loadGenuiState,
  MODEL_FIELDS,
} from "../../src/lib/genui/edit";
import { PROMPT_MAX } from "../../src/lib/genui/models";
import { canUseWeb, viewerOf } from "../../src/lib/genui/policy";
import type { Doc } from "../../src/lib/genui/store";
import {
  deleteDoc,
  findViewByTitle,
  getDoc,
  getVersion,
  loadAllParts,
  renameDoc,
  saveVersion,
  setVisibility,
} from "../../src/lib/genui/store";

export type Props = InferProps<typeof loader>;

/** The view, or 404 when it does not exist or the user may not read it. */
async function readableView(id: string | undefined, user: AuthUser): Promise<Doc> {
  const view = await getDoc("view", Number(id));
  if (!view || !canRead(view, user)) {
    throw new HTTPException(404, { message: "View not found" });
  }
  return view;
}

function allow(ok: boolean) {
  if (!ok) {
    throw new HTTPException(403, { message: "Not allowed" });
  }
}

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const viewer: Viewer = viewerOf(user);
  const view = await readableView(c.req.param("id"), user);
  const { spec, issues } = expandParts(view.spec, partsFor(view.ownerId, await loadAllParts()), {
    samples: false,
  });
  return {
    view: {
      id: view.id,
      title: view.title,
      visibility: view.visibility,
      ownerName: view.ownerName,
      mine: view.ownerId === user.id,
    },
    spec: issues.length > 0 ? null : spec,
    renderError: issues.join("\n") || null,
    state: await loadGenuiState(user.id),
    chat: canEdit(view, viewer) ? await chatInfo(user, view.id) : null,
    manage: canManage(view, viewer),
  };
});

export const head = defineHead<Props>((_c, props) => ({ title: props.view.title }));

export const actions = {
  edit: defineHandler.withValidator({
    body: z.object({ prompt: z.string().trim().min(1).max(PROMPT_MAX), ...MODEL_FIELDS }),
  })(async (c, { body }) => {
    const user = requireAuth(c);
    const view = await readableView(c.req.param("id"), user);
    allow(canEdit(view, viewerOf(user)) && (!body.web || canUseWeb(user)));
    const result = await asHttp(async () =>
      generateDoc({
        doc: { ...view, kind: "view" },
        request: body.prompt,
        model: body.model,
        effort: body.effort,
        web: body.web,
        userId: user.id,
        docId: view.id,
        all: await loadAllParts(),
      }),
    );
    await saveVersion(view.id, result.spec, {
      note: body.prompt,
      model: body.model,
      costUsd: result.costUsd,
      sources: result.sources.length > 0 ? result.sources : null,
      userId: user.id,
    });
  }),

  restore: defineHandler.withValidator({
    body: z.object({ versionId: z.number().int().positive() }),
  })(async (c, { body }) => {
    const user = requireAuth(c);
    const view = await readableView(c.req.param("id"), user);
    allow(canEdit(view, viewerOf(user)));
    const version = await getVersion(view.id, body.versionId);
    if (!version) {
      throw new HTTPException(404, { message: "Version not found" });
    }
    const issues = checkStoredDoc({ ...view, spec: version.spec }, await loadAllParts());
    if (issues.length > 0) {
      throw new HTTPException(422, { message: `元に戻せません:\n- ${issues.join("\n- ")}` });
    }
    await saveVersion(view.id, version.spec, {
      note: `${version.createdAt.slice(0, 16)} の版に戻す`,
      model: null,
      costUsd: null,
      sources: null,
      userId: user.id,
    });
  }),

  rename: defineHandler.withValidator({
    body: z.object({ title: z.string().trim().min(1).max(60) }),
  })(async (c, { body }) => {
    const user = requireAuth(c);
    const view = await readableView(c.req.param("id"), user);
    allow(canManage(view, user));
    const same = await findViewByTitle(user.id, body.title);
    if (same && same.id !== view.id) {
      throw new HTTPException(409, { message: "同じ名前のビューがあります" });
    }
    await renameDoc(view.id, body.title);
    // The sidebar lists view titles and middleware does not run after actions.
    return c.redirect(routeUrl("/views/[id]", { params: { id: String(view.id) } }));
  }),

  visibility: defineHandler.withValidator({
    body: z.object({ visibility: z.enum(VISIBILITIES) }),
  })(async (c, { body }) => {
    const user = requireAuth(c);
    const view = await readableView(c.req.param("id"), user);
    allow(canManage(view, user));
    await setVisibility(view.id, body.visibility);
    return c.redirect(routeUrl("/views/[id]", { params: { id: String(view.id) } }));
  }),

  remove: defineHandler(async (c) => {
    const user = requireAuth(c);
    const view = await readableView(c.req.param("id"), user);
    allow(canManage(view, user));
    await deleteDoc(view.id);
    return c.redirect(routeUrl("/views"));
  }),
};
