import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startWitness } from "../../witness/server.ts";
import { audit } from "../audit.ts";
import { CHECKS } from "../checks/registry.ts";
import { evaluate } from "../engine/evaluate.ts";
import { loadMapping, loadReferential } from "../referential/load.ts";
import { renderReport } from "../report/markdown.ts";
import { SKIP_BROWSER } from "../testing/browser.ts";
import { makeSet } from "../testing/sets.ts";
import { reportHtml } from "./html.ts";

const referentiel = loadReferential(), mapping = loadMapping();
const A = { parcours: "p", etape: "a" }, B = { parcours: "p", etape: "b" }, C = { parcours: "q", etape: "c" };
const HOSTILE = "<script>alert(1)</script><img src=x onerror=alert(1)>";
const HOSTILE_JUSTIFICATION = "<script>alert(2)</script><img src=y onerror=alert(2)>";

/** A report with ignored requests, a failed relevé, a requirement waiting for a confirmation, and hostile text in a declaration and in a request path. */
function handMadeReport(): string {
  const s = makeSet({ profils: ["chromium-froid", "chromium-chaud"] });
  for (const profil of ["chromium-froid", "chromium-chaud"]) {
    s.releve("reseau", "ok", { profil, ...A }, profil === "chromium-froid" ? 2 : 0);
    s.releve("reseau", profil === "chromium-chaud" ? "echec" : "ok", { profil, ...B });
    s.releve("reseau", "ok", { profil, ...C });
    s.releve("hote", "ok", { profil });
    s.hote("hote.dns", { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 1 }, profil);
    s.hote("hote.tls", { hote: "app.test", port: 443, protocole: "TLSv1.3" }, profil);
  }
  s.requete(A, { url: 'http://app.test/"><svg onload=alert(1)>' });
  s.requete(A, { url: "http://app.test/a`b" });
  s.declaration("declaration.reponse", { exigence: "1.3/referent-identifie", justification: HOSTILE_JUSTIFICATION }, "2999-01-01");
  s.declaration("declaration.reponse", { exigence: "1.3/contact-publie", justification: HOSTILE_JUSTIFICATION, publication: HOSTILE }, "2999-01-01");
  const jeu = s.build();
  return renderReport(evaluate({ jeu, referentiel, mapping, checks: CHECKS, outil: "0.1.0" }), jeu, referentiel, mapping);
}

