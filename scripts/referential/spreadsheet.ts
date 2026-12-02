// Reads priority and difficulty from the official Arcep spreadsheet (ADR-002 D1).
// The xlsx is read straight from its XML; `unzip` is the only tool needed.
import { execFileSync } from "node:child_process";
import type { Difficulty, Priority } from "../../src/referential/types.ts";
import { normalizeText } from "./text.ts";

export type SheetCriterion = { id: string; intitule: string; priorite: Priority; difficulte: Difficulty; cible: string };

const PRIORITIES: readonly string[] = ["Prioritaire", "Recommandé", "Modéré"];
const DIFFICULTIES: readonly string[] = ["Faible", "Moyen", "Fort"];
const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeXmlEntities(s: string): string {
  return s.replace(/&(?:#(\d+)|#x([0-9a-fA-F]+)|(amp|lt|gt|quot|apos));/g, (_, dec, hex, name) =>
    dec !== undefined ? String.fromCodePoint(Number(dec))
      : hex !== undefined ? String.fromCodePoint(parseInt(hex, 16))
      : NAMED_ENTITIES[name]!);
}

function unzip(args: string[]): string {
  try {
    return execFileSync("unzip", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new Error("unzip not found: install unzip");
    throw error;
  }
}

// In both patterns the self-closing alternative comes first, so an empty element never swallows its neighbours.
const textRuns = (xml: string): string =>
  [...xml.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((m) => m[1] ?? "").join("");

function readSharedStrings(xlsxPath: string): string[] {
  const xml = unzip(["-p", xlsxPath, "xl/sharedStrings.xml"]);
  const strings = [...xml.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => textRuns(m[1] ?? ""));
  const declared = /\buniqueCount="(\d+)"/.exec(xml)?.[1];
  if (declared !== undefined && Number(declared) !== strings.length) {
    throw new Error(`xl/sharedStrings.xml: parsed ${strings.length} strings, the file declares ${declared}`);
  }
  return strings;
}

/** Cells of one row, keyed by column letter, as normalized text. */
function rowCells(rowXml: string, shared: string[]): Map<string, string> {
  const cells = new Map<string, string>();
  for (const m of rowXml.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = m[1] ?? "";
    const body = m[2];
    const column = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
    if (column === undefined || body === undefined) continue;
    const type = /\bt="(\w+)"/.exec(attrs)?.[1];
    const value = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
    const raw = type === "inlineStr" ? textRuns(body)
      : value === undefined ? ""
      : type === "s" ? shared[Number(value)] ?? ""
      : value;
    cells.set(column, normalizeText(decodeXmlEntities(raw)));
  }
  return cells;
}

/** The 78 criterion rows, in sheet order: column B is the id, C the title, D the priority, H the difficulty, N the cible. */
export function readSheetCriteria(xlsxPath: string): SheetCriterion[] {
  const shared = readSharedStrings(xlsxPath);
  const sheets = unzip(["-Z1", xlsxPath]).split("\n")
    .map((name) => /^xl\/worksheets\/sheet(\d+)\.xml$/.exec(name))
    .filter((m) => m !== null)
    .sort((a, b) => Number(a[1]) - Number(b[1]))
    .map((m) => m[0]);

  const criteria: SheetCriterion[] = [];
  for (const sheet of sheets) {
    const xml = unzip(["-p", xlsxPath, sheet]);
    for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = rowCells(row[1] ?? "", shared);
      const id = cells.get("B") ?? "";
      if (!/^\d\.\d+$/.test(id)) continue;
      const priorite = cells.get("D") ?? "";
      const difficulte = cells.get("H") ?? "";
      if (!PRIORITIES.includes(priorite)) throw new Error(`${sheet} ${id}: unknown priority "${priorite}"`);
      if (!DIFFICULTIES.includes(difficulte)) throw new Error(`${sheet} ${id}: unknown difficulty "${difficulte}"`);
      criteria.push({
        id,
        intitule: cells.get("C") ?? "",
        priorite: priorite as Priority,
        difficulte: difficulte as Difficulty,
        cible: cells.get("N") ?? "",
      });
    }
  }
  return criteria;
}
