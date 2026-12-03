// 3.3: the service, third parties included, is reached over HTTPS and not over HTTP.
import type { Check } from "./registry.ts";
import { originOf, outcomeOf, requestOf } from "./network.ts";

const MOTIF = "requete_en_http";

export const https: Check = {
  id: "https@1", provenance: "mesure", reads: ["reseau.requete"], readsForRemediation: [], motifs: [MOTIF], canEstablishConforme: true,
  run({ preuves }) {
    const faulty = preuves.filter((evidence) => originOf(requestOf(evidence).url).scheme === "http");
    return outcomeOf(preuves, faulty, MOTIF);
  },
};
