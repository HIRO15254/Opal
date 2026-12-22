import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { matchesExport, readExportFilter } from "../src/lib/export-filter";
import { filterQuery, LISTED, matchesFilter, readFilter } from "../src/lib/filters";
import { parsePbn, pbnFileName, writePbn } from "../src/lib/pbn";
import { readZip, ZipWriter } from "../src/lib/zip";

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

describe("writePbn", () => {
  it.each(["daily.pbn", "knockout.pbn"])("imports back to the same tournament (%s)", (name) => {
    const [t] = parsePbn(fixture(name));
    expect(parsePbn(writePbn(t))).toEqual([t]);
  });

  it("keeps empty values, RAW scoring and a fallback source id", () => {
    const [t] = parsePbn(fixture("knockout.pbn"));
    const plain = {
      ...t,
      sourceId: "Turbo K.O.|2025.09.12",
      scoring: "RAW" as const,
      kind: null,
      matches: [{ ...t.matches[0], opponentId: null, ourScore: null, winnerId: null }],
      boards: t.boards.map((b) => ({ ...b, contract: null, auction: null, declarer: null })),
    };
    expect(parsePbn(writePbn(plain))).toEqual([plain]);
  });

  it("names files by date and a file-safe source id", () => {
    expect(pbnFileName({ date: "2025-09-12", sourceId: "Turbo K.O.|2025.09.12" })).toBe(
      "2025-09-12_Turbo_K.O._2025.09.12.pbn",
    );
  });
});

describe("ZipWriter", () => {
  it("writes an archive readZip (the import) reads back", async () => {
    const files = [
      { name: "2025-09-04_7119.pbn", text: fixture("daily.pbn") },
      { name: "日本語.pbn", text: fixture("knockout.pbn") },
    ];
    const zip = new ZipWriter();
    for (const f of files) {
      await zip.add(f.name, new TextEncoder().encode(f.text), new Date(2025, 8, 4));
    }
    const entries = readZip(zip.finish().buffer);
    expect(entries.map((e) => e.name)).toEqual(files.map((f) => f.name));
    for (const [i, e] of entries.entries()) {
      expect(new TextDecoder().decode(await e.read())).toBe(files[i].text);
    }
  });
});

const f = (q: Record<string, string>) => readExportFilter((k) => q[k]);

describe("matchesExport", () => {
  const row = { date: "2025-09-04", family: "DAILY", kind: null, scoring: "IMP", allPlayed: true };

  it("includes both ends of the date range", () => {
    expect(matchesExport(row, f({ from: "2025-09-04", to: "2025-09-04" }))).toBe(true);
    expect(matchesExport(row, f({ from: "2025-09-05" }))).toBe(false);
    expect(matchesExport(row, f({ to: "2025-09-03" }))).toBe(false);
  });

  it("ignores malformed dates and applies the list filters", () => {
    expect(matchesExport(row, f({ from: "2025-9-5", to: "x" }))).toBe(true);
    expect(matchesExport(row, f({ type: "series" }))).toBe(false);
    expect(matchesExport(row, f({ type: "daily", scoring: "imp", boards: "played" }))).toBe(true);
  });
});

const list = (q: Record<string, string>) => readFilter((k) => q[k], LISTED);

describe("一覧の絞り込み", () => {
  it("指定がなければ全ボードを終えたものだけ、書き出しは全件から始まる", () => {
    const row = { family: "DAILY", kind: null, scoring: "MP", allPlayed: false };
    expect(matchesFilter(row, list({}))).toBe(false);
    expect(matchesFilter({ ...row, allPlayed: true }, list({}))).toBe(true);
    expect(matchesFilter(row, list({ boards: "all" }))).toBe(true);
    expect(matchesExport({ ...row, date: "2025-09-04" }, f({}))).toBe(true);
  });

  it("既定と違うものだけを URL に残し、読み戻すと同じになる", () => {
    expect(filterQuery(list({}), "type", "series")).toEqual({ type: "series" });
    const all = filterQuery(list({}), "boards", "all");
    expect(all).toEqual({ boards: "all" });
    expect(list(all).boards).toBe("all");
    expect(filterQuery(list(all), "boards", "played")).toEqual({});
  });
});
