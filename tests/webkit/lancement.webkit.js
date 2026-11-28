/*
 * webkit/lancement.webkit.js
 * Lancement dans WebKit : la page se charge sans erreur, se recharge une fois
 * si un script manque, et affiche un message si un morceau de pages/ manque toujours.
 *
 * Lancement : node --test tests/webkit/lancement.webkit.js (Playwright, voir outils.js).
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Octobre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { webkit, devices } = require('playwright');
const { SAFARI_ANCIEN, servir, ouvrir } = require('./outils.js');

test("iPad (WebKit) : la page se charge sans erreur et un PDF entre dans la bibliothèque", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    /* Rien hors de la page : ni Albert ni les moteurs de recherche. */
    await contexte.route((url) => url.origin !== origine, (route) => route.abort());
    await contexte.addInitScript(SAFARI_ANCIEN);
    /* Comme sur Pages : pas de serveur.js, donc version en ligne, ici avec une clé déjà saisie. */
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));

    await ouvrir(page, origine + '/');
    await page.click('#ouvrir-bibliotheque');
    await page.setInputFiles('#fichier-sources', path.join(__dirname, '..', 'fixtures', 'programme.pdf'));
    await page.waitForFunction(() => !depotEnCours);

    /* "À propos" lit la charge du relais : sa ligne doit exister (16/10/2026). */
    await page.evaluate(() => $('ouvrir-info').click());
    await page.evaluate(() => $('info').close());

    const { textes, etat } = await page.evaluate(() => ({ textes: bibliotheque.map((d) => d.texte), etat: $('etat').textContent }));
    assert.match(textes.join(''), /physique-chimie/, 'PDF non lu, message affiché : ' + etat);
    assert.deepStrictEqual(erreurs, []);
});

test("iPad (WebKit) : un script raté au lancement recharge la page une fois", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    await contexte.route((url) => url.origin !== origine, (route) => route.abort());
    /* Comme sur le Pixel le 11/11/2026 : rendu/images.js perdu au premier chargement seulement. */
    let rates = 0;
    await contexte.route('**/js/rendu/images.js*', (route) => (rates++ ? route.continue() : route.abort()));
    const page = await contexte.newPage();
    let chargements = 0;
    page.on('request', (requete) => requete.isNavigationRequest() && chargements++);

    await ouvrir(page, origine + '/');
    /* typeof Rendu : pendant le rechargement, la variable n'existe pas encore. */
    await page.waitForFunction(() => typeof Rendu === 'object' && typeof Rendu.imagesCommons === 'function', null, { timeout: 10000 });
    /* serveur.js manque, comme sur Pages : il ne doit pas compter. */
    assert.strictEqual(chargements, 2);
});

test("iPad (WebKit) : un morceau de pages/ toujours perdu, un rechargement puis un message avec Recharger", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], locale: 'fr-FR', serviceWorkers: 'block' });
    await contexte.route((url) => url.origin !== origine, (route) => route.abort());
    await contexte.route('**/pages/menu/partage.html*', (route) => route.abort());
    const page = await contexte.newPage();
    let chargements = 0;
    page.on('request', (requete) => requete.isNavigationRequest() && chargements++);

    await page.goto(origine + '/');
    await page.waitForSelector('.echec-chargement button', { timeout: 10000 });
    assert.strictEqual(chargements, 2, 'un seul rechargement automatique');
    assert.strictEqual(await page.textContent('.echec-chargement button'), 'Recharger');
    assert.ok(!('pret' in await page.evaluate(() => ({ ...document.documentElement.dataset }))), 'page dite prête');
});
