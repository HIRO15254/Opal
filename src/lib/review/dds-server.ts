import type { Solver } from "./dd";
import dds from "./dds.wasm";
import { startSolver } from "./solver";
import tricks from "./tricks.wasm";

let solver: Solver | null = null;
/** The solver on the server, started when it is first needed. */
export const serverSolver = (): Solver => (solver ??= startSolver(dds, tricks));
