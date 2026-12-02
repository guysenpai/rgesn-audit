// Text normalization allowed by ADR-002 D2: nothing is rewritten, only whitespace is reduced.

/** NFC, every run of whitespace (NBSP included) reduced to one space, trimmed. */
export function normalizeText(s: string): string {
  return s.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** Joins the lines of one paragraph or list item: one space, none after a line-end hyphen. */
export function joinLines(lines: string[]): string {
  let out = "";
  for (const raw of lines) {
    const line = raw.trim();
    if (line === "") continue;
    out += out === "" || out.endsWith("-") ? line : ` ${line}`;
  }
  return normalizeText(out);
}

/** Official numbering order: "1.9" < "1.10" < "2.1". */
export function compareIds(a: string, b: string): number {
  const [fa = 0, na = 0] = a.split(".").map(Number);
  const [fb = 0, nb = 0] = b.split(".").map(Number);
  return fa - fb || na - nb;
}
