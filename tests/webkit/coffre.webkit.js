/*
 * webkit/coffre.webkit.js
 * Clé chiffrée dans WebKit : migration d'une clé en clair, mode partagé,
 * navigateur sans WebCrypto au démarrage et à la saisie.
 *
 * Lancement : node --test tests/webkit/coffre.webkit.js (Playwright, voir outils.js).
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Novembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { webkit, devices } = require('playwright');
const { SAFARI_ANCIEN, SANS_WEBCRYPTO, servir, ouvrir } = require('./outils.js');

/**
 * Relais simulé : /stats et /models répondent, le reste est refusé.
 * Sans /stats, le toast "relais indisponible" peut remplacer celui du coffre (vu sur la CI le 28/11/2026).
 *
 * @param {import('playwright').Route} route - Requête interceptée.
 * @returns {Promise<void>}
 */
function relais(route) {
    const url = route.request().url();
    if (url.endsWith('/stats')) {
        return route.fulfill({ json: { '2026-11-01': { appels: 1 } } });
    }
    if (url.endsWith('/models')) {
        return route.fulfill({ json: { data: [{ id: 'albert-large', type: 'text-generation' }] } });
    }
    return route.abort();
}

test("iPad (WebKit) : la clé est chiffrée dans le stockage et la page reste connectée", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    await contexte.route((url) => url.origin !== origine, (route) => route.abort());
    await contexte.addInitScript(SAFARI_ANCIEN);
    /* Clé en clair d'une version antérieure : le premier chargement la chiffre. */
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));

    await ouvrir(page, origine + '/');
    await page.waitForFunction(() => !$('chat').hidden);
    const stockee = await page.evaluate(() => localStorage.getItem('albert-go.cle'));
    assert.ok(stockee.startsWith('v1:'), stockee);
    assert.ok(!stockee.includes('sk-test'));
    assert.strictEqual(await page.evaluate(() => Albert.cle), 'sk-test');

    /* Mode partagé : le chiffré passe tel quel dans sessionStorage. */
    assert.ok(await page.evaluate(() => changerPartage(true)));
    assert.ok((await page.evaluate(() => sessionStorage.getItem('albert-go.cle'))).startsWith('v1:'));
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('albert-go.cle')), null);
    assert.deepStrictEqual(erreurs, []);
});

test("iPad (WebKit) : sans WebCrypto, l'ancienne clé en clair est effacée et la page le dit", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    await contexte.route((url) => url.origin !== origine, relais);
    await contexte.addInitScript(SANS_WEBCRYPTO);
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();

    await ouvrir(page, origine + '/');
    await page.waitForFunction(() => $('toast').textContent === t('toast.cle-non-conservee'), null, { timeout: 5000 });
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('albert-go.cle')), null);
    assert.strictEqual(await page.evaluate(() => Albert.cle), 'sk-test');
});

test("iPad (WebKit) : sans WebCrypto, la clé saisie n'est pas gardée et le message suit la boîte de bienvenue", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    await contexte.route((url) => url.origin !== origine, relais);
    await contexte.addInitScript(SANS_WEBCRYPTO);
    const page = await contexte.newPage();

    await ouvrir(page, origine + '/');
    /* 127.0.0.1 n'est pas une origine du relais : le champ est fermé, on appelle la validation directement. */
    await page.evaluate(() => {
        $('cle').disabled = false;
        $('cle').value = 'sk-test';
        validerCle();
    });
    await page.waitForFunction(() => $('bienvenue-cle').open);
    assert.notStrictEqual(await page.evaluate(() => $('toast').textContent), await page.evaluate(() => t('toast.cle-non-conservee')));
    await page.evaluate(() => $('bienvenue-cle').close());
    await page.waitForFunction(() => $('toast').textContent === t('toast.cle-non-conservee'), null, { timeout: 5000 });
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('albert-go.cle')), null);
    assert.strictEqual(await page.evaluate(() => Albert.cle), 'sk-test');
});
