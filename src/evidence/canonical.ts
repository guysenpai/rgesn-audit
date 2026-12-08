import { createHash } from "node:crypto";

/** "sha256:" followed by 64 hex characters. */
export type Id = string;
export const ID = /^sha256:[0-9a-f]{64}$/;

/** The 64 hex characters of an id: the name of a set's directory or of an evaluation's files. */
export const hexOf = (id: Id): string => id.slice("sha256:".length);

/** UTF-16 code units, no locale: the same order on every machine, and the key order of RFC 8785. */
export const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const refuse = (path: string, reason: string) => new TypeError(`${path || "(root)"}: ${reason}`);

export const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};
const notPlainObject = (value: object) => `not a plain object (${value.constructor?.name ?? "no constructor"})`;

// RFC 8785 takes I-JSON input: a lone surrogate has no UTF-8 form, so another language would not hash the same bytes.
function quote(text: string, path: string, what: string): string {
  if (!text.isWellFormed()) throw refuse(path, `${what} is not well-formed UTF-16`);
  return JSON.stringify(text);
}

// Integers only: the RFC 8785 float format is the ECMAScript one, which a third party recomputing an id
// in another language would get wrong. A safe integer prints the same everywhere.
function canonicalizeAt(value: unknown, path: string): string {
  if (value === null || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "string") return quote(value, path, "string");
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw refuse(path, `${value} is not a safe integer`);
    return JSON.stringify(value);
  }
  // Array.from, not map: a hole in a sparse array must reach canonicalizeAt as undefined and be refused.
  if (Array.isArray(value)) return `[${Array.from(value, (item, index) => canonicalizeAt(item, `${path}[${index}]`)).join(",")}]`;
  if (isPlainObject(value)) {
    const members = Object.entries(value)
      .filter(([, member]) => member !== undefined)
      .sort(([a], [b]) => compareText(a, b))
      .map(([key, member]) => `${quote(key, path, "object key")}:${canonicalizeAt(member, path ? `${path}.${key}` : key)}`);
    return `{${members.join(",")}}`;
  }
  if (value === undefined) throw refuse(path, "undefined is only allowed as an object member (a hole in an array counts as undefined)");
  if (typeof value === "object") throw refuse(path, notPlainObject(value));
  throw refuse(path, `unsupported type ${typeof value}`);
}

/** RFC 8785 canonical JSON of a value made of integers, strings, booleans, null, arrays and plain objects. */
export function canonicalize(value: unknown): string {
  return canonicalizeAt(value, "");
}

export function hashOf(value: unknown): Id {
  return `sha256:${createHash("sha256").update(canonicalize(value), "utf8").digest("hex")}`;
}

/** The id of a record is the hash of its content, so it cannot be part of what is hashed. */
export function contentId(record: object): Id {
  if (!isPlainObject(record)) throw refuse("", notPlainObject(record));
  return hashOf(Object.fromEntries(Object.entries(record).filter(([key]) => key !== "id")));
}

/** A record with its id, the hash of the rest of its content. */
export const withId = <T extends object>(record: T): T & { id: Id } => ({ ...record, id: contentId(record) });

export function rootOf(ids: readonly Id[]): Id {
  return hashOf([...ids].sort());
}
