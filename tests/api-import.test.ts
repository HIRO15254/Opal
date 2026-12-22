import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { generateToken, hashToken, readBearer } from "../src/lib/api-token";
import type { tournamentSchema } from "../src/lib/import";
import { importPbnFile, listImported } from "../src/lib/import-api";

// importPbnFile reads D1 through these modules; tests replace them (no Worker, no D1).
const { userIdForToken, saveTournament, listSourceIds } = vi.hoisted(() => ({
  userIdForToken: vi.fn<(token: string) => Promise<string | null>>(),
  saveTournament: vi.fn(),
  listSourceIds: vi.fn(),
}));
vi.mock("../src/lib/api-tokens", () => ({ userIdForToken }));
vi.mock("void/db", () => ({}));
vi.mock("@schema", () => ({}));
// The queue and the solver need the Worker.
vi.mock("../src/lib/review/backlog", () => ({ enqueueTournament: vi.fn() }));
vi.mock("../src/lib/import", async (importOriginal) => ({
  ...(await importOriginal<{ tournamentSchema: typeof tournamentSchema }>()),
  saveTournament,
  listSourceIds,
}));

const pbn = readFileSync(new URL("./fixtures/daily.pbn", import.meta.url), "utf8");
const token = generateToken();
const bearer = `Bearer ${token}`;
const body = (text: string) => async () => new TextEncoder().encode(text).buffer;

describe("API tokens", () => {
  it("are opal_ plus 43 base64url characters and read back from a Bearer header", () => {
    expect(token).toMatch(/^opal_[A-Za-z0-9_-]{43}$/);
    expect(readBearer(bearer)).toBe(token);
    expect(readBearer(`bearer  ${token} `)).toBe(token);
  });

  it("reject other Authorization values", () => {
    expect(readBearer(undefined)).toBeNull();
    expect(readBearer(token)).toBeNull();
    expect(readBearer(`Basic ${token}`)).toBeNull();
    expect(readBearer(`Bearer ${token.slice(0, -1)}`)).toBeNull();
    expect(readBearer(`Bearer opal_${"x".repeat(42)}!`)).toBeNull();
  });

  it("hash to the SHA-256 hex digest", async () => {
    expect(await hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("importPbnFile (POST /api/import)", () => {
  beforeEach(() => {
    userIdForToken.mockReset();
    saveTournament.mockReset();
  });

  it("rejects a request without a token before reading anything", async () => {
    const readBody = vi.fn(body(pbn));
    const res = await importPbnFile(undefined, readBody);
    expect(res.status).toBe(401);
    expect(userIdForToken).not.toHaveBeenCalled();
    expect(readBody).not.toHaveBeenCalled();
  });

  it("rejects an unknown or revoked token", async () => {
    userIdForToken.mockResolvedValue(null);
    const res = await importPbnFile(bearer, body(pbn));
    expect(res.status).toBe(401);
    expect(saveTournament).not.toHaveBeenCalled();
  });

  it("saves each tournament in the PBN for the token's owner", async () => {
    userIdForToken.mockResolvedValue("user-1");
    saveTournament.mockResolvedValue("added");
    const res = await importPbnFile(bearer, body(pbn));
    expect(res).toEqual({
      status: 200,
      body: {
        tournaments: [
          { sourceId: "7119", name: expect.any(String), date: "2025-09-04", result: "added" },
        ],
      },
    });
    expect(userIdForToken).toHaveBeenCalledWith(token);
    expect(saveTournament).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({ sourceId: "7119" }),
    );
  });

  it("answers 400 for text with no tournament in it", async () => {
    userIdForToken.mockResolvedValue("user-1");
    const res = await importPbnFile(bearer, body("not a pbn"));
    expect(res.status).toBe(400);
    expect(saveTournament).not.toHaveBeenCalled();
  });

  it("answers 422 and saves nothing when a tournament does not match the schema", async () => {
    userIdForToken.mockResolvedValue("user-1");
    // Board numbers above 999 are outside Opal's schema.
    const res = await importPbnFile(bearer, body(pbn.replace('[Board "1"]', '[Board "1000"]')));
    expect(res.status).toBe(422);
    expect(saveTournament).not.toHaveBeenCalled();
  });

  it("answers 413 for a body over 2 MB", async () => {
    userIdForToken.mockResolvedValue("user-1");
    const res = await importPbnFile(bearer, body("x".repeat(2_000_001)));
    expect(res.status).toBe(413);
    expect(saveTournament).not.toHaveBeenCalled();
  });
});

describe("listImported (GET /api/import)", () => {
  beforeEach(() => {
    userIdForToken.mockReset();
    listSourceIds.mockReset();
  });

  it("lists only the token owner's tournaments, and nothing without a valid token", async () => {
    userIdForToken.mockResolvedValue(null);
    expect((await listImported(bearer)).status).toBe(401);
    expect((await listImported(undefined)).status).toBe(401);
    expect(listSourceIds).not.toHaveBeenCalled();

    const known = [{ family: "DAILY", sourceId: "7119", parentSourceId: null, completed: true }];
    userIdForToken.mockResolvedValue("user-1");
    listSourceIds.mockResolvedValue(known);
    expect(await listImported(bearer)).toEqual({ status: 200, body: { tournaments: known } });
    expect(listSourceIds).toHaveBeenCalledWith("user-1");
  });
});
