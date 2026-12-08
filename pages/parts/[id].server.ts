import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import type { AuthUser } from "void/auth";
import { requireAuth } from "void/auth";
import { routeUrl } from "void/routes";
import { z } from "zod";
import { canEdit, canManage, canRead, VISIBILITIES } from "../../src/lib/genui/access";
import type { PartDef } from "../../src/lib/genui/doc";
import { checkStoredDoc, expandParts, partsFor, previewSpec } from "../../src/lib/genui/doc";
import {
  asHttp,
  chatInfo,
  dependentIssues,
  findDependents,
  generateDoc,
  loadGenuiState,
  MODEL_FIELDS,
} from "../../src/lib/genui/edit";
import { PROMPT_MAX } from "../../src/lib/genui/models";
import { canUseWeb, viewerOf } from "../../src/lib/genui/policy";
import type { Doc } from "../../src/lib/genui/store";
import {
  deleteDoc,
  describeDoc,
  getDoc,
  getVersion,
  loadAllParts,
  saveVersion,
  setVisibility,
} from "../../src/lib/genui/store";

export type Props = InferProps<typeof loader>;

async function readablePart(id: string | undefined, user: AuthUser): Promise<Doc> {
  const part = await getDoc("part", Number(id));
  if (!part || !canRead(part, user)) {
    throw new HTTPException(404, { message: "Part not found" });
  }
  return part;
}

function allow(ok: boolean) {
  if (!ok) {
    throw new HTTPException(403, { message: "Not allowed" });
  }
}

const asPartDef = (d: Doc): PartDef => ({
  id: d.id,
  name: d.title,
  description: d.description,
  ownerId: d.ownerId,
  visibility: d.visibility,
  spec: d.spec,
});

/** Names of the user's docs that use the part, and how many other users' docs do. */
async function usedBy(name: string, userId: string) {
  const deps = await findDependents(name);
  return {
    mine: deps
      .filter((d) => d.ownerId === userId)
      .map((d) => ({ kind: d.kind, id: d.id, title: d.title })),
    others: deps.filter((d) => d.ownerId !== userId).length,
  };
}

export const loader = defineHandler(async (c) => {
  const user = requireAuth(c, { throwRedirect: "/login" });
  const viewer = viewerOf(user);
  const part = await readablePart(c.req.param("id"), user);
  const all = await loadAllParts();
  const { spec, issues } = expandParts(previewSpec(part.title), partsFor(part.ownerId, all), {
    samples: true,
  });
  const manage = canManage(part, viewer);
  return {
    part: {
      id: part.id,
      name: part.title,
      description: part.description,
      visibility: part.visibility,
      ownerName: part.ownerName,
      mine: part.ownerId === user.id,
    },
    params: Object.entries(part.spec.params ?? {}).map(([name, p]) => ({ name, ...p })),
    spec: issues.length > 0 ? null : spec,
    renderError: issues.join("\n") || null,
    state: await loadGenuiState(user.id),
    chat: canEdit(part, viewer) ? await chatInfo(user, part.id) : null,
    manage,
    usedBy: manage ? await usedBy(part.title, user.id) : null,
  };
});

export const head = defineHead<Props>((_c, props) => ({ title: props.part.name }));

export const actions = {
  edit: defineHandler.withValidator({
    body: z.object({ prompt: z.string().trim().min(1).max(PROMPT_MAX), ...MODEL_FIELDS }),
  })(async (c, { body }) => {
    const user = requireAuth(c);
    const part = await readablePart(c.req.param("id"), user);
    allow(canEdit(part, viewerOf(user)) && (!body.web || canUseWeb(user)));
    const result = await asHttp(async () =>
      generateDoc({
        doc: { ...part, kind: "part" },
        request: body.prompt,
        model: body.model,
        effort: body.effort,
        web: body.web,
        userId: user.id,
        docId: part.id,
        all: await loadAllParts(),
        extraCheck: (next) =>
          dependentIssues({
            name: part.title,
            next: { ...asPartDef(part), spec: next },
            actorId: user.id,
          }),
      }),
    );
    await saveVersion(part.id, result.spec, {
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
    const part = await readablePart(c.req.param("id"), user);
    allow(canEdit(part, viewerOf(user)));
    const version = await getVersion(part.id, body.versionId);
    if (!version) {
      throw new HTTPException(404, { message: "Version not found" });
    }
    const issues = [
      ...checkStoredDoc({ ...part, spec: version.spec }, await loadAllParts()),
      ...(await dependentIssues({
        name: part.title,
        next: { ...asPartDef(part), spec: version.spec },
        actorId: user.id,
      })),
    ];
    if (issues.length > 0) {
      throw new HTTPException(422, { message: `元に戻せません:\n- ${issues.join("\n- ")}` });
    }
    await saveVersion(part.id, version.spec, {
      note: `${version.createdAt.slice(0, 16)} の版に戻す`,
      model: null,
      costUsd: null,
      sources: null,
      userId: user.id,
    });
  }),

  describe: defineHandler.withValidator({
    body: z.object({ description: z.string().trim().min(1).max(200) }),
  })(async (c, { body }) => {
    const user = requireAuth(c);
    const part = await readablePart(c.req.param("id"), user);
    allow(canManage(part, user));
    await describeDoc(part.id, body.description);
  }),

  visibility: defineHandler.withValidator({
    body: z.object({ visibility: z.enum(VISIBILITIES) }),
  })(async (c, { body }) => {
    const user = requireAuth(c);
    const part = await readablePart(c.req.param("id"), user);
    allow(canManage(part, user));
    if (body.visibility === "public") {
      const issues = checkStoredDoc({ ...part, visibility: "public" }, await loadAllParts());
      if (issues.length > 0) {
        throw new HTTPException(422, { message: `公開できません:\n- ${issues.join("\n- ")}` });
      }
    } else {
      const issues = await dependentIssues({
        name: part.title,
        next: { ...asPartDef(part), visibility: "private" },
        actorId: user.id,
      });
      if (issues.length > 0) {
        throw new HTTPException(409, {
          message: `他のビューやパーツが使っているので非公開にできません:\n- ${issues.slice(0, 5).join("\n- ")}`,
        });
      }
    }
    await setVisibility(part.id, body.visibility);
  }),

  remove: defineHandler(async (c) => {
    const user = requireAuth(c);
    const part = await readablePart(c.req.param("id"), user);
    allow(canManage(part, user));
    const deps = await findDependents(part.title);
    if (deps.length > 0) {
      const names = deps.map((d) =>
        d.ownerId === user.id
          ? `${d.kind === "view" ? "ビュー" : "パーツ"}「${d.title}」`
          : "他のユーザーのもの",
      );
      throw new HTTPException(409, {
        message: `使われているので削除できません: ${[...new Set(names)].join("、")}`,
      });
    }
    await deleteDoc(part.id);
    return c.redirect(routeUrl("/parts"));
  }),
};
