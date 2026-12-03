// 6.2: on a new access, what a controlled host serves as style sheet, script, image or font comes from the browser's cache.
import type { Check } from "./registry.ts";
import { isControlled, outcomeOf, requestOf } from "./network.ts";

const JUDGED_TYPES = ["Stylesheet", "Script", "Image", "Font"];
const MOTIF = "ressource_retelechargee";

export const cacheNouvelAcces: Check = {
  id: "cache-nouvel-acces@1", provenance: "mesure", reads: ["reseau.requete"], readsForRemediation: [], motifs: [MOTIF], canEstablishConforme: true,
  run({ preuves, configuration }) {
    const judged = preuves.filter((evidence) => {
      const { url, type_ressource } = requestOf(evidence);
      return isControlled(url, configuration) && JUDGED_TYPES.includes(type_ressource);
    });
    // The cache and a revalidation (a 304) both spare the transfer of the body.
    const faulty = judged.filter((evidence) => requestOf(evidence).origine === "reseau");
    return outcomeOf(judged, faulty, MOTIF);
  },
};
