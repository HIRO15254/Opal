// Views and parts as json-render specs: patching, part expansion and validation. Pure functions.
import type { Spec, SpecStreamLine, UIElement, VisibilityCondition } from "@json-render/core";
import {
  applySpecStreamPatch,
  parseSpecStreamLine,
  validateSpec,
  VisibilityConditionSchema,
} from "@json-render/core";
import { z } from "zod";
import type { Visibility } from "./access";
import { catalog, propsShape } from "./catalog";
import { SAMPLE_STATE, STATE_ROOTS } from "./state";

export type DocKind = "view" | "part";
export type ParamType = "string" | "number" | "boolean";
export type JsonValue = z.core.util.JSONType;
export type JsonObject = { [key: string]: JsonValue };

const PARAM = z
  .object({
    type: z.enum(["string", "number", "boolean"]),
    description: z.string().max(200),
    sample: z.union([z.string(), z.number(), z.boolean()]),
  })
  .strict();

export type PartParam = z.infer<typeof PARAM>;

const DOC_ELEMENT = z.looseObject({
  type: z.string(),
  props: z.record(z.string(), z.json()),
  children: z.array(z.string()).optional(),
  slots: z.record(z.string(), z.array(z.string())).optional(),
  visible: z.json().optional(),
  repeat: z.json().optional(),
});

/** The stored shape. Parsed after every patch, so its values are plain JSON. */
const DOC_SPEC = z.object({
  root: z.string(),
  elements: z.record(z.string(), DOC_ELEMENT),
  /** Parts only: the inputs a part accepts. */
  params: z.record(z.string(), PARAM).optional(),
});

export type DocElement = z.infer<typeof DOC_ELEMENT>;
export type DocSpec = z.infer<typeof DOC_SPEC>;

export interface PartDef {
  id: number;
  name: string;
  description: string;
  ownerId: string;
  visibility: Visibility;
  spec: DocSpec;
}

/** A view or part as stored (title is the part name for parts). */
export interface StoredDoc {
  kind: DocKind;
  title: string;
  ownerId: string;
  visibility: Visibility;
  spec: DocSpec;
}

export interface PatchResult {
  doc: DocSpec;
  issues: Array<string>;
  /** Patch lines applied. */
  count: number;
}

export interface ExpandResult {
  spec: Spec;
  issues: Array<string>;
}

export const SLOT = "Slot";
export const PART_NAME = /^[A-Z][A-Za-z0-9]{1,39}$/;
export const PARAM_NAME = /^[a-z][A-Za-z0-9]{0,39}$/;
export const MAX_ELEMENTS = 200;
export const MAX_PART_DEPTH = 5;

export const SEED_VIEW: DocSpec = {
  root: "page",
  elements: { page: { type: "Stack", props: { gap: "lg" }, children: [] } },
};

export const SEED_PART: DocSpec = {
  root: "root",
  elements: {
    root: { type: "Card", props: { title: { $prop: "title" } }, children: ["slot"] },
    slot: { type: SLOT, props: {}, children: [] },
  },
  params: { title: { type: "string", description: "カードの見出し", sample: "見出し" } },
};

const EXPRESSION_KEYS = [
  "$state",
  "$bindState",
  "$item",
  "$bindItem",
  "$index",
  "$template",
  "$cond",
  "$prop",
];

// Specs only ever hold parsed JSON, so a plain object here is a JSON object.
const isPlainObject = (v: unknown): v is JsonObject =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isJsonObject = (v: JsonValue | undefined): v is JsonObject =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function isExpression(v: unknown): v is JsonObject {
  return isPlainObject(v) && EXPRESSION_KEYS.some((k) => k in v);
}

const childKeys = (el: DocElement) => [
  ...(el.children ?? []),
  ...Object.values(el.slots ?? {}).flat(),
];

