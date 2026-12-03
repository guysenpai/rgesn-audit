// 6.3: the text a controlled host sends over the network is compressed.
import type { Check } from "./registry.ts";
import { isControlled, isText, outcomeOf, requestOf } from "./network.ts";

const MOTIF = "texte_non_compresse";

export const compressionTexte: Check = {
  id: "compression-texte@1", provenance: "mesure", reads: ["reseau.requete"], readsForRemediation: [], motifs: [MOTIF], canEstablishConforme: true,
  run({ preuves, configuration }) {
    // A response without a body, or read from the cache, has nothing to compress.
    const judged = preuves.filter((evidence) => {
      const { url, type_mime, origine, octets_decodes } = requestOf(evidence);
      return isControlled(url, configuration) && isText(type_mime) && origine === "reseau" && octets_decodes > 0;
    });
    const faulty = judged.filter((evidence) => [null, "identity"].includes(requestOf(evidence).encodage));
    return outcomeOf(judged, faulty, MOTIF);
  },
};
