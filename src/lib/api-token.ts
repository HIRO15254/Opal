// API token format and hashing. Pure (Web Crypto only): safe for pages, routes and tests.

export const TOKEN_PREFIX = "opal_";
export const TOKEN_NAME_MAX = 60;
/** How many tokens one user may hold at once. */
export const TOKEN_LIMIT = 10;

// 32 random bytes in base64url are 43 characters.
const TOKEN_PATTERN = /^opal_[A-Za-z0-9_-]{43}$/;

export function generateToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const base64 = btoa(String.fromCharCode(...bytes));
  return TOKEN_PREFIX + base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Hex SHA-256 of the token: the only form stored in the database. */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The token from an `Authorization: Bearer opal_…` header, or null when absent or malformed. */
export function readBearer(header: string | undefined): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(header?.trim() ?? "");
  return match && TOKEN_PATTERN.test(match[1]) ? match[1] : null;
}
