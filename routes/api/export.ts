import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import type { ExportFile } from "../../src/lib/export";
import { exportOne, exportZip } from "../../src/lib/export";
import { readExportFilter } from "../../src/lib/export-filter";

// GET /api/export — download tournaments in the PBN format /import reads (signed-in user only).
// ?id=<tournament id>: that tournament as one .pbn file.
// Otherwise a ZIP with one .pbn per tournament, narrowed by ?from=&to= (YYYY-MM-DD, inclusive)
// and the tournament list's filters (?type=&boards=&scoring=). 404 when nothing matches.
export const GET = defineHandler(async (c) => {
  const user = requireAuth(c);
  const id = c.req.query("id");
  let file: ExportFile | null;
  if (id === undefined) {
    file = await exportZip(
      user.id,
      readExportFilter((k) => c.req.query(k)),
    );
  } else {
    file = /^\d+$/.test(id) ? await exportOne(user.id, Number(id)) : null;
  }
  if (!file) {
    throw new HTTPException(404, { message: "No tournaments to export" });
  }
  return c.body(file.body, 200, {
    "Content-Type": file.type,
    "Content-Disposition": `attachment; filename="${file.name}"`,
  });
});
