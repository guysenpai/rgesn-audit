// Shapes of docs/rgesn/rgesn-2024.json (ADR-002 D3). Field names and values are French by design.
export type Priority = "Prioritaire" | "Recommandé" | "Modéré";
export type Difficulty = "Faible" | "Moyen" | "Fort";
export type SectionName = "objectif" | "mise_en_oeuvre" | "moyen_de_test" | "pour_aller_plus_loin";

export type Block =
  | { type: "paragraphe"; texte: string }
  | { type: "liste"; elements: string[] }
  | { type: "tableau"; lignes: string[] };

export type Criterion = {
  id: string;
  famille: number;
  intitule: string;
  priorite: Priority;
  difficulte: Difficulty;
  cible: string;
  applicable_a_tous: boolean;
  metiers: string[];
  // pour_aller_plus_loin is [] when the fiche has no such section
  sections: Record<SectionName, Block[]>;
  note_7: boolean;
  pages: [number, number];
};

export type Family = { numero: number; intitule: string; introduction: Block[] };

export type Referential = {
  rgesn: "rgesn@2024";
  poppler: string;
  sources: { fichier: string; sha256: string }[];
  familles: Family[];
  criteres: Criterion[];
};

// The weight is derived from the priority, never stored (ADR-002 D1, PDF p. 8).
export const WEIGHTS: Record<Priority, number> = { Prioritaire: 1.5, "Recommandé": 1.25, "Modéré": 1 };

// Shapes of docs/rgesn-mapping.json (ADR-002 D4, D5): the hand-written split of criteria into requirements.
export type Provenance = "mesure" | "configuration" | "declaration";

/** An exact substring of a fiche section, or of the title when `section` is "intitule". */
export type Excerpt = { section: string; texte: string };

export type Threshold = {
  nom: string;
  nature: "cite" | "declare" | "interprete";
  citation?: Excerpt; // required when nature is "cite"
  justification?: string; // required when nature is "interprete"
};

export type Requirement = {
  id: string; // "<criterion>/<name>", e.g. "6.3/compression-texte"
  citations: Excerpt[];
  portee: Excerpt[];
  nature: Provenance;
  profils?: string[];
  maille: "service" | "etape";
  publication: boolean;
  seuils: Threshold[];
  checks: string[]; // "id@n"; empty while no check exists
};

export type Mapping = {
  rgesn: "rgesn@2024";
  mapping_rev: number;
  retires: string[];
  a_decouper: string[];
  exigences: Record<string, Requirement[]>;
};
