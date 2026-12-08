// @vitest-environment jsdom
/// <reference lib="dom" />
import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { GenuiView } from "../src/components/genui/GenuiView";
import { SAMPLE_STATE } from "../src/lib/genui/state";

beforeAll(() => {
  // jsdom には matchMedia がないので、Mantine 用に用意する
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
  // jsdom has no ResizeObserver either; Table.ScrollContainer's ScrollArea uses it.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => cleanup());

describe("GenuiView", () => {
  it("renders catalog components over the state", () => {
    render(
      <MantineProvider>
        <GenuiView
          state={SAMPLE_STATE}
          spec={{
            root: "page",
            elements: {
              page: { type: "Stack", props: {}, children: ["title", "stat", "table"] },
              title: { type: "Title", props: { text: "月別" }, children: [] },
              stat: {
                type: "Stat",
                props: { label: "大会数", value: { $state: "/summary/tournamentCount" } },
                children: [],
              },
              table: {
                type: "Table",
                props: {
                  rows: { $state: "/monthly" },
                  columns: [
                    { key: "month", label: "月" },
                    { key: "tournaments", label: "大会数", align: "right" },
                  ],
                },
                children: [],
              },
            },
          }}
        />
      </MantineProvider>,
    );
    expect(screen.getByRole("heading", { name: "月別" })).toBeTruthy();
    expect(screen.getAllByText("大会数")).toHaveLength(2);
    expect(screen.getByText(String(SAMPLE_STATE.summary.tournamentCount))).toBeTruthy();
    expect(screen.getByText(SAMPLE_STATE.monthly[0]?.month ?? "")).toBeTruthy();
  });
});
