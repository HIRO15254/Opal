// What another computer sends (scripts/): numbers of a version, made by the same code as here.
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import type { Solved } from "./solved";
import { ENGINE } from "./solved";

// Made by the same code as the server's own, so only the outline is checked.
export const SolvedNumbers = z.custom<Solved>(
  (v) => z.object({ sims: z.array(z.unknown()), odds: z.array(z.unknown()) }).safeParse(v).success,
);

export function assertEngine(engine: number): void {
  if (engine !== ENGINE) {
    throw new HTTPException(409, { message: `The server is at version ${ENGINE}` });
  }
}
