import { test } from "node:test";
import assert from "node:assert/strict";
import { readPdfPages, skipUnlessReferencePoppler } from "./pdf.ts";
import { blockTexts } from "./blocks.ts";
import { parseFamily, parseFiche, plainText, segmentPages, type Segment } from "./fiches.ts";

const PDF = "docs/rgesn/referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf";
const skip = skipUnlessReferencePoppler();
const segments: Segment[] = skip ? [] : segmentPages(readPdfPages(PDF));
const fiches = segments.filter((s) => s.kind === "fiche");
const fiche = (id: string) => parseFiche(fiches.find((s) => s.id === id)!);

test("78 fiches and 9 family pages, footers and pictogram labels removed", { skip }, () => {
  assert.equal(fiches.length, 78);
  assert.deepEqual(segments.filter((s) => s.kind === "famille").map((s) => s.page), [19, 35, 49, 60, 78, 92, 101, 107, 122]);
  assert.deepEqual(fiches.find((s) => s.id === "1.1")!.pages, [20, 21]);
  assert.deepEqual(fiches.find((s) => s.id === "3.3")!.pages, [53, 54]);
  assert.deepEqual(fiches.find((s) => s.id === "6.7")!.pages, [100, 100]);
  assert.deepEqual(fiches.find((s) => s.id === "9.7")!.pages, [130, 130]);
  assert.ok(segments.every((s) => s.lines.every((l) => !/Page \d+ sur 131|Niveau de (difficulté|priorité) :/.test(l))));
});
test("3.3 header and test section", { skip }, () => {
  const f = fiche("3.3");
  assert.equal(f.famille, 3);
  assert.equal(f.intitule, "Le service numérique est-il en mesure de supporter l’évolution technique des protocoles ?");
  assert.equal(f.cible, "N/A si le service numérique n’utilise pas de connexion réseau internet");
  assert.deepEqual(f.metiers, ["Architecte Système", "Développeur", "Responsable RSE/Numérique soutenable"]);
  assert.deepEqual(f.sections.pour_aller_plus_loin, []);
  assert.deepEqual(f.sections.moyen_de_test, [
    { type: "paragraphe", texte: "Vérifier la mise en œuvre en s’assurant :" },
    { type: "liste", elements: [
      "Que les différents composants du service numérique fonctionnent bien :",
      "En IPv6 et ne font appel à aucun service tiers IPv4-only.",
      "En HTTPS et non en HTTP.",
      "Que la dernière version de TLS (au moment de la rédaction de ce référentiel : TLS v1.3) est bien supportée.",
      "De l’adéquation du protocole utilisé par rapport au contenu transféré en tenant compte de son empreinte environnementale, ce qui peut être réalisé en :",
      "Analysant les caractéristiques techniques du protocole dans le contexte des besoins du service, voire en réalisant des scénarios-tests ou des comparaisons de performances ;",
      "Prenant en compte l'impact environnemental du protocole utilisé, notamment la consommation d'énergie et les ressources informatiques sous-jacentes à son usage.",
    ] },
    { type: "paragraphe", texte: "Le critère est validé si le choix des protocoles nécessaires au fonctionnement du service en assure sa pérennité, en respectant, selon ses fonctionnalités, les conditions susmentionnées. Documenter les protocoles utilisés dans la déclaration d’écoconception." },
  ]);
});
test("cible of 2.5 spans two lines and keeps the fiche wording", { skip }, () => {
  assert.equal(fiche("2.5").cible, "N/A si le service numérique ne propose pas d’interface utilisateur sur écran");
});
test("tables only in 5.1 to 5.4, kept row by row", { skip }, () => {
  const rows = fiches.map((s) => parseFiche(s))
    .map((f) => [f.id, Object.values(f.sections).flat().filter((b) => b.type === "tableau").reduce((n, b) => n + b.lignes.length, 0)] as const)
    .filter(([, n]) => n > 0);
  assert.deepEqual(rows, [["5.1", 9], ["5.2", 5], ["5.3", 8], ["5.4", 20]]);
});
test("eight fiches have « Pour aller plus loin »", { skip }, () => {
  const ids = fiches.map((s) => parseFiche(s)).filter((f) => f.sections.pour_aller_plus_loin.length > 0).map((f) => f.id);
  assert.deepEqual(ids, ["1.6", "5.1", "5.3", "5.4", "6.3", "7.4", "8.1", "8.6"]);
});
test("families", { skip }, () => {
  const families = segments.filter((s) => s.kind === "famille").map((s) => parseFamily(s));
  assert.deepEqual(families.map((f) => [f.numero, f.intitule]), [
    [1, "Stratégie"], [2, "Spécifications"], [3, "Architecture"], [4, "Expérience et interface utilisateur (UX / UI)"],
    [5, "Contenus"], [6, "Frontend"], [7, "Backend"], [8, "Hébergement"], [9, "Algorithmie"],
  ]);
  assert.deepEqual(families[6]!.introduction, [{ type: "paragraphe", texte: "La partie s’intéresse à l’ensemble des composants en opération côté serveur pour permettre le fonctionnement d’un service numérique." }]);
});

/** First place where `plain` and `parsed` diverge, ignoring whitespace and the bullets that parsing turns into list structure. */
function firstDivergence(plain: string, parsed: string): string | null {
  const a = plain.replace(/\s/g, "");
  const b = parsed.replace(/\s/g, "");
  let j = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[j]) j++;
    else if (a[i] !== "•" && a[i] !== "-") return `lost near "${a.slice(Math.max(0, i - 30), i + 30)}"`;
  }
  return j === b.length ? null : `added "${b.slice(j, j + 60)}"`;
}
test("parsing loses and adds no character, in any fiche or family page", { skip }, () => {
  for (const segment of segments) {
    let parsed: string[];
    if (segment.kind === "fiche") {
      const f = parseFiche(segment);
      const texts = (name: keyof typeof f.sections) => f.sections[name].flatMap(blockTexts);
      parsed = [f.id, f.intitule, "Cible :", f.cible, "Métiers concernés :", f.metiers.join(","),
        "OBJECTIF", ...texts("objectif"), "MISE EN ŒUVRE", ...texts("mise_en_oeuvre"),
        "MOYEN DE TEST OU DE CONTRÔLE", ...texts("moyen_de_test"),
        ...(f.sections.pour_aller_plus_loin.length > 0 ? ["POUR ALLER PLUS LOIN", ...texts("pour_aller_plus_loin")] : [])];
    } else {
      const family = parseFamily(segment);
      parsed = [String(family.numero), family.intitule, ...family.introduction.flatMap(blockTexts)];
    }
    const where = segment.kind === "fiche" ? segment.id : `family ${segment.numero}`;
    assert.equal(firstDivergence(plainText(segment), parsed.join(" ")), null, where);
  }
});
