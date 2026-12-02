// Text normalization allowed by ADR-002 D2: nothing is rewritten, only whitespace is reduced.

/** NFC, every run of whitespace (NBSP included) reduced to one space, trimmed. */
export function normalizeText(s: string): string {
  return s.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** Joins the lines of one paragraph or list item: one space, none after a hyphen that ends a word at a line end. */
export function joinLines(lines: string[]): string {
  let out = "";
  for (const raw of lines) {
    const line = raw.trim();
    if (line === "") continue;
    // A dash after a space is a separator, not a hyphen: it keeps its space (fiche 7.4, p. 106).
    out += out === "" || /\S-$/.test(out) ? line : ` ${line}`;
  }
  return normalizeText(out);
}

/**
 * First place where `plain` and `parsed` diverge, or null. Whitespace is ignored, and so are the
 * bullets that parsing turns into list structure.
 */
export function firstDivergence(plain: string, parsed: string): string | null {
  const a = plain.replace(/\s/g, "");
  const b = parsed.replace(/\s/g, "");
  let j = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[j]) j++;
    else if (a[i] !== "•" && a[i] !== "-") return `lost near "${a.slice(Math.max(0, i - 30), i + 30)}"`;
  }
  return j === b.length ? null : `added "${b.slice(j, j + 60)}"`;
}

/** Official numbering order: "1.9" < "1.10" < "2.1". */
export function compareIds(a: string, b: string): number {
  const [fa = 0, na = 0] = a.split(".").map(Number);
  const [fb = 0, nb = 0] = b.split(".").map(Number);
  return fa - fb || na - nb;
}

/** `text` quoted for an error message, with the end of its longest beginning found in `source`: where to look. */
export function describeMissing(text: string, source: string): string {
  let found = 0;
  for (let low = 1, high = text.length; low <= high;) {
    const middle = (low + high) >> 1;
    if (source.includes(text.slice(0, middle))) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  const quoted = `"${text.slice(0, 80)}"`;
  return found === 0 ? quoted : `${quoted} (differs after "${text.slice(Math.max(0, found - 40), found)}")`;
}
