// 3.3: every host the service calls, third parties included, has an IPv6 address.
import type { Check } from "./registry.ts";
import { concludeOf, dnsProofsOf, hostOf, ofType, requestOf } from "./network.ts";

const NO_IPV6 = "hote_sans_ipv6";
const UNTESTED = "sans_test_ipv4_desactive";

export const ipv6: Check = {
  id: "ipv6@1", provenance: "mesure", reads: ["reseau.requete", "hote.dns"], readsForRemediation: [], motifs: [NO_IPV6, UNTESTED], canEstablishConforme: false,
  run({ preuves }) {
    const requests = ofType(preuves, "reseau.requete");
    const hosts = [...new Set(requests.map((evidence) => hostOf(requestOf(evidence).url)))];
    const proofs = hosts.flatMap((hote) => dnsProofsOf(preuves, hote));
    const withoutIpv6 = new Set(proofs.filter(({ adresses_ipv6 }) => adresses_ipv6 === 0).map(({ hote }) => hote));
    const outcome = concludeOf([...requests, ...proofs.map(({ evidence }) => evidence)], [...withoutIpv6].map((sujet) => ({ code: NO_IPV6, sujet })));
    // An AAAA record does not show that the service works with IPv4 off (ADR-002 D4): conforme stays a proposal. It names each host,
    // so that its fingerprint changes when a host is added and a confirmation of the old hosts no longer holds (ADR-001 D5).
    return outcome.issue === "conforme" ? { ...outcome, force: "propose", motifs: hosts.map((sujet) => ({ code: UNTESTED, sujet })) } : outcome;
  },
};