/** The lines of text outside code that still start or hold a Markdown marker: a construct that was not converted. */
function leftovers(html: string): string[] {
  const text = html.replace(/<pre>[^]*?<\/pre>|<code>[^]*?<\/code>/g, "").replace(/<[^>]+>/g, "\n");
  return text.split("\n").map((line) => line.trim()).filter((line) => /^(#|- |&gt;|\||```)/.test(line) || line.includes("`") || line.includes("**"));
}

/** What every real report must give: no marker left, its structure, nothing hostile alive. */
function assertConverted(markdown: string, html: string): void {
  assert.deepEqual(leftovers(html), []);
  assert.ok(!/<h1\b/.test(html) && html.startsWith("<h2>rgesn-audit — rapport d&#39;audit</h2>"), html.slice(0, 80));
  for (const heading of ["<h3>Mesures</h3>", "<h3>Indicateurs</h3>", "<h3>Critères</h3>"]) assert.ok(html.includes(heading), heading);
  const rows = markdown.split("\n").filter((line) => line.startsWith("|")).length - 1; // the separator is no row
  assert.equal(html.match(/<tr>/g)?.length, rows);
  assert.equal(html.match(/<table>/g)?.length, 1);
  // Every tag is one the converter makes, without an attribute: nothing of the text became a tag.
  assert.deepEqual((html.match(/<[^>]*>/g) ?? []).filter((tag) => !/^<\/?(h[2-5]|p|ul|li|blockquote|table|thead|tbody|tr|th|td|pre|code|strong)>$/.test(tag)), []);
}

test("each construct of the report, exactly", () => {
  assert.equal(reportHtml("# Titre\n\n## Mesures\n\n### 6.3 — Intitulé : conforme\n\n#### 6.3/x : conforme\n"),
    "<h2>Titre</h2>\n<h3>Mesures</h3>\n<h4>6.3 — Intitulé : conforme</h4>\n<h5>6.3/x : conforme</h5>\n");
  assert.equal(reportHtml("Un paragraphe\nsur deux lignes.\n\nUn autre :\n- un\n  - `sous`\n- deux\n"),
    "<p>Un paragraphe\nsur deux lignes.</p>\n<p>Un autre :</p>\n<ul><li>un<ul><li><code>sous</code></li></ul></li><li>deux</li></ul>\n");
  assert.equal(reportHtml("> Premier.\n>\n> - point\n> - autre\n"), "<blockquote><p>Premier.</p>\n<ul><li>point</li><li>autre</li></ul>\n</blockquote>\n");
  assert.equal(reportHtml("| A | B |\n|---|---|\n| p | 1 (de 1 à 2) |\n"),
    "<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>p</td><td>1 (de 1 à 2)</td></tr></tbody></table>\n");
  assert.equal(reportHtml('```yaml\n  - exigence: "3.3/ipv6"\n    par: ""\n```\n'), "<pre><code>  - exigence: &quot;3.3/ipv6&quot;\n    par: &quot;&quot;</code></pre>\n");
  assert.equal(reportHtml("**Remédiation.** Servir `a`, ``GET /a`b``, `` `x` `` et ```y``z```.\n"),
    "<p><strong>Remédiation.</strong> Servir <code>a</code>, <code>GET /a`b</code>, <code>`x`</code> et <code>y``z</code>.</p>\n");
});

test("every character of the text is escaped before any tag is made, in every construct", () => {
  const hostile = '<b x="1">&amp;\'';
  const escaped = "&lt;b x=&quot;1&quot;&gt;&amp;amp;&#39;";
  assert.equal(reportHtml(`# ${hostile}\n\n${hostile} **${hostile}** \`${hostile}\`\n\n- ${hostile}\n  - ${hostile}\n\n> ${hostile}\n\n| ${hostile} |\n|---|\n| ${hostile} |\n\n\`\`\`\n${hostile}\n\`\`\`\n`), [
    `<h2>${escaped}</h2>`, `<p>${escaped} <strong>${escaped}</strong> <code>${escaped}</code></p>`, `<ul><li>${escaped}<ul><li>${escaped}</li></ul></li></ul>`,
    `<blockquote><p>${escaped}</p>\n</blockquote>`, `<table><thead><tr><th>${escaped}</th></tr></thead><tbody><tr><td>${escaped}</td></tr></tbody></table>`,
    `<pre><code>${escaped}</code></pre>`, "",
  ].join("\n"));
});

test("a report built with the test helpers: ignored requests, a failed relevé, a confirmation to paste, hostile text inert", () => {
  const markdown = handMadeReport();
  const html = reportHtml(markdown);
  assertConverted(markdown, html);
  assert.match(html, /<p>Requêtes ignorées [^<]*:<\/p>\n<ul><li>Parcours <code>p<\/code>, étape <code>a<\/code>, profil <code>chromium-froid<\/code> : 2<\/li><\/ul>/);
  assert.match(html, /<p>Relevés en échec :<\/p>\n<ul><li>réseau : parcours <code>p<\/code>, étape <code>b<\/code>, profil <code>chromium-chaud<\/code><\/li><\/ul>/);
  // The sub-bullets of a finding are nested in it, the hostile path and the backtick inside their code.
  assert.ok(html.includes("<li>Parcours <code>p</code>, étape <code>a</code>, profil <code>chromium-froid</code> : requête en HTTP<ul><li><code>GET http://app.test/&quot;&gt;&lt;svg onload=alert(1)&gt;</code></li><li><code>GET http://app.test/a`b</code></li></ul></li>"), html);
  // The entry to paste is a block of code; the fiche is a quote with its paragraph and its bullets.
  assert.match(html, /<h5>3\.3\/ipv6 : à confirmer \(proposé : conforme\)<\/h5>[^]*?<pre><code> {2}- exigence: &quot;3\.3\/ipv6&quot;\n {4}decision: conforme\n/);
  assert.match(html, /<p>Mise en œuvre, fiche 3\.3 :<\/p>\n<blockquote><p>Vérifier [^<]*<\/p>\n<ul><li>Vérifier que le service est accessible en IPv6/);
  // renderReport never prints a declaration's justification; its publication comes out escaped.
  assert.ok(!markdown.includes("alert(2)") && !html.includes("alert(2)"));
  assert.ok(html.includes("<p>À publier dans la déclaration : &lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;</p>"), html);
  assert.ok(html.includes("<strong>Remédiation.</strong> Servir ces ressources en HTTPS."));
});

describe("the report of the witness, audited through audit", { skip: SKIP_BROWSER, timeout: 300_000 }, () => {
  let witness: Awaited<ReturnType<typeof startWitness>>;
  const sortie = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
  before(async () => { witness = await startWitness(); });
  after(async () => { await witness.close(); rmSync(sortie, { recursive: true, force: true }); });

  test("every construct converted, the table with its row, the fiche of 3.3 quoted", async () => {
    const result = await audit({ url: witness.url, sortie });
    const markdown = readFileSync(result.fichiers.rapport, "utf8");
    const html = reportHtml(markdown);
    assertConverted(markdown, html);
    assert.ok(html.includes("<li>Hôtes sous contrôle : <code>127.0.0.1</code></li>"), html);
    assert.match(html, /<tr><td>visite<\/td><td>page<\/td><td>chromium-froid<\/td><td>\d+<\/td><td>\d+<\/td><\/tr>/);
    assert.match(html, /<h4>3\.3 — [^<]* : non conforme \(mesure\)<\/h4>/);
    assert.match(html, /<blockquote><p>Vérifier [^<]*<\/p>\n<ul><li>/);
  });
});
