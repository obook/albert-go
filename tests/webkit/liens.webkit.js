/*
 * webkit/liens.webkit.js
 * Liens non vérifiés dans WebKit : une ligne sous la réponse nomme les adresses
 * que ni les outils, ni les sources, ni la conversation n'ont fournies.
 *
 * Lancement : node --test tests/webkit/liens.webkit.js (Playwright, voir outils.js).
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { webkit, devices } = require('playwright');
const { SAFARI_ANCIEN, servir, ouvrir, recharger, refuser } = require('./outils.js');

test('iPad (WebKit) : un lien inventé est signalé, aussi après rechargement ; celui d\'un service de l\'État ne l\'est pas', async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block', locale: 'fr-FR' });
    const commune = 'https://www.insee.fr/fr/statistiques/2011101?geo=COM-33063';
    /* Albert simulé : il appelle l'outil commune, cite son lien, puis en invente un. */
    const file = [
        { content: null, tool_calls: [{ id: 'a', type: 'function', function: { name: 'commune', arguments: '{"q":"Bordeaux"}' } }] },
        { content: 'Bordeaux : [Insee](' + commune + ').' },
        { content: 'Voir [ce site](https://invente.example/page).' }
    ];
    await contexte.route((url) => url.origin !== origine, (route) => {
        const url = route.request().url();
        if (url.startsWith('https://geo.api.gouv.fr/')) {
            return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: [{ nom: 'Bordeaux', code: '33063' }] });
        }
        if (!url.endsWith('/chat/completions')) {
            return refuser(route);
        }
        return route.fulfill({ json: { choices: [{ message: { role: 'assistant', ...file.shift() }, finish_reason: 'stop' }] } });
    });
    await contexte.addInitScript(SAFARI_ANCIEN);
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.globe', 'oui');
        localStorage.setItem('albert-go.globe', 'oui');
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));
    await ouvrir(page, origine + '/');
    const demander = (question) => page.evaluate((q) => { $('saisie').value = q; return envoyer(); }, question);

    await demander('Bordeaux ?');
    assert.strictEqual(await page.locator('#fil .liens-inconnus').count(), 0);
    /* Le globe impose un premier tour d'outil : éteint pour la seconde question. */
    await page.evaluate(() => { globeActif = false; });
    await demander('Un site ?');
    const ligne = page.locator('#fil .liens-inconnus');
    assert.ok(await ligne.isVisible());
    assert.match(await ligne.textContent(), /https:\/\/invente\.example\/page/);
    /* Nommé, pas cliquable ; et la trace ne passe pas pour une recherche web. */
    assert.strictEqual(await ligne.locator('a').count(), 0);
    assert.strictEqual(await page.locator('#fil li.assistant').last().locator('.recherches').count(), 0);

    await recharger(page);
    assert.strictEqual(await page.locator('#fil .liens-inconnus').count(), 1);
    assert.deepStrictEqual(erreurs, []);
});
