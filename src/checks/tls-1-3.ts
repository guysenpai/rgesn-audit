// 3.3: every origin the service calls, third parties included, is served over TLS and negotiates TLS 1.3.
import type { Motif } from "../engine/types.ts";
import type { Evidence } from "../evidence/records.ts";
import type { Check } from "./registry.ts";
import { concludeOf, ofType, originOf, proofsOf, requestOf, tlsOf } from "./network.ts";

const NO_TLS = "origine_sans_tls";
const NOT_TLS_1_3 = "tls_1_3_non_negocie";

export const tls13: Check = {
  id: "tls-1-3@1", provenance: "mesure", reads: ["reseau.requete", "hote.tls"], readsForRemediation: [], motifs: [NO_TLS, NOT_TLS_1_3], canEstablishConforme: true,
  run({ preuves }) {
    const requests = ofType(preuves, "reseau.requete");
    // Keyed by origin: a Map keeps the first appearance of each.
    const origins = new Map(requests.map((evidence) => {
      const origin = originOf(requestOf(evidence).url);
      return [`${origin.scheme}://${origin.hote}:${origin.port}`, origin] as const;
    }));
    const proofs: Evidence[] = [];
    const motifs: Motif[] = [];
    for (const [key, { scheme, hote, port }] of origins) {
      if (scheme === "http") {
        motifs.push({ code: NO_TLS, sujet: key });
        continue;
      }
      const found = proofsOf(preuves, "hote.tls", `${hote}:${port}`, (evidence) => tlsOf(evidence).hote === hote && tlsOf(evidence).port === port);
      proofs.push(...found);
      if (found.some((proof) => tlsOf(proof).protocole !== "TLSv1.3")) motifs.push({ code: NOT_TLS_1_3, sujet: `${hote}:${port}` });
    }
    return concludeOf([...requests, ...proofs], motifs);
  },
};
