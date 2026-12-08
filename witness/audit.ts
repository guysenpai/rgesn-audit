import { defineAudit } from "../src/journey/config.ts";
import type { AuditConfig } from "../src/journey/config.ts";
import { ACCOUNT } from "./server.ts";

/** The audit of the witness application served at `url`: one critical journey, and the three canaries of the test account. */
export function witnessAudit(url: string): AuditConfig {
  return defineAudit({
    url,
    canaris: [ACCOUNT.id, ACCOUNT.email, ACCOUNT.nom],
    parcours: [{
      id: "consulter-salaries",
      critique: true,
      etapes: [
        { id: "accueil", run: async (page) => { await page.goto(url); await page.getByRole("heading", { name: "Accueil" }).waitFor(); } },
        { id: "liste", run: async (page) => { await page.getByRole("link", { name: "Salariés" }).click(); await page.locator("#salarie", { hasText: ACCOUNT.nom }).waitFor(); } },
        { id: "fiche", run: async (page) => { await page.getByRole("link", { name: "Voir la fiche" }).click(); await page.getByRole("heading", { name: ACCOUNT.nom }).waitFor(); } },
      ],
    }],
  });
}
