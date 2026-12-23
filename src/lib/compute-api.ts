// Server only: who may compute and review boards for the server (routes/api/compute, reviews).
import { userTable } from "@auth-schema";
import { HTTPException } from "hono/http-exception";
import { db, eq } from "void/db";
import { isAdmin } from "./admin";
import { readBearer } from "./api-token";
import { userIdForToken } from "./api-tokens";

/** Lets only the API token of an admin pass, for the boards are everybody's; whose it is. */
export async function requireAdminToken(authorization: string | undefined): Promise<string> {
  const token = readBearer(authorization);
  const userId = token && (await userIdForToken(token));
  if (!userId) {
    throw new HTTPException(401, { message: "Missing, invalid or revoked API token" });
  }
  const [user] = await db
    .select({ email: userTable.email })
    .from(userTable)
    .where(eq(userTable.id, userId));
  if (!user || !isAdmin(user)) {
    throw new HTTPException(403, { message: "Not the token of an admin" });
  }
  return userId;
}
