// What a drill sent to the API has to look like.
import { z } from "zod";
import { SEATS } from "../bridge";
import type { Spec } from "./spec";
import { CONTRACTS, isWhole, PARTNER, VULNERABLE } from "./spec";

const range = (max: number) =>
  z
    .tuple([z.number().int().min(0).max(max), z.number().int().min(0).max(max)])
    .refine(([lo, hi]) => lo <= hi);
const suit = range(13).optional();
const common = {
  hand: z.object({
    hcp: range(37).optional(),
    length: z.object({ S: suit, H: suit, D: suit, C: suit }).optional(),
    balanced: z.literal(true).optional(),
  }),
  unit: z.enum(["imp", "mp"]),
  vulnerable: z.enum(VULNERABLE),
};
const call = z.string().regex(/^([1-7](NT|[SHDC])|Pass|X|XX)$/);

export const SPEC: z.ZodType<Spec> = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("bid"),
      opener: z.enum(SEATS).nullable(),
      calls: z.array(z.array(call).min(1).max(38)).max(20),
      ...common,
    }),
    z.object({
      kind: z.literal("lead"),
      contracts: z.array(z.enum(CONTRACTS)).min(1),
      partner: z.enum(PARTNER),
      ...common,
    }),
  ])
  .refine(isWhole);
