/*
 * webkit/panne.webkit.js
 * Modèle muet ou indisponible dans WebKit : message affiché, et aucun appel hors du relais.
 *
 * Lancement : node --test tests/webkit/panne.webkit.js (Playwright, voir outils.js).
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
const { servir, ouvrir, refuser } = require('./outils.js');

test('iPad (WebKit) : modèle indisponible puis muet, chaque message nomme le modèle', async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], locale: 'fr-FR', serviceWorkers: 'block' });
    const adresses = [];
    let muet = false;
    await contexte.route((url) => url.origin !== origine, (route) => {
        const url = route.request().url();
        adresses.push(url);
        if (!url.endsWith('/chat/completions')) {
            return refuser(route);
        }
        /* Muet : la requête reste sans réponse. */
        return muet ? undefined : route.fulfill({ status: 500, json: { detail: '503 Service Unavailable' } });
    });
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();
    const demander = async (message) => {
        await page.fill('#saisie', 'Bonjour');
        await page.press('#saisie', 'Enter');
        await page.getByText(message).first().waitFor({ timeout: 10000 });
        assert.strictEqual(await page.locator('.en-attente').count(), 0);
    };

    await ouvrir(page, origine + '/');
    await demander('Le modèle Medium est indisponible chez Albert. Essayez un autre modèle dans les réglages.');
    muet = true;
    await page.evaluate(() => {
        Albert.DELAI_MS = 300;
    });
    await demander('Le modèle Medium n\'a pas répondu à temps. Essayez un autre modèle, ou demandez une réponse plus courte.');
    assert.ok(adresses.every(a => a.startsWith('https://n8n.incubateur.education.gouv.fr/webhook/albert-go/')), adresses.join('\n'));
});
