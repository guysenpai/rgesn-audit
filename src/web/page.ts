// The page of `rgesn-audit ouvrir`: its HTML, its style and its script, as strings so that the build ships them without a copy step.
// The Content-Security-Policy of the server forbids inline script and style: each lives in its own file.

export const PAGE = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>rgesn-audit</title>
<link rel="stylesheet" href="/app.css">
<script src="/app.js" defer></script>
</head>
<body>
<main>
<h1>rgesn-audit</h1>
<p>rgesn-audit vérifie une page web au regard du RGESN 2024, le référentiel général d'écoconception de services numériques : il l'ouvre dans Chromium, observe ce qu'elle charge et en tire un verdict par critère. Il juge aujourd'hui 4 critères sur 78.</p>
<form id="formulaire">
<label for="adresse">Adresse de la page</label>
<p id="aide-adresse">L'adresse commence par https:// ou http://, par exemple https://votre-site.example.</p>
<input id="adresse" aria-describedby="aide-adresse" name="url" type="url" required autocomplete="url" placeholder="https://votre-site.example">
<button type="submit">Auditer</button>
</form>
<p><a href="#titre-precedents">Aller aux audits précédents</a></p>
<p id="etat" role="status" aria-live="polite"></p>
<section id="resultat" aria-labelledby="titre-resultat" hidden>
<h2 id="titre-resultat" tabindex="-1">Résultat de l'audit</h2>
<p id="resume"></p>
<p id="non-lieu" hidden>L'audit n'a pas eu lieu : aucune étape de la visite n'a pu être mesurée. Le terminal où tourne rgesn-audit ouvrir en donne la raison.</p>
<table>
<caption>Critères jugés</caption>
<thead><tr><th scope="col">Critère</th><th scope="col">Intitulé</th><th scope="col">État</th></tr></thead>
<tbody id="criteres"></tbody>
</table>
<p>Un critère prend l'état de la pire de ses exigences. « non évalué » veut dire qu'il manque une mesure, ou une réponse de votre équipe : les réponses se déclarent dans <code>ecoconception.yaml</code>, dans le dossier où tourne la commande. Le rapport ci-dessous dit ce qui manque, exigence par exigence.</p>
<div id="rapport"></div>
</section>
<section aria-labelledby="titre-precedents">
<h2 id="titre-precedents">Audits précédents</h2>
<p id="aucun">Aucun audit pour l'instant.</p>
<ul id="precedents"></ul>
</section>
</main>
</body>
</html>
`;

export const STYLE = `:root {
  color-scheme: light dark;
  --fond: #ffffff; --texte: #1f1f1f; --discret: #555555; --bord: #cccccc; --surface: #f1f1f1;
  --accent: #0b57d0; --conforme: #146c2e; --non-conforme: #b3261e;
}
@media (prefers-color-scheme: dark) {
  :root { --fond: #151515; --texte: #e6e6e6; --discret: #b4b4b4; --bord: #4a4a4a; --surface: #242424; --accent: #8ab4f8; --conforme: #6dd58c; --non-conforme: #ffb4ab; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--fond); color: var(--texte); font: 1rem/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { max-width: 46rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
h1 { margin: 0 0 .5rem; font-size: 1.75rem; }
h2 { margin: 2rem 0 .75rem; font-size: 1.35rem; }
h3 { font-size: 1.15rem; }
h4 { margin-top: 1.75rem; font-size: 1.05rem; }
h5 { font-size: 1rem; }
h2, h3, h4, h5 { line-height: 1.3; overflow-wrap: anywhere; }
form { display: flex; flex-wrap: wrap; gap: .5rem; margin: 1.5rem 0 .5rem; }
label { flex-basis: 100%; font-weight: 600; }
#aide-adresse { flex-basis: 100%; margin: -.4rem 0 0; color: var(--discret); font-size: .9rem; }
input { flex: 1 1 14rem; min-width: 0; padding: .55rem .7rem; font: inherit; color: inherit; background: var(--fond); border: 1px solid var(--discret); border-radius: 6px; }
button { padding: .55rem 1.1rem; font: inherit; color: var(--fond); background: var(--accent); border: 1px solid var(--accent); border-radius: 6px; cursor: pointer; }
button:disabled { opacity: .6; cursor: progress; }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
#etat { min-height: 1.5em; color: var(--discret); }
table { width: 100%; border-collapse: collapse; margin: 1rem 0; }
caption { text-align: left; font-weight: 600; padding-bottom: .25rem; }
th, td { padding: .4rem .5rem; border-bottom: 1px solid var(--bord); text-align: left; vertical-align: top; }
[data-etat] { font-weight: 600; }
[data-etat="conforme"] { color: var(--conforme); }
[data-etat="non-conforme"] { color: var(--non-conforme); }
#rapport { margin-top: 2rem; border-top: 1px solid var(--bord); overflow-wrap: anywhere; }
#rapport table { display: block; overflow-x: auto; overflow-wrap: normal; font-size: .85rem; }
#rapport th, #rapport td { padding: .3rem .35rem; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .9em; background: var(--surface); padding: .05em .25em; border-radius: 4px; }
pre { overflow-x: auto; padding: .75rem; background: var(--surface); border-radius: 6px; overflow-wrap: normal; }
pre code { padding: 0; background: none; }
blockquote { margin: 1rem 0; padding-left: 1rem; border-left: 4px solid var(--bord); color: var(--discret); }
#precedents { list-style: none; padding: 0; }
#precedents li { padding: .6rem 0; border-bottom: 1px solid var(--bord); }
#precedents button { min-height: 44px; padding: .25rem 0; color: var(--accent); background: none; border: none; text-align: left; text-decoration: underline; }
a { color: var(--accent); }
#precedents p { margin: .2rem 0 0; color: var(--discret); font-size: .9rem; }
`;

// Every piece of data goes in with textContent; only the report's html goes in as HTML, since the server escaped every character of it.
export const SCRIPT = `"use strict";
const form = document.getElementById("formulaire");
const field = document.getElementById("adresse");
const button = form.querySelector("button");
const status = document.getElementById("etat");
const heading = document.getElementById("titre-resultat");
const RUNNING = "Audit en cours : la page est visitée trois fois, ce qui prend de quelques secondes à une minute.";
const UNREACHABLE = "Le serveur ne répond pas : rgesn-audit ouvrir tourne-t-il encore dans le terminal ?";
const SLOW = "L'audit prend plus de temps que prévu ; il continue. Le terminal où tourne rgesn-audit ouvrir peut dire pourquoi.";
const BUSY = "Un audit est déjà en cours, lancé ailleurs : la page vérifie toutes les deux secondes s'il est terminé.";
const BUSY_OVER = "L'audit qui était en cours est terminé : il est dans « Audits précédents ».";

/** The answer of the server, or an error that holds its sentence. */
async function call(path, options) {
  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error(UNREACHABLE);
  }
  const body = await response.json().catch(() => ({ erreur: UNREACHABLE }));
  if (!response.ok) throw Object.assign(new Error(body.erreur), { status: response.status });
  return body;
}

const hostsOf = (audit) => (audit.hotes === null ? "inconnus (le jeu de preuves n'est plus là)" : audit.hotes.join(", "));
const pageOf = (audit) => (audit.adresse === null ? "non enregistrée" : audit.adresse);
// When the audit started, in the reader's local time; the day of the evaluation when its set is gone.
const whenOf = (audit) => (audit.debut === null ? audit.date : new Date(audit.debut).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "medium" }));
// The colour of a state repeats its words: conforme, non conforme, or another state.
const kindOf = (etat) => (etat.startsWith("non conforme") ? "non-conforme" : etat.startsWith("conforme") ? "conforme" : "autre");

