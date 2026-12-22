import { FetchError } from "void/client";

/** What to show for a failed request: the server's own message (routes answer errors as text). */
export function errorText(error: unknown): string {
  if (error instanceof FetchError && typeof error.data === "string" && error.data) {
    return error.data;
  }
  return error instanceof Error ? error.message : String(error);
}
