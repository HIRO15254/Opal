// The solver outside the server: for the scripts and the tests.
import { readFileSync } from "node:fs";
import { startSolver } from "../src/lib/review/solver";

const compiled = (name: string) =>
  new WebAssembly.Module(readFileSync(new URL(`../src/lib/review/${name}`, import.meta.url)));

export const localSolver = () => startSolver(compiled("dds.wasm"), compiled("tricks.wasm"));
