import { useEffect, useState } from "react";
import type { DdsRequest, DdsResponse } from "../lib/dds.worker";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | ({ status: "ready" } & DdsResponse);

/**
 * Runs the double dummy solver in a Web Worker after hydration. The server renders "loading",
 * so server and browser HTML match.
 */
export function useDds(req: DdsRequest | null): State {
  const key = req ? JSON.stringify(req) : "";
  const [state, setState] = useState<{ key: string; value: State }>({
    key: "",
    value: { status: "loading" },
  });

  useEffect(() => {
    if (!key) {
      return;
    }
    const worker = new Worker(new URL("../lib/dds.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<DdsResponse | { ok: false; error: string }>) => {
      const d = e.data;
      setState({
        key,
        value: d.ok ? { status: "ready", ...d } : { status: "error", message: d.error },
      });
      worker.terminate();
    };
    worker.onerror = (e) => {
      setState({
        key,
        value: { status: "error", message: e.message || "ソルバーを読み込めませんでした" },
      });
      worker.terminate();
    };
    // The worker validates the JSON, so the effect depends on the key alone.
    worker.postMessage(key);
    return () => worker.terminate();
  }, [key]);

  return state.key === key ? state.value : { status: "loading" };
}
