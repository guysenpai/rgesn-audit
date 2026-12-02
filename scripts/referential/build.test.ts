import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Referential } from "../../src/referential/types.ts";
import { extractReferential, PATHS, renderReferential } from "./build.ts";
import { sectionText } from "./blocks.ts";
import { skipUnlessReferencePoppler } from "./pdf.ts";

const committed = () => JSON.parse(readFileSync(PATHS.referential, "utf8")) as Referential;
const byId = (id: string) => committed().criteres.find((c) => c.id === id)!;

test("committed referential: counts and metadata", () => {
  const ref = committed();
  assert.equal(ref.criteres.length, 78);
  assert.equal(ref.poppler, "26.10.0");
  assert.deepEqual(ref.sources.map((s) => s.fichier), [
    "referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf",
    "rgesn_2024_outil_declaration_ecoconception.xlsx",
  ]);
  const c = byId("6.3");
  assert.deepEqual([c.famille, c.priorite, c.difficulte, c.applicable_a_tous, c.note_7, c.pages], [6, "Modéré", "Faible", false, false, [95, 96]]);
  assert.equal(byId("3.3").note_7, true);
  assert.equal(byId("4.1").cible, "Applicables à tous les services");
  assert.equal(byId("4.1").applicable_a_tous, true);
});
test("committed referential: verbatim text, typos kept", () => {
  assert.deepEqual(byId("6.3").sections.moyen_de_test, [{ type: "paragraphe", texte: "Le critère est validé si les requêtes du service numérique utilisent un mécanisme de compression des données au niveau du frontend. Pour le protocole HTTP et la compression HTML, les mécanismes de compression Brotli ou GZIP sont conseillés." }]);
  assert.ok(sectionText(byId("6.3").sections.mise_en_oeuvre).includes("Ce critère s’applique uniquement aux fichiers texte (HTML, CSS, JavaScript par exemple)."));
  assert.ok(sectionText(byId("6.4").sections.moyen_de_test).includes("Pour être valider ce critère"));
  assert.ok(sectionText(byId("3.3").sections.mise_en_oeuvre).includes("« SSLProtocol al -SSLv3 -TLSv1 -TLSv1.1 »"));
});
test("regenerating reproduces the committed file byte for byte", { skip: skipUnlessReferencePoppler() }, () => {
  const { referential, errors } = extractReferential();
  assert.deepEqual(errors, []);
  assert.equal(renderReferential(referential!), readFileSync(PATHS.referential, "utf8"));
});
