// Cuts the PDF pages into fiches and family introductions, then parses them (ADR-002 D2, D3).
// Page numbers and line patterns are fixed because the PDF is pinned by its sha256.
import type { Block, Criterion, Family, SectionName } from "../../src/referential/types.ts";
import { blockTexts, parseBlocks } from "./blocks.ts";
import { FOOTER } from "./pdf.ts";
import { joinLines, normalizeText } from "./text.ts";

export type Segment =
  | { kind: "fiche"; id: string; pages: [number, number]; lines: string[] }
  | { kind: "famille"; numero: number; page: number; lines: string[] };

export type ParsedFiche = Pick<Criterion, "id" | "famille" | "intitule" | "cible" | "metiers" | "sections" | "pages">;

const FICHE_PAGES = [19, 130] as const; // page 131 is the colophon
const PICTOGRAM_LABEL = /^\s*Niveau\s+de\s+(difficulté|priorité)\s*:\s*$/;
const FICHE_START = /^(\d\.\d+) /;
const FAMILY_HEADING = /^\s*([1-9])\s+(\S.*?)\s*$/;
const CIBLE = /^\s*Cible\s*:/;
const METIERS = /^\s*Métiers\s+concernés\s*:/;
const SECTION_HEADINGS: Record<string, SectionName> = {
  "OBJECTIF": "objectif",
  "MISE EN ŒUVRE": "mise_en_oeuvre",
  "MOYEN DE TEST OU DE CONTRÔLE": "moyen_de_test",
  "POUR ALLER PLUS LOIN": "pour_aller_plus_loin",
};

/** Fiches and family pages in PDF order, without footers and pictogram labels. */
export function segmentPages(pages: string[]): Segment[] {
  const segments: Segment[] = [];
  for (let page = FICHE_PAGES[0]; page <= FICHE_PAGES[1]; page++) {
    const lines = (pages[page - 1] ?? "").split("\n").filter((line) => !FOOTER.test(line) && !PICTOGRAM_LABEL.test(line));
    const first = lines.find((line) => line.trim() !== "") ?? "";
    const ficheId = FICHE_START.exec(first)?.[1];
    const family = ficheId === undefined ? FAMILY_HEADING.exec(first) : null;
    const current = segments.at(-1);
    if (ficheId !== undefined) {
      segments.push({ kind: "fiche", id: ficheId, pages: [page, page], lines });
    } else if (family) {
      segments.push({ kind: "famille", numero: Number(family[1]), page, lines });
    } else if (current?.kind === "fiche") {
      current.pages[1] = page;
      current.lines.push(...lines);
    } else {
      throw new Error(`page ${page}: neither a fiche, a family page nor the continuation of a fiche`);
    }
  }
  return segments;
}

export function parseFiche(segment: Extract<Segment, { kind: "fiche" }>): ParsedFiche {
  const { id, lines } = segment;
  const indexOf = (pattern: RegExp, label: string): number => {
    const index = lines.findIndex((line) => pattern.test(line));
    if (index === -1) throw new Error(`${id}: ${label} line not found`);
    return index;
  };
  const cibleAt = indexOf(CIBLE, "Cible :");
  const metiersAt = indexOf(METIERS, "Métiers concernés :");
  const firstHeadingAt = lines.findIndex((line) => line.trim() in SECTION_HEADINGS);
  if (!(cibleAt < metiersAt && metiersAt < firstHeadingAt)) throw new Error(`${id}: unexpected header layout`);

  const sectionLines: Record<SectionName, string[]> = { objectif: [], mise_en_oeuvre: [], moyen_de_test: [], pour_aller_plus_loin: [] };
  const seen = new Set<SectionName>();
  let section: SectionName | undefined;
  for (const line of lines.slice(firstHeadingAt)) {
    const heading = SECTION_HEADINGS[line.trim()];
    if (heading !== undefined) {
      section = heading;
      seen.add(heading);
    } else if (section !== undefined) {
      sectionLines[section].push(line);
    }
  }
  for (const required of ["objectif", "mise_en_oeuvre", "moyen_de_test"] as const) {
    if (!seen.has(required)) throw new Error(`${id}: section ${required} not found`);
  }

  return {
    id,
    famille: Number(id.split(".")[0]),
    intitule: joinLines(lines.slice(0, cibleAt)).slice(id.length + 1),
    cible: joinLines([lines[cibleAt]!.replace(CIBLE, ""), ...lines.slice(cibleAt + 1, metiersAt)]),
    metiers: joinLines([lines[metiersAt]!.replace(METIERS, ""), ...lines.slice(metiersAt + 1, firstHeadingAt)])
      .split(",").map((metier) => metier.trim()).filter((metier) => metier !== ""),
    sections: {
      objectif: parseBlocks(sectionLines.objectif),
      mise_en_oeuvre: parseBlocks(sectionLines.mise_en_oeuvre),
      moyen_de_test: parseBlocks(sectionLines.moyen_de_test),
      pour_aller_plus_loin: parseBlocks(sectionLines.pour_aller_plus_loin),
    },
    pages: segment.pages,
  };
}

export function parseFamily(segment: Extract<Segment, { kind: "famille" }>): Family {
  const headingAt = segment.lines.findIndex((line) => line.trim() !== "");
  const heading = FAMILY_HEADING.exec(segment.lines[headingAt] ?? "");
  if (!heading) throw new Error(`family ${segment.numero}: heading not found on page ${segment.page}`);
  const introduction: Block[] = parseBlocks(segment.lines.slice(headingAt + 1));
  return { numero: segment.numero, intitule: normalizeText(heading[2]!), introduction };
}

/** A fiche as its texts in page order, with the labels and headings that parsing takes out. */
export function ficheSequence(fiche: Pick<Criterion, "id" | "intitule" | "cible" | "metiers" | "sections">): string[] {
  const sections = Object.entries(SECTION_HEADINGS).flatMap(([heading, name]) => {
    const texts = fiche.sections[name].flatMap(blockTexts);
    return texts.length > 0 ? [heading, ...texts] : [];
  });
  return [fiche.id, fiche.intitule, "Cible :", fiche.cible, "Métiers concernés :", fiche.metiers.join(","), ...sections];
}

/** A family page as its texts in page order. */
export function familySequence(family: Family): string[] {
  return [String(family.numero), family.intitule, ...family.introduction.flatMap(blockTexts)];
}

/** The whole text of a segment as one normalized string: what rule 8 searches in. */
export function plainText(segment: Segment): string {
  return joinLines(segment.lines);
}