/** Applies JSONL patch lines from the model. Prose, code fences and broken lines are ignored. */
export function applyPatches(doc: DocSpec, text: string, kind: DocKind): PatchResult {
  const next = structuredClone(doc);
  const issues: Array<string> = [];
  let count = 0;
  const allowed = kind === "part" ? /^\/(root$|elements\/|params\/)/ : /^\/(root$|elements\/)/;
  const allowedText = kind === "part" ? "/root, /elements/…, /params/…" : "/root, /elements/…";
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("```")) {
      continue;
    }
    const patch: SpecStreamLine | null = parseSpecStreamLine(line);
    if (!patch) {
      continue;
    }
    const bad = [patch.path, patch.from].find((p) => p !== undefined && !allowed.test(p));
    if (bad !== undefined) {
      issues.push(`Patch path "${bad}" is not allowed (only ${allowedText}).`);
      continue;
    }
    try {
      applySpecStreamPatch(next, patch);
      count++;
    } catch (error) {
      issues.push(
        `Patch ${JSON.stringify(patch)} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  const parsed = DOC_SPEC.safeParse(next);
  if (!parsed.success) {
    for (const i of parsed.error.issues.slice(0, 10)) {
      issues.push(`/${i.path.join("/")}: ${i.message}`);
    }
    return { doc, issues, count };
  }
  return { doc: pruneOrphans(parsed.data), issues, count };
}

/** Drops elements not reachable from root through children or slots. */
export function pruneOrphans(doc: DocSpec): DocSpec {
  const keep = new Set<string>();
  const stack = [doc.root];
  for (let key = stack.pop(); key !== undefined; key = stack.pop()) {
    const el = doc.elements[key];
    if (!keep.has(key) && el) {
      keep.add(key);
      stack.push(...childKeys(el));
    }
  }
  return {
    ...doc,
    elements: Object.fromEntries(Object.entries(doc.elements).filter(([k]) => keep.has(k))),
  };
}

export function collectTypes(doc: DocSpec): Set<string> {
  return new Set(Object.values(doc.elements).map((el) => el.type));
}

/** Parts the doc uses, directly or through other parts. */
export function usedPartNames(doc: DocSpec, parts: ReadonlyMap<string, PartDef>): Set<string> {
  const seen = new Set<string>();
  const stack = [doc];
  for (let d = stack.pop(); d !== undefined; d = stack.pop()) {
    for (const t of collectTypes(d)) {
      const part = parts.get(t);
      if (part && !seen.has(t)) {
        seen.add(t);
        stack.push(part.spec);
      }
    }
  }
  return seen;
}

export function usesPart(doc: DocSpec, name: string, parts: ReadonlyMap<string, PartDef>): boolean {
  return usedPartNames(doc, parts).has(name);
}

/** Parts a doc owned by `ownerId` may use: the owner's own and public ones. */
export function partsFor(ownerId: string, all: ReadonlyMap<string, PartDef>): Map<string, PartDef> {
  return new Map([...all].filter(([, p]) => p.ownerId === ownerId || p.visibility === "public"));
}

/** A spec that shows one part instance with no inputs (samples fill them). */
export function previewSpec(name: string): DocSpec {
  return { root: "preview", elements: { preview: { type: name, props: {}, children: [] } } };
}

const REMOVE = Symbol("remove");
type Substituted = JsonValue | typeof REMOVE;
type Resolve = (name: string) => Substituted;

const isPropRef = (v: JsonValue): v is { $prop: string } =>
  isJsonObject(v) && Object.keys(v).length === 1 && typeof v.$prop === "string";

/** Replaces every {"$prop": name} deep inside `v`. REMOVE drops the key or array item. */
function substitute(v: JsonValue, resolve: Resolve): Substituted {
  if (isPropRef(v)) {
    return resolve(v.$prop);
  }
  if (Array.isArray(v)) {
    return v.map((x) => substitute(x, resolve)).filter((x) => x !== REMOVE);
  }
  if (isJsonObject(v)) {
    const out: JsonObject = {};
    for (const [k, x] of Object.entries(v)) {
      const r = substitute(x, resolve);
      if (r !== REMOVE) {
        out[k] = r;
      }
    }
    return out;
  }
  return v;
}

const REPEAT = z.object({
  statePath: z.union([z.string(), z.object({ $item: z.string() })]),
  key: z.string().optional(),
});

class ExpandError extends Error {}

interface Scope {
  elements: Record<string, DocElement>;
  keyOf: (key: string) => string;
  resolve: Resolve | null;
  /** Output keys of the instance's children, put where the part has its Slot. */
  slotKeys: Array<string>;
  /** Part names entered so far, outermost first. */
  chain: Array<string>;
}

const andVisible = (
  a: VisibilityCondition | undefined,
  b: VisibilityCondition | undefined,
): VisibilityCondition | undefined =>
  a === undefined ? b : b === undefined ? a : { $and: [a, b] };

/**
 * Replaces part instances with the part's elements so the result only has base components.
 * The part root keeps the instance key; other part elements become `${instanceKey}__${innerKey}`.
 */
export function expandParts(
  doc: DocSpec,
  parts: ReadonlyMap<string, PartDef>,
  opts: { samples: boolean },
): ExpandResult {
  const out: Record<string, UIElement> = {};

  const sub = (scope: Scope, v: JsonValue | undefined): JsonValue | undefined => {
    if (!scope.resolve || v === undefined) {
      return v;
    }
    const r = substitute(v, scope.resolve);
    return r === REMOVE ? undefined : r;
  };

  const subObject = (scope: Scope, v: JsonObject): JsonObject => {
    const r = sub(scope, v);
    return isJsonObject(r) ? r : {};
  };

  const subVisible = (scope: Scope, key: string, el: DocElement) => {
    const v = sub(scope, el.visible);
    if (v === undefined) {
      return undefined;
    }
    const parsed = VisibilityConditionSchema.safeParse(v);
    if (!parsed.success) {
      throw new ExpandError(`Element "${key}": "visible" is not a valid condition.`);
    }
    return parsed.data;
  };

  const mapKeys = (scope: Scope, keys: Array<string> | undefined) =>
    (keys ?? []).flatMap((c) =>
      scope.elements[c]?.type === SLOT ? scope.slotKeys : [scope.keyOf(c)],
    );

  const visitChildren = (scope: Scope, el: DocElement) => {
    for (const c of childKeys(el)) {
      if (scope.elements[c]?.type !== SLOT) {
        visit(scope, c, undefined);
      }
    }
  };

  function visit(scope: Scope, key: string, outerVisible: VisibilityCondition | undefined): void {
    const el = scope.elements[key];
    const outKey = scope.keyOf(key);
    if (!el || out[outKey]) {
      return;
    }
    const part = parts.get(el.type);
    if (!part) {
      const next: UIElement = {
        type: el.type,
        props: subObject(scope, el.props),
        children: mapKeys(scope, el.children),
      };
      if (el.slots) {
        next.slots = Object.fromEntries(
          Object.entries(el.slots).map(([name, keys]) => [name, mapKeys(scope, keys)]),
        );
      }
      const visible = andVisible(outerVisible, subVisible(scope, key, el));
      if (visible !== undefined) {
        next.visible = visible;
      }
      const repeat = sub(scope, el.repeat);
      if (repeat !== undefined) {
        const parsed = REPEAT.safeParse(repeat);
        if (!parsed.success) {
          throw new ExpandError(`Element "${key}": "repeat" needs a statePath.`);
        }
        next.repeat = parsed.data;
      }
      out[outKey] = next;
      visitChildren(scope, el);
      return;
    }

    const name = part.name;
    const chain = [...scope.chain, name];
    if (scope.chain.includes(name)) {
      throw new ExpandError(`Part cycle: ${chain.join(" → ")}`);
    }
    if (chain.length > MAX_PART_DEPTH) {
      throw new ExpandError(`Parts are nested deeper than ${MAX_PART_DEPTH}: ${chain.join(" → ")}`);
    }
    if (el.repeat !== undefined) {
      throw new ExpandError(
        `Element "${key}": Part instances cannot use "repeat"; put repeat on a parent container.`,
      );
    }
    const params = part.spec.params ?? {};
    const inputs = subObject(scope, el.props);
    for (const [k, v] of Object.entries(inputs)) {
      const param = params[k];
      if (!param) {
        throw new ExpandError(`Element "${key}": part ${name} has no input "${k}".`);
      }
      if (!isExpression(v) && typeof v !== param.type) {
        throw new ExpandError(`Element "${key}": input "${k}" of ${name} must be a ${param.type}.`);
      }
    }
    const inner = part.spec.elements;
    if (inner[part.spec.root]?.type === SLOT) {
      throw new ExpandError(`Part ${name}: the root cannot be a Slot.`);
    }
    const hasSlot = Object.values(inner).some((e) => e.type === SLOT);
    if (childKeys(el).length > 0 && !hasSlot) {
      throw new ExpandError(
        `Element "${key}": part ${name} has no Slot, so it cannot take children.`,
      );
    }
    const innerScope: Scope = {
      elements: inner,
      keyOf: (k) => (k === part.spec.root ? outKey : `${outKey}__${k}`),
      resolve: (p) => {
        const given = inputs[p];
        if (given !== undefined) {
          return given;
        }
        const sample = params[p]?.sample;
        return opts.samples && sample !== undefined ? sample : REMOVE;
      },
      slotKeys: mapKeys(scope, el.children),
      chain,
    };
    visit(innerScope, part.spec.root, andVisible(outerVisible, subVisible(scope, key, el)));
    visitChildren(scope, el);
  }

  const top: Scope = {
    elements: doc.elements,
    keyOf: (k) => k,
    resolve: null,
    slotKeys: [],
    chain: [],
  };
  try {
    visit(top, doc.root, undefined);
  } catch (error) {
    if (error instanceof ExpandError) {
      return { spec: { root: doc.root, elements: out }, issues: [error.message] };
    }
    throw error;
  }
  return { spec: { root: doc.root, elements: out }, issues: [] };
}

const PARAMS = z.record(
  z.string().regex(PARAM_NAME, "input names are camelCase (e.g. title, maxRows)"),
  PARAM.refine((p) => typeof p.sample === p.type, "sample must match type"),
);

const ELEMENT_FIELDS = new Set(["type", "props", "children", "slots", "visible", "repeat"]);

/** Calls `fn` for every plain object deep inside `v`. */
function walkObjects(v: unknown, fn: (o: JsonObject) => void): void {
  if (Array.isArray(v)) {
    for (const x of v) {
      walkObjects(x, fn);
    }
  } else if (isPlainObject(v)) {
    fn(v);
    for (const x of Object.values(v)) {
      walkObjects(x, fn);
    }
  }
}

const inState = (path: string) => STATE_ROOTS.some((r) => path === r || path.startsWith(`${r}/`));

/** Problems in a view or part, in English for the model. [] when it can be saved. */
export function checkDoc(
  doc: DocSpec,
  kind: DocKind,
  parts: ReadonlyMap<string, PartDef>,
  self?: string,
): Array<string> {
  const issues: Array<string> = [];
  const done = () => [...new Set(issues)].slice(0, 20);

  // Parts are checked when they are saved, so only this doc's own elements are looked at here.
  for (const [k, el] of Object.entries(doc.elements)) {
    for (const field of Object.keys(el)) {
      if (!ELEMENT_FIELDS.has(field)) {
        issues.push(`Element "${k}": "${field}" is not supported.`);
      }
    }
  }

  let expanded: ExpandResult;
  if (kind === "part") {
    const name = self ?? "Self";
    const parsed = PARAMS.safeParse(doc.params ?? {});
    if (!parsed.success) {
      for (const i of parsed.error.issues) {
        issues.push(`/params/${i.path.join("/")}: ${i.message}`);
      }
    }
    const declared = new Set(Object.keys(doc.params ?? {}));
    walkObjects(doc.elements, (o) => {
      if (isPropRef(o) && !declared.has(o.$prop)) {
        issues.push(`Input "${o.$prop}" is used but not declared in /params.`);
      }
    });
    const slots = Object.entries(doc.elements).filter(([, el]) => el.type === SLOT);
    if (slots.length > 1) {
      issues.push("A part can have at most one Slot.");
    }
    for (const [k, el] of slots) {
      if (childKeys(el).length > 0) {
        issues.push(`Element "${k}": Slot cannot have children.`);
      }
    }
    if (collectTypes(doc).has(name)) {
      issues.push(`Part ${name} cannot use itself.`);
      return done();
    }
    const withSelf = new Map(parts);
    withSelf.set(name, {
      id: 0,
      description: "",
      ownerId: "",
      visibility: "private",
      ...parts.get(name),
      name,
      spec: doc,
    });
    expanded = expandParts(previewSpec(name), withSelf, { samples: true });
  } else {
    walkObjects(doc.elements, (o) => {
      if (isPropRef(o)) {
        issues.push(`"$prop" can only be used inside parts.`);
      }
    });
    for (const [k, el] of Object.entries(doc.elements)) {
      if (el.type === SLOT) {
        issues.push(`Element "${k}": Slot can only be used inside parts.`);
      }
    }
    expanded = expandParts(doc, parts, { samples: false });
  }
  issues.push(...expanded.issues);
  if (expanded.issues.length > 0) {
    return done();
  }
  const spec = expanded.spec;
  const count = Object.keys(spec.elements).length;
  if (count > MAX_ELEMENTS) {
    issues.push(`Too many elements after expanding parts (${count} > ${MAX_ELEMENTS}).`);
  }

  for (const i of validateSpec({ ...spec, state: SAMPLE_STATE }).issues) {
    if (i.severity === "error") {
      issues.push(i.elementKey ? `Element "${i.elementKey}": ${i.message}` : i.message);
    }
  }
  const zodResult = catalog.validate(spec);
  if (!zodResult.success && zodResult.error) {
    for (const i of zodResult.error.issues.slice(0, 10)) {
      issues.push(`${i.path.join("/")}: ${i.message}`);
    }
  }

  for (const [k, el] of Object.entries(spec.elements)) {
    const shape = propsShape(el.type);
    if (!shape) {
      issues.push(`Element "${k}": unknown component "${el.type}".`);
      continue;
    }
    for (const [p, v] of Object.entries(el.props)) {
      const schema = shape[p];
      if (!schema) {
        issues.push(`Element "${k}": ${el.type} has no prop "${p}".`);
      } else if (!isExpression(v)) {
        const r = schema.safeParse(v);
        if (!r.success) {
          issues.push(`Element "${k}": prop "${p}": ${r.error.issues[0]?.message ?? "invalid"}`);
        }
      }
    }
    for (const [p, schema] of Object.entries(shape)) {
      if (!(p in el.props) && !schema.safeParse(undefined).success) {
        issues.push(`Element "${k}": ${el.type} requires prop "${p}".`);
      }
    }
    walkObjects([el.props, el.visible, el.repeat], (o) => {
      if (typeof o.$state === "string" && !inState(o.$state)) {
        issues.push(
          `Element "${k}": state path "${o.$state}" does not exist (use ${STATE_ROOTS.join(", ")}).`,
        );
      }
      if (
        "$bindState" in o &&
        !(typeof o.$bindState === "string" && o.$bindState.startsWith("/ui/"))
      ) {
        issues.push(`Element "${k}": $bindState must point under /ui/.`);
      }
      if ("$prop" in o) {
        issues.push(`Element "${k}": "$prop" was not replaced (undeclared input?).`);
      }
    });
    const statePath = el.repeat?.statePath;
    if (typeof statePath === "string" && !inState(statePath)) {
      issues.push(`Element "${k}": repeat statePath "${statePath}" does not exist.`);
    }
  }
  return done();
}

/** Checks a doc as its owner sees it: with the owner's own parts and public parts. */
export function checkStoredDoc(doc: StoredDoc, all: ReadonlyMap<string, PartDef>): Array<string> {
  const parts = partsFor(doc.ownerId, all);
  if (doc.kind === "part") {
    parts.set(doc.title, {
      id: 0,
      description: "",
      ...all.get(doc.title),
      name: doc.title,
      ownerId: doc.ownerId,
      visibility: doc.visibility,
      spec: doc.spec,
    });
  }
  const issues = checkDoc(doc.spec, doc.kind, parts, doc.kind === "part" ? doc.title : undefined);
  if (doc.kind === "part" && doc.visibility === "public") {
    for (const name of usedPartNames(doc.spec, parts)) {
      if (name !== doc.title && parts.get(name)?.visibility !== "public") {
        issues.push(`Public part uses private part "${name}". Publish "${name}" first.`);
      }
    }
  }
  return issues;
}

const pointer = (key: string) => key.replaceAll("~", "~0").replaceAll("/", "~1");

/** The patch lines that build `spec` from scratch (for prompt examples). */
export function specToPatchLines(spec: DocSpec): string {
  return [
    JSON.stringify({ op: "add", path: "/root", value: spec.root }),
    ...Object.entries(spec.elements).map(([k, el]) =>
      JSON.stringify({ op: "add", path: `/elements/${pointer(k)}`, value: el }),
    ),
  ].join("\n");
}
