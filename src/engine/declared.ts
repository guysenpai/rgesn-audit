// What a team declares for a requirement (ADR-001 D5, ADR-000 D6 rule 4, T6, T14): its answers, as findings, and its confirmation.
import { compareText } from "../evidence/canonical.ts";
import type { Evidence, EvidenceSet } from "../evidence/records.ts";
import { evidenceType } from "../evidence/types.ts";
import type { Requirement } from "../referential/types.ts";
import type { Finding, Issue, Verdict } from "./types.ts";

/** T6: the check of declared findings. The engine produces them; it is not in the registry. */
export const DECLARATION_CHECK = "declaration@1";

/** A finding before the engine adds its remediation and its id, the same way for every finding. */
export type FindingFields = Omit<Finding, "id" | "remediation">;

/** finding: what the confirmation becomes once retained. */
export type Confirmation = { evidence: Evidence; proposition: unknown; decision: Verdict; expired: boolean; finding: FindingFields };

// T14: valid through its expiry day. Dates are written YYYY-MM-DD, so they compare as strings.
function isExpired(evidence: Evidence, date: string): boolean {
  if (evidence.validite === undefined) throw new Error(`${evidence.id}: a declaration must carry validite.expire_le`);
  return evidence.validite.expire_le < date;
}

// The engine's own verdicts: a decision it does not know is refused even if a type allowed it.
const isVerdict = (value: unknown): value is Verdict => value === "conforme" || value === "non_conforme" || value === "na";

// The decisions a declaration may carry are those of its evidence type.
function decisionOf(evidence: Evidence): Verdict {
  const allowed = evidenceType(evidence.type).champs.decision?.valeurs ?? [];
  const decision = evidence.charge.decision;
  if (!isVerdict(decision) || !allowed.includes(decision)) throw new Error(`${evidence.id}: decision ${JSON.stringify(decision)} is not one of ${allowed.join(", ")}`);
  return decision;
}

// na says there is nothing to judge.
const issueOf = (decision: Verdict): Issue => (decision === "na" ? "sans_objet" : decision);

// By id, so that the order of the records in the set changes nothing. Ids are unique in a set.
const declarationsOf = (requirement: Requirement, jeu: EvidenceSet, type: string) =>
  jeu.preuves.filter((evidence) => evidence.type === type && evidence.charge.exigence === requirement.id).sort((a, b) => compareText(a.id, b.id));

// A declaration holds for the whole service and every profile. Once expired, it only proposes its decision.
const declaredFinding = (requirement: Requirement, evidence: Evidence, issue: Issue, expired: boolean): FindingFields => ({
  exigence: requirement.id, check: DECLARATION_CHECK, profil: null, iteration: null, perimetre: { niveau: "service" },
  issue, force: expired ? "propose" : "etabli", provenance: "declaration", preuves: [evidence.id],
  motifs: expired ? [{ code: "declaration_echue", sujet: null }] : [],
});

export function answersOf(requirement: Requirement, jeu: EvidenceSet, date: string): FindingFields[] {
  return declarationsOf(requirement, jeu, "declaration.reponse")
    .map((evidence) => declaredFinding(requirement, evidence, issueOf(decisionOf(evidence)), isExpired(evidence, date)));
}

/** The confirmation of the requirement, if any. A second one is an error, as in the file reader. */
export function confirmationOf(requirement: Requirement, jeu: EvidenceSet, date: string): Confirmation | undefined {
  const [evidence, ...others] = declarationsOf(requirement, jeu, "declaration.confirmation");
  if (others.length > 0) throw new Error(`${requirement.id}: several declaration.confirmation evidences`);
  if (evidence === undefined) return undefined;
  const decision = decisionOf(evidence);
  return {
    evidence, proposition: evidence.charge.proposition, decision, expired: isExpired(evidence, date),
    finding: declaredFinding(requirement, evidence, issueOf(decision), false),
  };
}
