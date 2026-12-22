import type { PlaySolver } from "./dd";
import compiled from "./dds.wasm";
import { startSolver } from "./solver";

let solver: PlaySolver | null = null;
/** The solver on the server, started when it is first needed. */
export const serverSolver = (): PlaySolver => (solver ??= startSolver(compiled));
