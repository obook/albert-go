/*
 * webkit/rendu.webkit.js
 * Rendu dans WebKit : assainissement contre les mutations XSS, identifiants
 * de la copie à imprimer, nom du document dans Composition.
 *
 * Lancement : node --test tests/webkit/rendu.webkit.js (Playwright, voir outils.js).
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Octobre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { webkit, devices } = require('playwright');
const { SAFARI_ANCIEN, servir, ouvrir } = require('./outils.js');

test("iPad (WebKit) : assainir résiste aux motifs de mutation XSS connus", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    await contexte.route((url) => url.origin !== origine, (route) => route.abort());
    const page = await contexte.newPage();
    await ouvrir(page, origine + '/');

    /* Le HTML nettoyé change de sens quand le navigateur le relit (DOMPurify, 2019-2020). */
    const motifs = [
        '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=window.__xss=1&gt;">',
        '<svg></p><style><a id="</style><img src=1 onerror=window.__xss=1>">',
        '<form><math><mtext></form><form><mglyph><style></math><img src onerror=window.__xss=1>',
        '<noscript><p title="</noscript><img src=x onerror=window.__xss=1>">',
    ];
    const restes = await page.evaluate(async (liste) => {
        const trouves = [];
        for (const motif of liste) {
            const bloc = document.createElement('div');
            /* Comme le rendu : texte assaini, puis relu par innerHTML, deux fois pour la copie à imprimer. */
            bloc.innerHTML = Rendu.assainir(motif);
            bloc.innerHTML = bloc.innerHTML;
            document.body.append(bloc);
            for (const element of bloc.querySelectorAll('*')) {
                const gestionnaires = [...element.attributes].filter((a) => a.name.startsWith('on'));
                if (gestionnaires.length) {
                    trouves.push(motif + ' -> ' + element.outerHTML);
                }
            }
        }
        await new Promise((fin) => setTimeout(fin, 300));
        return { trouves, execute: window.__xss === 1 };
    }, motifs);
    assert.deepStrictEqual(restes, { trouves: [], execute: false });
});

test("iPad (WebKit) : copie à imprimer, identifiants préfixés sans toucher au texte", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    await contexte.route((url) => url.origin !== origine, (route) => route.abort());
    const page = await contexte.newPage();
    await ouvrir(page, origine + '/');

    const resultat = await page.evaluate(() => {
        const bloc = document.createElement('div');
        bloc.innerHTML = '<h2 id="intro">Introduction</h2><p>Voir intro et #intro2.</p>'
            + '<svg id="m-1" aria-labelledby="titre-1 autre"><title id="titre-1">T</title>'
            + '<style>#m-1 .noeud { fill: red; }</style><path marker-end="url(#fleche)"/>'
            + '<marker id="fleche"/></svg><a href="#intro">lien</a>';
        renommerIdentifiants(bloc, 'impression-');
        return {
            ids: [...bloc.querySelectorAll('[id]')].map((e) => e.id),
            texte: bloc.querySelector('p').textContent,
            style: bloc.querySelector('style').textContent,
            fleche: bloc.querySelector('path').getAttribute('marker-end'),
            aria: bloc.querySelector('svg').getAttribute('aria-labelledby'),
            lien: bloc.querySelector('a').getAttribute('href'),
        };
    });
    assert.deepStrictEqual(resultat, {
        ids: ['impression-intro', 'impression-m-1', 'impression-titre-1', 'impression-fleche'],
        texte: 'Voir intro et #intro2.',
        style: '#impression-m-1 .noeud { fill: red; }',
        fleche: 'url(#impression-fleche)',
        aria: 'impression-titre-1 autre',
        lien: '#impression-intro',
    });
});

test("iPad (WebKit) : Composition, le champ du nom montre en grisé le titre du document dans la liste", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    const guide = { resume: 'Une contrainte.', themes: [], questions: [] };
    await contexte.route((url) => url.origin !== origine, (route) => (route.request().url().endsWith('/chat/completions')
        ? route.fulfill({ json: { choices: [{ message: { role: 'assistant', content: JSON.stringify(guide) }, finish_reason: 'stop' }] } })
        : route.abort()));
    await contexte.addInitScript(SAFARI_ANCIEN);
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));
    const texteGrise = () => page.getAttribute('#nom-projet', 'placeholder');

    await ouvrir(page, origine + '/');
    await page.evaluate(() => choisirOutil('projet'));
    const defaut = await page.evaluate(() => t('documents.nom'));
    assert.strictEqual(await texteGrise(), defaut);
    /* Le texte collé arrive coché : le document entre dans la liste sous le nom de la source. */
    await page.click('#ouvrir-bibliotheque');
    await page.click('#coller-texte');
    await page.fill('#texte-colle', 'Une page au plus.');
    await page.click('#dialogue-coller button[value=oui]');
    await page.waitForFunction(() => !guidesEnCours.size);
    const nom = await page.evaluate(() => bibliotheque[0].nom);
    assert.strictEqual(await texteGrise(), nom);
    /* Décochée avant toute demande : le document quitte la liste, le champ revient à son invite. */
    await page.click('#liste-documents input[type=checkbox]');
    assert.strictEqual(await texteGrise(), defaut);
    await page.click('#liste-documents input[type=checkbox]');
    assert.strictEqual(await texteGrise(), nom);
    assert.strictEqual(await page.inputValue('#nom-projet'), '');
    assert.deepStrictEqual(erreurs, []);
});
