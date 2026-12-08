// 3.3: every origin the service calls, third parties included, is served over TLS and negotiates TLS 1.3.
import type { Motif } from "../engine/types.ts";
import type { Evidence } from "../evidence/records.ts";
import type { Check } from "./registry.ts";
import { concludeOf, ofType, originOf, requestOf, tlsProofsOf } from "./network.ts";

const NO_TLS = "origine_sans_tls";
const NOT_TLS_1_3 = "tls_1_3_non_negocie";

export const tls13: Check = {
  id: "tls-1-3@1", provenance: "mesure", reads: ["reseau.requete", "hote.tls"], readsForRemediation: [], motifs: [NO_TLS, NOT_TLS_1_3], canEstablishConforme: true,
  run({ preuves }) {
    const requests = ofType(preuves, "reseau.requete");
    // Keyed by value only to keep the first appearance of each origin; the subjects below are written out.
    const origins = new Map(requests.map((evidence) => {
      const origin = originOf(requestOf(evidence).url);
      return [JSON.stringify(origin), origin] as const;
    }));
    const proofs: Evidence[] = [];
    const motifs: Motif[] = [];
    for (const { scheme, hote, port } of origins.values()) {
      if (scheme === "http") {
        motifs.push({ code: NO_TLS, sujet: `http://${hote}:${port}` });
        continue;
      }
      const found = tlsProofsOf(preuves, hote, port);
      proofs.push(...found.map(({ evidence }) => evidence));
      if (found.some(({ protocole }) => protocole !== "TLSv1.3")) motifs.push({ code: NOT_TLS_1_3, sujet: `${hote}:${port}` });
    }
    return concludeOf([...requests, ...proofs], motifs);
  },
};
