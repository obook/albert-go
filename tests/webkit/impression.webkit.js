/*
 * webkit/impression.webkit.js
 * Impression lancée par le navigateur (Ctrl+P, menu Imprimer) : la discussion
 * affichée s'imprime, au lieu d'une page blanche ou de la dernière réponse exportée.
 *
 * Lancement : node --test tests/webkit/impression.webkit.js (Playwright, voir outils.js).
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
const { SAFARI_ANCIEN, servir, ouvrir, refuser } = require('./outils.js');

test('Impression du navigateur (WebKit) : la discussion affichée, puis une réponse seule par son bouton', async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ serviceWorkers: 'block', locale: 'fr-FR', colorScheme: 'dark' });
    const file = ['Première réponse.', 'Seconde réponse.', '# Version une', '# Version deux'];
    await contexte.route((url) => url.origin !== origine, (route) => (route.request().url().endsWith('/chat/completions')
        ? route.fulfill({ json: { choices: [{ message: { role: 'assistant', content: file.shift() }, finish_reason: 'stop' }] } })
        : refuser(route)));
    await contexte.addInitScript(SAFARI_ANCIEN);
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
        /* Comme un navigateur : print() annonce l'impression, sans boîte de dialogue. */
        window.print = () => window.dispatchEvent(new Event('beforeprint'));
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));
    await ouvrir(page, origine + '/');
    const demander = (question) => page.evaluate((q) => { $('saisie').value = q; return envoyer(); }, question);
    /* Ce que porterait la feuille : la page vue en mode papier. */
    const feuille = async () => {
        await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
        const texte = await page.innerText('body');
        await page.emulateMedia({ media: 'screen', colorScheme: 'dark' });
        return texte;
    };
    const imprime = async () => {
        await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
        return feuille();
    };

    await demander('Question une ?');
    await demander('Question deux ?');
    await page.waitForFunction(() => $('fil').textContent.includes('Seconde réponse.'));
    const discussion = await imprime();
    const rangs = ['Question une ?', 'Première réponse.', 'Question deux ?', 'Seconde réponse.'].map(x => discussion.indexOf(x));
    assert.ok(rangs.every((r, i) => r >= 0 && r > (rangs[i - 1] ?? -1)), discussion);
    /* Encre sombre sur papier blanc, même en thème sombre. */
    await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
    assert.strictEqual(await page.evaluate(() => getComputedStyle($('impression').querySelector('.actions-reponse')).display), 'none');
    const clarte = await page.evaluate(() => Math.max(...[...$('impression').querySelectorAll('li, p')]
        .map(e => Math.max(...getComputedStyle(e).color.match(/\d+/g).slice(0, 3).map(Number)))));
    await page.emulateMedia({ media: 'screen', colorScheme: 'dark' });
    assert.ok(clarte < 130, 'texte trop clair : ' + clarte);
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#fil').length), 1);
    /* Chaque question réserve de la place à sa réponse : elle ne reste pas seule en bas de page. */
    assert.strictEqual(await page.locator('#impression .question-imprimee .user').count(), 2);

    /* Le bouton d'une réponse l'imprime seule ; Ctrl+P ensuite reprend la discussion. */
    await page.evaluate(() => imprimer(document.querySelector('#fil .assistant .texte'), 'sujet'));
    assert.strictEqual((await feuille()).trim(), 'Première réponse.');
    assert.ok((await imprime()).includes('Seconde réponse.'));

    /* Composition : le document en cours, ni les demandes ni les versions passées. */
    await page.evaluate(() => choisirOutil('projet'));
    await demander('Fais un document');
    await demander('Change-le');
    await page.waitForFunction(() => $('fil').textContent.includes('Version deux'));
    const document = (await imprime()).trim();
    assert.ok(document.includes('Version deux'), document);
    assert.ok(!document.includes('Version une') && !document.includes('Change-le'));
    assert.deepStrictEqual(erreurs, []);
});
