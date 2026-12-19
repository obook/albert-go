/*
 * webkit/envoi-sources.webkit.js
 * Sources envoyées au modèle dans WebKit : bibliothèque désactivée par son
 * bouton, et seuls les passages proches de la question au-delà du contexte.
 *
 * Lancement : node --test tests/webkit/envoi-sources.webkit.js (Playwright, voir outils.js).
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
const { SAFARI_ANCIEN, servir, ouvrir, recharger } = require('./outils.js');

test("iPad (WebKit) : le bouton de la bibliothèque la désactive sans décocher, aucune source ne part", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    /* Albert simulé : une fiche de lecture en JSON, sinon une réponse ; la consigne de chaque question est gardée. */
    const consignes = [];
    await contexte.route((url) => url.origin !== origine, (route) => {
        if (!route.request().url().endsWith('/chat/completions')) {
            return route.abort();
        }
        const corps = route.request().postDataJSON();
        if (corps.response_format) {
            return route.fulfill({ json: { choices: [{ message: { content: JSON.stringify({ resume: 'Les volcans.', themes: [], questions: [] }) } }] } });
        }
        consignes.push(corps.messages[0].content);
        return route.fulfill({ json: { choices: [{ message: { role: 'assistant', content: 'Réponse.' }, finish_reason: 'stop' }] } });
    });
    await contexte.addInitScript(SAFARI_ANCIEN);
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));
    const etatBouton = () => page.evaluate(() => ({
        appuye: $('bibliotheque-saisie').getAttribute('aria-pressed'),
        nombre: $('bibliotheque-saisie').textContent.trim(),
        ligne: !$('bibliotheque-pause').hidden
    }));

    await ouvrir(page, origine + '/');
    /* Bibliothèque vide : le bouton l'ouvre. */
    await page.click('#bibliotheque-saisie');
    assert.ok(await page.evaluate(() => $('bibliotheque').open));
    await page.click('#coller-texte');
    await page.fill('#texte-colle', 'Le basalte est une roche volcanique.');
    await page.click('#dialogue-coller button[value=oui]');
    await page.waitForFunction(() => !guidesEnCours.size);
    await page.evaluate(() => $('bibliotheque').close());
    assert.deepStrictEqual(await etatBouton(), { appuye: 'true', nombre: '1', ligne: false });

    /* Désactivée : toast sans "Voir", case toujours cochée, rien ne part. */
    await page.click('#bibliotheque-saisie');
    assert.deepStrictEqual(await etatBouton(), { appuye: 'false', nombre: '', ligne: true });
    assert.deepStrictEqual(await page.evaluate(() => ({ toast: $('toast').textContent, coches: sourcesProjet.length })),
        { toast: await page.evaluate(() => t('toast.bibliotheque-desactivee')), coches: 1 });
    /* On prépare son travail : décocher puis recocher laisse la bibliothèque désactivée. */
    await page.click('#ouvrir-bibliotheque');
    await page.click('#liste-documents input');
    await page.click('#liste-documents input');
    await page.evaluate(() => $('bibliotheque').close());
    assert.deepStrictEqual(await etatBouton(), { appuye: 'false', nombre: '', ligne: true });
    await page.fill('#saisie', 'Le basalte ?');
    await page.press('#saisie', 'Enter');
    await page.waitForFunction(() => !annulation);
    assert.doesNotMatch(consignes[0], /basalte est une roche/);
    assert.strictEqual(await page.evaluate(() => conversation.at(-1).recherches.some(r => r.passages)), false);

    /* Gardée au rechargement ; à la réactivation, "Voir" ouvre la colonne. */
    await recharger(page);
    assert.deepStrictEqual(await etatBouton(), { appuye: 'false', nombre: '', ligne: true });
    await page.click('#bibliotheque-saisie');
    await page.click('#toast .action-toast');
    assert.ok(await page.evaluate(() => $('bibliotheque').open));
    await page.evaluate(() => $('bibliotheque').close());
    await page.click('#bibliotheque-saisie');

    /* Composition a le même bouton, dans le même état ; les autres modules ne l'ont pas. */
    assert.deepStrictEqual(await page.evaluate(() => [sourcesEnvoyees('discuter').length, sourcesEnvoyees('projet').length]), [0, 0]);
    await page.evaluate(() => choisirOutil('projet'));
    assert.strictEqual(await page.evaluate(() => $('bibliotheque-saisie').hidden), false);
    await page.evaluate(() => choisirOutil('corriger'));
    assert.strictEqual(await page.evaluate(() => $('bibliotheque-saisie').hidden), true);
    await page.evaluate(() => choisirOutil('discuter'));

    /* Réactivée : le texte part avec la question. */
    await page.click('#bibliotheque-saisie');
    assert.deepStrictEqual(await etatBouton(), { appuye: 'true', nombre: '1', ligne: false });
    await page.fill('#saisie', 'Et le granite ?');
    await page.press('#saisie', 'Enter');
    await page.waitForFunction(() => !annulation);
    assert.match(consignes.at(-1), /basalte est une roche/);
    assert.deepStrictEqual(erreurs, []);
});

