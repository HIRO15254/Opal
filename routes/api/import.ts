import { defineHandler } from "void";
import { IMPORT_MAX_BYTES, importPbnFile, listImported } from "../../src/lib/import-api";

// GET /api/import — the tournaments the token's owner already has, so the exporter can send only
// the missing ones. 200 { tournaments: [{ family, sourceId, parentSourceId, completed }] }, 401.
//
// POST /api/import — the Funbridge History Exporter extension sends one PBN file per request.
// Authorization: Bearer <API token from Settings>; body: the PBN text.
// 200 { tournaments: [{ sourceId, name, date, result: "added" | "updated" }] }
// 400 unreadable / no tournament, 401 bad token, 413 too large, 422 unexpected content.
export const GET = defineHandler(async (c) => {
  const { status, body } = await listImported(c.req.header("authorization"));
  return c.json(body, status);
});

export const POST = defineHandler(async (c) => {
  // Refuse an oversized body from its declared length before reading it.
  if (Number(c.req.header("content-length") ?? 0) > IMPORT_MAX_BYTES) {
    return c.json({ error: "PBN file is too large" }, 413);
  }
  const { status, body } = await importPbnFile(c.req.header("authorization"), () =>
    c.req.arrayBuffer(),
  );
  return c.json(body, status);
});
