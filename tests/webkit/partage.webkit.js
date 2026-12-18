/*
 * webkit/partage.webkit.js
 * Boîte "Partager" en kiosque dans WebKit : lien de la session sur le poste maître
 * et sur un poste invité, code sur le poste maître seulement.
 *
 * Lancement : node --test tests/webkit/partage.webkit.js (Playwright, voir outils.js).
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { webkit } = require('playwright');
const { servir, ouvrir } = require('./outils.js');

const SESSIONS = [
    { role: 'enseignant', token: 'jeton-essai', code: '4821' },
    { role: 'eleve', token: 'jeton-essai', reglages: null }
];

for (const session of SESSIONS) {
    test(`Kiosque (WebKit) : le partage (${session.role}) donne le lien de la session`, async (t) => {
        const serveur = await servir();
        const origine = 'http://127.0.0.1:' + serveur.address().port;
        const navigateur = await webkit.launch();
        t.after(async () => {
            await navigateur.close();
            serveur.close();
        });
        const contexte = await navigateur.newContext({ locale: 'fr-FR', serviceWorkers: 'block' });
        await contexte.route((url) => url.origin !== origine, (route) => route.abort());
        /* Ce que rend _serveur_js (serveur/serveur.py) pour ce rôle. */
        const donnees = { adresses: ['http://192.0.2.1:8913'], kiosque: session, portable: false, version: null, cleAbsente: null };
        await contexte.route('**/serveur.js', (route) => route.fulfill({
            contentType: 'text/javascript', body: 'var SERVEUR = ' + JSON.stringify(donnees) + ';'
        }));
        const page = await contexte.newPage();

        await ouvrir(page, origine + '/');
        await page.evaluate(() => $('ouvrir-partage').click());
        assert.strictEqual(await page.inputValue('#adresse-partage'), 'http://192.0.2.1:8913/kiosque?token=jeton-essai');
        assert.match(await page.getAttribute('#qr-partage', 'src'), /^data:image/);
        const attendu = session.code ? /saisissent le code 4821/ : /code à 4 chiffres affiché sur le poste maître/;
        assert.match(await page.textContent('#texte-partage'), attendu);
    });
}
