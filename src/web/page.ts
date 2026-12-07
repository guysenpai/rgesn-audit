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
<input id="adresse" name="url" type="url" required autocomplete="url" placeholder="https://votre-site.example">
<button type="submit">Auditer</button>
</form>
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

export const STYLE = "";

export const SCRIPT = "";
