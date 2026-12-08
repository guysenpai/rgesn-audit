// Structural validation of docs/rgesn-mapping.json. The file is written by hand, so every
// field is checked and every error names the requirement and the field at fault.
type Errors = string[];

const ROOT_FIELDS = ["rgesn", "mapping_rev", "retires", "a_decouper", "exigences"];
const REQUIREMENT_FIELDS = ["id", "citations", "portee", "nature", "profils", "maille", "publication", "seuils", "checks"];
const EXCERPT_FIELDS = ["section", "texte"];
const THRESHOLD_FIELDS = ["nom", "nature", "citation", "justification"];
const PROVENANCES = ["mesure", "configuration", "declaration"];
const MAILLES = ["service", "etape"];
const THRESHOLD_NATURES = ["cite", "declare", "interprete"];
// A condition comes from one of these two sections (PDF p. 8); a scope restriction may also quote the title.
const CITATION_SECTIONS = ["mise_en_oeuvre", "moyen_de_test"];
const PORTEE_SECTIONS = ["intitule", ...CITATION_SECTIONS];
/** "<criterion>/<kebab-case-name>", for example "6.3/compression-texte". */
export const REQUIREMENT_ID = /^\d\.\d+\/[a-z0-9]+(-[a-z0-9]+)*$/;
const HAS_A_WORD = /[\p{L}\p{N}]/u;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function rejectUnknownFields(value: Record<string, unknown>, allowed: string[], path: string, errors: Errors): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) errors.push(`${path}: unknown field "${key}"`);
  }
}

function checkEnum(value: unknown, allowed: string[], path: string, errors: Errors): void {
  if (typeof value !== "string" || !allowed.includes(value)) {
    errors.push(`${path}: ${JSON.stringify(value)} is not one of ${allowed.join(", ")}`);
  }
}

function checkExcerpt(value: unknown, sections: string[], path: string, errors: Errors): void {
  if (!isRecord(value)) {
    errors.push(`${path}: expected { section, texte }`);
    return;
  }
  rejectUnknownFields(value, EXCERPT_FIELDS, path, errors);
  checkEnum(value.section, sections, `${path}.section`, errors);
  // Any text is found in a section if it is empty or a lone punctuation mark: such a citation proves nothing.
  if (typeof value.texte !== "string" || !HAS_A_WORD.test(value.texte)) errors.push(`${path}.texte: expected a text with at least one word`);
}

function checkExcerpts(value: unknown, sections: string[], path: string, errors: Errors): void {
  if (!Array.isArray(value)) errors.push(`${path}: expected a list`);
  else value.forEach((excerpt, index) => checkExcerpt(excerpt, sections, `${path}[${index}]`, errors));
}

function checkThreshold(value: unknown, path: string, errors: Errors): void {
  if (!isRecord(value)) {
    errors.push(`${path}: expected an object`);
    return;
  }
  rejectUnknownFields(value, THRESHOLD_FIELDS, path, errors);
  if (typeof value.nom !== "string" || value.nom === "") errors.push(`${path}.nom: expected a non-empty string`);
  checkEnum(value.nature, THRESHOLD_NATURES, `${path}.nature`, errors);
  if (value.nature === "cite" && value.citation === undefined) errors.push(`${path}: nature "cite" requires a citation`);
  if (value.citation !== undefined) checkExcerpt(value.citation, CITATION_SECTIONS, `${path}.citation`, errors);
  if (value.nature === "interprete" && (typeof value.justification !== "string" || value.justification === "")) {
    errors.push(`${path}: nature "interprete" requires a justification`);
  }
}