test("iPad (WebKit) : au-delà du contexte, seuls les passages proches de la question partent", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    /* Albert simulé : un vecteur [1, 0] pour ce qui parle de volcan, [0, 1] sinon. */
    const consignes = [];
    await contexte.route((url) => url.origin !== origine, (route) => {
        const url = route.request().url();
        const corps = route.request().postDataJSON();
        if (url.endsWith('/embeddings')) {
            const data = corps.input.map((texte, index) => ({ index, embedding: /volcan/i.test(texte) ? [1, 0] : [0, 1] }));
            return route.fulfill({ json: { data } });
        }
        if (!url.endsWith('/chat/completions')) {
            return route.abort();
        }
        if (!corps.response_format) {
            consignes.push(corps.messages[0].content);
        }
        const contenu = corps.response_format ? JSON.stringify({ resume: 'Géologie.', themes: [], questions: [] }) : 'Réponse [P2].';
        return route.fulfill({ json: { choices: [{ message: { role: 'assistant', content: contenu }, finish_reason: 'stop' }] } });
    });
    await contexte.addInitScript(SAFARI_ANCIEN);
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
        localStorage.setItem('albert-go.citations', 'oui');
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));

    await ouvrir(page, origine + '/');
    /* Plafond réduit à un passage : la source ne tient plus dans le contexte. */
    await page.evaluate(() => { Albert.plafondDocuments = () => 120; });
    await page.click('#ouvrir-bibliotheque');
    await page.click('#coller-texte');
    const paragraphe = (sujet) => 'Ce paragraphe parle ' + sujet + ' avec assez de mots pour faire un passage à lui seul.';
    await page.fill('#texte-colle', [paragraphe('des glaciers'), paragraphe('du volcan'), paragraphe('des rivières')].join('\n\n'));
    await page.click('#dialogue-coller button[value=oui]');
    await page.waitForFunction(() => !guidesEnCours.size);
    await page.evaluate(() => $('bibliotheque').close());
    await page.fill('#saisie', 'Et le volcan ?');
    await page.press('#saisie', 'Enter');
    await page.waitForFunction(() => !annulation && $('fil').querySelector('.citation'));

    assert.match(consignes[0], /\[P2\]\nCe paragraphe parle du volcan/);
    assert.doesNotMatch(consignes[0], /\[P1\]|\[P3\]/);

    /* Relais sans route des vecteurs (n8n pas réimporté) : message clair, pas de panne du relais. */
    await page.evaluate(() => { Albert.vecteurs = () => Promise.reject(new TypeError('Load failed')); });
    await page.fill('#saisie', 'Et les glaciers ?');
    await page.press('#saisie', 'Enter');
    await page.waitForFunction(() => !annulation);
    const attendu = await page.evaluate(() => t('erreur.recherche-sources', { message: 'Load failed' }));
    assert.strictEqual(await page.textContent('#etat'), attendu);
    assert.strictEqual(consignes.length, 1);
    await page.click('#fil .citation');
    assert.match(await page.textContent('#fil .passage'), /parle du volcan/);
    assert.deepStrictEqual(erreurs, []);
});

test("iPad (WebKit) : un skill coché ne passe pas par la recherche de passages de Discussion", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    /* Textes envoyés pour les vecteurs : seuls ceux de la source, jamais ceux du skill. */
    const vectorises = [];
    const consignes = [];
    await contexte.route((url) => url.origin !== origine, (route) => {
        const url = route.request().url();
        const corps = route.request().postDataJSON();
        if (url.endsWith('/embeddings')) {
            vectorises.push(...corps.input);
            const data = corps.input.map((texte, index) => ({ index, embedding: /volcan/i.test(texte) ? [1, 0] : [0, 1] }));
            return route.fulfill({ json: { data } });
        }
        if (!url.endsWith('/chat/completions')) {
            return route.abort();
        }
        if (!corps.response_format) {
            consignes.push(corps.messages[0].content);
        }
        const contenu = corps.response_format ? JSON.stringify({ resume: 'Géologie.', themes: [], questions: [] }) : 'Réponse [P2].';
        return route.fulfill({ json: { choices: [{ message: { role: 'assistant', content: contenu }, finish_reason: 'stop' }] } });
    });
    await contexte.addInitScript(SAFARI_ANCIEN);
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();
    await ouvrir(page, origine + '/');
    await page.evaluate(() => { Albert.plafondDocuments = () => 120; });
    await page.click('#ouvrir-bibliotheque');
    /* Skill collé en premier : il précède la source dans la liste des cochés. */
    for (const texte of ['---\nname: geologie\ndescription: "Règles"\n---\n\nRègle unique du skill.',
        ['des glaciers', 'du volcan', 'des rivières'].map(s => 'Ce paragraphe parle ' + s + ' avec assez de mots pour faire un passage à lui seul.').join('\n\n')]) {
        await page.click('#coller-texte');
        await page.fill('#texte-colle', texte);
        await page.click('#dialogue-coller button[value=oui]');
        await page.waitForFunction(() => !guidesEnCours.size);
    }
    await page.evaluate(() => $('bibliotheque').close());
    await page.fill('#saisie', 'Et le volcan ?');
    await page.press('#saisie', 'Enter');
    await page.waitForFunction(() => !annulation);

    assert.ok(vectorises.length > 0, 'aucune recherche de passages');
    assert.ok(vectorises.every(texte => !texte.includes('Règle unique du skill')), 'skill envoyé aux vecteurs');
    assert.match(consignes[0], /Règle unique du skill/);
    assert.match(consignes[0], /\[P2\]\nCe paragraphe parle du volcan/);
});