function cell(text, kind) {
  const element = document.createElement("td");
  element.textContent = text;
  if (kind !== undefined) element.dataset.etat = kind;
  return element;
}

function show(audit) {
  document.getElementById("resume").textContent = "Page auditée : " + pageOf(audit) + ", le " + whenOf(audit) + ". Hôtes audités : " + hostsOf(audit) + ".";
  document.getElementById("non-lieu").hidden = audit.a_eu_lieu !== false;
  document.getElementById("criteres").replaceChildren(...audit.criteres.map((critere) => {
    const row = document.createElement("tr");
    row.append(cell(critere.id), cell(critere.titre), cell(critere.etat, kindOf(critere.etat)));
    return row;
  }));
  document.getElementById("rapport").innerHTML = audit.html;
  document.getElementById("resultat").hidden = false;
  heading.focus();
}

async function showEarlier(id) {
  try {
    show(await call("/audits/" + id));
    status.textContent = "";
  } catch (error) {
    status.textContent = error.message;
  }
}

async function listEarlier() {
  try {
    const items = (await call("/audits")).map((audit) => {
      const choice = document.createElement("button");
      choice.type = "button";
      choice.textContent = whenOf(audit) + " — " + pageOf(audit);
      choice.addEventListener("click", () => showEarlier(audit.id));
      const states = document.createElement("p");
      states.textContent = audit.criteres.map((critere) => critere.id + " " + critere.etat).join(" · ");
      const item = document.createElement("li");
      item.append(choice, states);
      return item;
    });
    document.getElementById("precedents").replaceChildren(...items);
    document.getElementById("aucun").hidden = items.length > 0;
  } catch (error) {
    status.textContent = error.message;
  }
}

/** An audit this page did not start (another tab, a reload): said, checked every two seconds, then the list refreshed. */
async function waitForOther() {
  button.disabled = true;
  status.textContent = BUSY;
  try {
    while ((await call("/audits/en-cours")).en_cours) await new Promise((resolve) => setTimeout(resolve, 2000));
    await listEarlier();
    status.textContent = BUSY_OVER;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  button.disabled = true;
  status.textContent = RUNNING;
  let audit;
  const slow = setTimeout(() => { status.textContent = SLOW; }, 60000);
  try {
    audit = await call("/audits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: field.value }) });
  } catch (error) {
    clearTimeout(slow);
    button.disabled = false;
    // Another audit runs: the page waits for it, the button disabled until it ends.
    if (error.status === 409) return waitForOther();
    status.textContent = error.message;
    return;
  }
  clearTimeout(slow);
  button.disabled = false;
  status.textContent = audit.a_eu_lieu === false ? "L'audit n'a pas eu lieu : le terminal où tourne rgesn-audit ouvrir en donne la raison." : "Audit terminé.";
  show(audit);
  await listEarlier();
});

listEarlier();
call("/audits/en-cours").then(({ en_cours }) => (en_cours ? waitForOther() : undefined), (error) => { status.textContent = error.message; });
`;
