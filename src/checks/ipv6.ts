// 3.3: every host the service calls, third parties included, has an IPv6 address.
import type { Check } from "./registry.ts";
import { concludeOf, dnsOf, hostOf, ofType, proofsOf, requestOf } from "./network.ts";

const NO_IPV6 = "hote_sans_ipv6";
const UNTESTED = "sans_test_ipv4_desactive";

export const ipv6: Check = {
  id: "ipv6@1", provenance: "mesure", reads: ["reseau.requete", "hote.dns"], readsForRemediation: [], motifs: [NO_IPV6, UNTESTED], canEstablishConforme: false,
  run({ preuves }) {
    const requests = ofType(preuves, "reseau.requete");
    const hosts = new Set(requests.map((evidence) => hostOf(requestOf(evidence).url)));
    const proofs = [...hosts].map((hote) => ({ hote, found: proofsOf(preuves, "hote.dns", hote, (evidence) => dnsOf(evidence).hote === hote) }));
    const faulty = proofs.filter(({ found }) => found.some((proof) => dnsOf(proof).adresses_ipv6 === 0));
    const outcome = concludeOf([...requests, ...proofs.flatMap(({ found }) => found)], faulty.map(({ hote }) => ({ code: NO_IPV6, sujet: hote })));
    // An AAAA record does not show that the service works with IPv4 off (ADR-002 D4): conforme stays a proposal.
    return outcome.issue === "conforme" ? { ...outcome, force: "propose", motifs: [{ code: UNTESTED, sujet: null }] } : outcome;
  },
};
