// Front-matter lists of the PDF: note 7 (p. 7) and the lists by priority (p. 9 to 13).
// The page numbers are fixed because the PDF is pinned by its sha256.
import type { Priority } from "../../src/referential/types.ts";

export type PriorityListEntry = { id: string; priorite: Priority };

const NOTE_7_PAGE = 7;
const PRIORITY_LIST_PAGES = [9, 13] as const;
const FOOTER = /^\s*Page \d+ sur \d+\s*$/;
const LIST_HEADERS: Record<string, Priority> = { PRIORITAIRE: "Prioritaire", "RECOMMANDÉ": "Recommandé", "MODÉRÉ": "Modéré" };

/** Criteria that note 7 says call for elements in the eco-design declaration, in order of appearance. */
export function parseNote7(pages: string[]): string[] {
  const lines = (pages[NOTE_7_PAGE - 1] ?? "").split("\n");
  const start = lines.findIndex((line) => line.startsWith("7 Voir les fiches pratiques"));
  if (start === -1) throw new Error(`note 7 not found on page ${NOTE_7_PAGE}`);
  const text = lines.slice(start).filter((line) => !FOOTER.test(line)).join(" ");
  return [...new Set(text.match(/\d\.\d+/g) ?? [])];
}

/** Every entry of the lists by priority, as printed: 4.3 appears twice and 4.13 never (ADR-002, context). */
export function parsePriorityLists(pages: string[]): PriorityListEntry[] {
  const entries: PriorityListEntry[] = [];
  let current: Priority | undefined;
  for (const page of pages.slice(PRIORITY_LIST_PAGES[0] - 1, PRIORITY_LIST_PAGES[1])) {
    for (const line of page.split("\n")) {
      // Case-sensitive on purpose: the body text writes « Prioritaire » in mixed case.
      const header = /«\s*(PRIORITAIRE|RECOMMANDÉ|MODÉRÉ)\s*»/.exec(line)?.[1];
      if (header !== undefined) current = LIST_HEADERS[header];
      const id = /^(\d\.\d+)(?:\s|$)/.exec(line)?.[1];
      if (id === undefined) continue;
      if (current === undefined) throw new Error(`priority list: entry ${id} before any priority header`);
      entries.push({ id, priorite: current });
    }
  }
  return entries;
}
