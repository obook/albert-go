/*
 * webkit/outils.js
 * Outils communs des tests d'Albert Go dans WebKit, le moteur de tous les
 * navigateurs de l'iPad : serveur de public/, ouverture de la page, manques de Safari.
 *
 * Le WebKit de Playwright est plus récent que le Safari d'un iPad pas à jour :
 * SAFARI_ANCIEN lui retire ce qui manque sur un vrai iPad.
 *
 * Lancement (job "tests" de .gitlab-ci.yml) :
 *   npm i --no-save playwright@1.63.0 && npx playwright install --with-deps webkit
 *   node --test tests/webkit/*.webkit.js
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Octobre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const PUBLIC = path.join(__dirname, '..', '..', 'public');
const TYPES = {
    '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain'
};

/* Ce qu'un vrai iPad n'a pas : ajouter ici chaque manque qu'il révèle. */
const SAFARI_ANCIEN = () => {
    /* Parcours d'un flux par for await : absent de l'iPad essayé le 14/10/2026 (getTextContent de pdf.js). */
    delete ReadableStream.prototype[Symbol.asyncIterator];
    /* Absent avant Safari 18.2 (version moderne de pdf.js, vendor/README.md). */
    delete Promise.try;
};

/* Navigateur sans WebCrypto, comme une page http hors localhost. */
const SANS_WEBCRYPTO = () => {
    Object.defineProperty(Crypto.prototype, 'subtle', { get: () => undefined, configurable: true });
};

/**
 * Sert public/ sur un port libre.
 *
 * @returns {Promise<http.Server>} Serveur à l'écoute.
 */
function servir() {
    const serveur = http.createServer((requete, reponse) => {
        const chemin = path.join(PUBLIC, decodeURIComponent(new URL(requete.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
        fs.readFile(chemin, (err, contenu) => {
            reponse.writeHead(err ? 404 : 200, { 'Content-Type': TYPES[path.extname(chemin)] || 'application/octet-stream' });
            reponse.end(err ? '' : contenu);
        });
    });
    return new Promise((pret) => serveur.listen(0, '127.0.0.1', () => pret(serveur)));
}

/**
 * Ouvre la page et attend html[data-pret], posé par app.js une fois la clé lue.
 * L'événement load de la page n'attend pas les fichiers de pages/, lus après lui.
 *
 * @param {import('playwright').Page} page - Onglet du navigateur.
 * @param {string} adresse - Adresse de la page.
 */
async function ouvrir(page, adresse) {
    await page.goto(adresse);
    await page.waitForFunction(() => 'pret' in document.documentElement.dataset);
}

/**
 * Refuse une requête sortante, sauf le compteur du relais : coupé, il laisse une erreur
 * de page quand la machine est lente, et le test échoue pour rien.
 *
 * @param {import('playwright').Route} route - Requête interceptée.
 * @returns {Promise<void>}
 */
function refuser(route) {
    return route.request().url().endsWith('/stats') ? route.fulfill({ json: {} }) : route.abort();
}

/**
 * Recharge la page et attend html[data-pret], comme ouvrir.
 *
 * @param {import('playwright').Page} page - Onglet du navigateur.
 */
async function recharger(page) {
    await page.reload();
    await page.waitForFunction(() => 'pret' in document.documentElement.dataset);
}

module.exports = { SAFARI_ANCIEN, SANS_WEBCRYPTO, servir, ouvrir, recharger, refuser };
