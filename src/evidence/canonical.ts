import { createHash } from "node:crypto";

/** "sha256:" followed by 64 hex characters. */
export type Id = string;

// Integers only: the RFC 8785 float format is the ECMAScript one, which a third party recomputing an id
// in another language would get wrong. A safe integer prints the same everywhere.
function canonicalizeAt(value: unknown, path: string): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number" && Number.isSafeInteger(value)) return JSON.stringify(value);
  // Array.from, not map: a hole in a sparse array must reach canonicalizeAt as undefined and be refused.
  if (Array.isArray(value)) return `[${Array.from(value, (item, index) => canonicalizeAt(item, `${path}[${index}]`)).join(",")}]`;
  const prototype = typeof value === "object" ? Object.getPrototypeOf(value) : undefined;
  if (typeof value === "object" && (prototype === Object.prototype || prototype === null)) {
    // String < compares UTF-16 code units, which is the key order RFC 8785 asks for.
    const members = Object.entries(value)
      .filter(([, member]) => member !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, member]) => `${JSON.stringify(key)}:${canonicalizeAt(member, path ? `${path}.${key}` : key)}`);
    return `{${members.join(",")}}`;
  }
  throw new TypeError(`${path || "(root)"}: cannot canonicalize a value of type ${typeof value}`);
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
  return hashOf(Object.fromEntries(Object.entries(record).filter(([key]) => key !== "id")));
}

export function rootOf(ids: readonly Id[]): Id {
  return hashOf([...ids].sort());
}
