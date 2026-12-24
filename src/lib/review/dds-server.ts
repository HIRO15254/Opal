import type { Solver } from "./dd";
import compiled from "./dds.wasm";
import { startSolver } from "./solver";

let solver: Solver | null = null;
/** The solver on the server, started when it is first needed. */
export const serverSolver = (): Solver => (solver ??= startSolver(compiled));
