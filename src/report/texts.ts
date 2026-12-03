// What the report says of each motif code (ADR-001): its label in a bullet, and what to do about it.
type MotifText = { libelle: string; remediation: string };

const MOTIFS = new Map<string, MotifText>([
  ["texte_non_compresse", { libelle: "texte non compressé", remediation: "Activer la compression (Brotli ou GZIP) pour ces réponses textuelles." }],
  ["ressource_retelechargee", { libelle: "ressource téléchargée à nouveau", remediation: "Servir ces ressources avec un en-tête de cache qui permet de les réutiliser, par exemple `Cache-Control: max-age` et un nom de fichier versionné." }],
  ["requete_en_http", { libelle: "requête en HTTP", remediation: "Servir ces ressources en HTTPS." }],
  ["origine_sans_tls", { libelle: "origine sans TLS", remediation: "Activer TLS 1.3 sur ces origines." }],
  ["tls_1_3_non_negocie", { libelle: "TLS 1.3 non négocié", remediation: "Activer TLS 1.3 sur ces hôtes." }],
  ["hote_sans_ipv6", { libelle: "hôte sans adresse IPv6", remediation: "Publier un enregistrement AAAA pour ces hôtes, ou remplacer le service tiers qui n'est joignable qu'en IPv4." }],
  ["sans_test_ipv4_desactive", { libelle: "parcours non rejoués sans IPv4", remediation: "Tous les hôtes ont une adresse IPv6. Rejouer les parcours depuis un équipement où IPv4 est désactivé, puis confirmer." }],
  // The two codes of the engine itself; the others are declared by the checks.
  ["declaration_echue", { libelle: "réponse déclarée échue", remediation: "Renouveler la réponse dans `ecoconception.yaml`." }],
  ["tout_sans_objet", { libelle: "rien à juger dans les parcours audités", remediation: "Confirmer que l'exigence est sans objet pour ce service." }],
]);

/** A code with no text is a gap in this file: it is an error, never an empty bullet. */
export function motifText(code: string): MotifText {
  const text = MOTIFS.get(code);
  if (text === undefined) throw new Error(`no text for the motif code ${JSON.stringify(code)} in src/report/texts.ts`);
  return text;
}
