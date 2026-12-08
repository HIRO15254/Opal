import type { Spec } from "@json-render/core";
import { JSONUIProvider, Renderer } from "@json-render/react";
import type { GenuiState } from "../../lib/genui/state";
import { registry } from "./registry";

/** Renders an expanded view spec over the viewer's data. Give it `key={doc.id}` to reset /ui state per view. */
export function GenuiView({ spec, state }: { spec: Spec; state: GenuiState }) {
  return (
    <JSONUIProvider registry={registry} initialState={state}>
      <Renderer spec={spec} registry={registry} />
    </JSONUIProvider>
  );
}