function checkRequirement(value: unknown, location: string, errors: Errors): void {
  if (!isRecord(value)) {
    errors.push(`${location}: expected an object`);
    return;
  }
  const path = `${location} (${typeof value.id === "string" ? value.id : "no id"})`;
  rejectUnknownFields(value, REQUIREMENT_FIELDS, path, errors);
  if (typeof value.id !== "string" || value.id === "") errors.push(`${path}: id: expected a non-empty string`);
  checkExcerpts(value.citations, CITATION_SECTIONS, `${path}: citations`, errors);
  checkExcerpts(value.portee, PORTEE_SECTIONS, `${path}: portee`, errors);
  checkEnum(value.nature, PROVENANCES, `${path}: nature`, errors);
  checkEnum(value.maille, MAILLES, `${path}: maille`, errors);
  if (typeof value.publication !== "boolean") errors.push(`${path}: publication: expected a boolean`);
  // What a service publishes is something it declares (ADR-002 D4).
  if (value.publication === true && value.nature !== "declaration") errors.push(`${path}: publication: true requires nature "declaration"`);
  if (!Array.isArray(value.seuils)) errors.push(`${path}: seuils: expected a list`);
  else {
    const names = value.seuils.map((threshold) => (isRecord(threshold) ? threshold.nom : undefined));
    value.seuils.forEach((threshold, index) => {
      checkThreshold(threshold, `${path}: seuils[${index}]`, errors);
      if (typeof names[index] === "string" && names.indexOf(names[index]) !== index) {
        errors.push(`${path}: seuils[${index}]: the name ${JSON.stringify(names[index])} is used twice`);
      }
    });
  }
  if (!isStringArray(value.checks)) errors.push(`${path}: checks: expected a list of strings`);
  else {
    const checks = value.checks;
    checks.forEach((id, index) => {
      if (checks.indexOf(id) !== index) errors.push(`${path}: checks: ${id} is listed twice`);
    });
    // T15: a requirement of the whole service is not measured cell by cell, so no check may be cited for it.
    if (value.maille === "service" && checks.length > 0) errors.push(`${path}: checks: a requirement of maille service cannot cite a check (${checks.join(", ")})`);
  }
  if (value.profils !== undefined && (!isStringArray(value.profils) || value.profils.some((profile) => profile.trim() === ""))) {
    errors.push(`${path}: profils: expected a list of non-empty strings`);
  }
}

/** Errors of shape in a parsed mapping; an empty list means `data` can be used as a `Mapping`. */
export function validateMapping(data: unknown, criterionIds: readonly string[]): string[] {
  if (!isRecord(data)) return ["mapping: expected an object"];
  const errors: Errors = [];
  rejectUnknownFields(data, ROOT_FIELDS, "mapping", errors);
  if (data.rgesn !== "rgesn@2024") errors.push(`rgesn: expected "rgesn@2024"`);
  if (typeof data.mapping_rev !== "number" || !Number.isInteger(data.mapping_rev) || data.mapping_rev < 1) {
    errors.push("mapping_rev: expected an integer >= 1");
  }
  if (!isStringArray(data.retires)) errors.push("retires: expected a list of strings");
  else {
    for (const id of data.retires) {
      if (!REQUIREMENT_ID.test(id)) errors.push(`retires: ${JSON.stringify(id)} is not a requirement id like "6.3/compression-texte"`);
    }
  }

  const toSplit = isStringArray(data.a_decouper) ? data.a_decouper : [];
  if (!isStringArray(data.a_decouper)) errors.push("a_decouper: expected a list of strings");
  toSplit.forEach((id, index) => {
    if (!criterionIds.includes(id)) errors.push(`a_decouper: unknown criterion ${id}`);
    if (toSplit.indexOf(id) !== index) errors.push(`a_decouper: ${id} is listed twice`);
  });

  if (!isRecord(data.exigences)) {
    errors.push("exigences: expected an object keyed by criterion id");
    return errors;
  }
  for (const [criterionId, requirements] of Object.entries(data.exigences)) {
    const path = `exigences.${criterionId}`;
    if (!criterionIds.includes(criterionId)) errors.push(`${path}: unknown criterion`);
    if (toSplit.includes(criterionId)) errors.push(`${path}: the criterion is also in a_decouper`);
    if (!Array.isArray(requirements)) errors.push(`${path}: expected a list of requirements`);
    else requirements.forEach((requirement, index) => checkRequirement(requirement, `${path}[${index}]`, errors));
  }
  return errors;
}
