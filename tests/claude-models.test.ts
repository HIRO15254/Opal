import { describe, expect, it } from "vite-plus/test";
import { costUsd } from "../src/lib/claude-models";

describe("costUsd", () => {
  it("prices input, cache and output tokens", () => {
    const u = { input: 1000, output: 500, cacheWrite: 3000, cacheRead: 0 };
    expect(costUsd("claude-sonnet-5-5", u)).toBeCloseTo(0.0145, 10);
  });
});
