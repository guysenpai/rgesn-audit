// Splits the lines of one fiche section into paragraph, list and table blocks (ADR-002 D2, D3).
// The split is a layout heuristic: a wrong guess only cuts or merges blocks, it never changes a word.
import type { Block } from "../../src/referential/types.ts";
import { joinLines, normalizeText } from "./text.ts";

type OpenBlock =
  | { kind: "paragraph"; lines: string[] }
  | { kind: "list"; items: { textColumn: number; lines: string[] }[] }
  | { kind: "table"; rows: string[] };

const BULLET = /^(\s*[•-]\s+)\S/;
const TABLE_GAP = /\S {3,}\S/;
const ENDS_PARAGRAPH = /[.:?!]$/;

/**
 * A line ending with . ? or ! closes its paragraph. After a colon the sentence may go on:
 * in lower case, or inside a parenthesis still open (« (source : » then « Electricity Maps) »).
 */
function continuesParagraph(lines: string[], next: string): boolean {
  const last = lines.at(-1)!.trimEnd();
  if (!ENDS_PARAGRAPH.test(last)) return true;
  if (!last.endsWith(":")) return false;
  const text = lines.join(" ");
  return text.lastIndexOf("(") > text.lastIndexOf(")") || /^\p{Ll}/u.test(next.trimStart());
}

export function parseBlocks(lines: string[]): Block[] {
  const open: OpenBlock[] = [];
  for (const line of lines) {
    if (line.trim() === "") continue;
    const current = open.at(-1);
    const indent = line.length - line.trimStart().length;
    const bullet = BULLET.exec(line)?.[1];

    if (current?.kind === "table" && indent >= 1 && bullet === undefined) {
      current.rows.push(line);
    } else if (bullet !== undefined) {
      const item = { textColumn: bullet.length, lines: [line.slice(bullet.length)] };
      if (current?.kind === "list") current.items.push(item);
      else open.push({ kind: "list", items: [item] });
    } else if (TABLE_GAP.test(line)) {
      open.push({ kind: "table", rows: [line] });
    } else if (current?.kind === "list" && indent >= current.items.at(-1)!.textColumn) {
      current.items.at(-1)!.lines.push(line);
    } else if (current?.kind === "paragraph" && continuesParagraph(current.lines, line)) {
      current.lines.push(line);
    } else {
      open.push({ kind: "paragraph", lines: [line] });
    }
  }
  return open.map((block): Block =>
    block.kind === "paragraph" ? { type: "paragraphe", texte: joinLines(block.lines) }
      : block.kind === "list" ? { type: "liste", elements: block.items.map((item) => joinLines(item.lines)) }
      : { type: "tableau", lignes: block.rows.map(normalizeText) });
}

/** Every text of a block: the paragraph, the list items or the table rows. */
export function blockTexts(block: Block): string[] {
  return block.type === "paragraphe" ? [block.texte] : block.type === "liste" ? block.elements : block.lignes;
}

/** Quotable text of a section: paragraphs and list items joined by a space. Tables cannot be quoted (ADR-002 D4). */
export function sectionText(blocks: Block[]): string {
  return blocks.filter((block) => block.type !== "tableau").flatMap(blockTexts).join(" ");
}
