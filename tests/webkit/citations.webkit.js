/*
 * webkit/citations.webkit.js
 * Citations des sources dans WebKit : un numéro de passage ouvre le passage,
 * les citations donnent la page et une plage ouvre tous ses passages.
 *
 * Lancement : node --test tests/webkit/citations.webkit.js (Playwright, voir outils.js).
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
const { SAFARI_ANCIEN, servir, ouvrir, refuser } = require('./outils.js');

test("iPad (WebKit) : un numéro de passage cité ouvre le passage sous la réponse", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    /* Albert simulé : il cite le passage 1 et un passage 9 qui n'existe pas. */
    const consignes = [];
    await contexte.route((url) => url.origin !== origine, (route) => {
        if (!route.request().url().endsWith('/chat/completions')) {
            return refuser(route);
        }
        const fiche = !!route.request().postDataJSON().response_format;
        if (!fiche) {
            consignes.push(route.request().postDataJSON().messages[0].content);
        }
        const contenu = fiche ? JSON.stringify({ resume: 'Les volcans.', themes: [], questions: [] }) : 'Une ouverture de la croûte [P1]【P9】.';
        return route.fulfill({ json: { choices: [{ message: { role: 'assistant', content: contenu }, finish_reason: 'stop' }] } });
    });
    await contexte.addInitScript(SAFARI_ANCIEN);
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));

    await ouvrir(page, origine + '/');
    await page.click('#ouvrir-bibliotheque');
    await page.click('#coller-texte');
    await page.fill('#texte-colle', 'Le volcan est une ouverture de la croûte terrestre.');
    await page.click('#dialogue-coller button[value=oui]');
    await page.waitForFunction(() => !guidesEnCours.size);
    await page.evaluate(() => $('bibliotheque').close());
    await page.fill('#saisie', 'Qu\'est-ce qu\'un volcan ?');
    await page.press('#saisie', 'Enter');
    await page.waitForFunction(() => !annulation && $('fil').querySelector('.citation'));

    assert.match(consignes[0], /\[P1\]\nLe volcan est une ouverture/);
    assert.match(consignes[0], /"volcan"[^\n]*P1\./);
    assert.deepStrictEqual(await page.evaluate(() => [...$('fil').querySelectorAll('.citation')].map(b => b.textContent)), ['P1']);
    assert.strictEqual((await page.textContent('#fil li.assistant .texte')).trim(), 'Une ouverture de la croûte (P1).');
    /* Citations masquées par défaut, montrées par la case de la bibliothèque, réglage gardé au rechargement. */
    assert.ok(!await page.isVisible('#fil .citation'));
    await page.click('#ouvrir-bibliotheque');
    await page.click('#afficher-citations');
    await page.evaluate(() => $('bibliotheque').close());
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('albert-go.citations')), 'oui');
    await page.click('#fil .citation');
    assert.match(await page.textContent('#fil .passage'), /Le volcan est une ouverture de la croûte terrestre\./);
    assert.ok(await page.isVisible('#fil .passage'));
    await page.click('#fil .citation');
    assert.ok(!await page.isVisible('#fil .passage'));
    assert.deepStrictEqual(erreurs, []);
});

test("iPad (WebKit) : les citations donnent la page, une plage ouvre tous ses passages", async (t) => {
    const serveur = await servir();
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], locale: 'fr-FR', serviceWorkers: 'block' });
    /* Sans cette route, la page appelle le vrai relais n8n, qui refuse l'adresse du test. */
    await contexte.route((url) => url.hostname !== '127.0.0.1', refuser);
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));
    await ouvrir(page, 'http://127.0.0.1:' + serveur.address().port + '/');

    /* Passages 1 à 4 d'un PDF (pages 4, 4, 5, 6) ; avec une note, passage 5 d'un texte sans pages. */
    const rendu = (texte, note = false) => page.evaluate(([texte, note]) => {
        const pdf = (n, page) => ({ n, nom: 'Programme.pdf', avecPages: true, page, chemin: '', texte: 'Texte ' + n });
        const passages = [pdf(1, 4), pdf(2, 4), pdf(3, 5), pdf(4, 6)];
        if (note) {
            passages.push({ n: 5, nom: 'Note', avecPages: false, page: 1, chemin: '', texte: 'Texte 5' });
        }
        const carte = document.createElement('div');
        carte.className = 'carte';
        carte.innerHTML = '<p></p><p class="passage" hidden></p>';
        carte.firstChild.textContent = texte;
        document.body.append(carte);
        lierCitations(carte.firstChild, passages, carte.lastChild);
        const boutons = [...carte.querySelectorAll('.citation')];
        const ouverts = boutons.map((b) => {
            b.click();
            return (carte.lastChild.textContent.match(/Texte \d/g) || []).join(',');
        });
        return { texte: carte.firstChild.textContent, ouverts };
    }, [texte, note]);

    assert.deepStrictEqual(await rendu('Vu [P1].'), { texte: 'Vu (p. 4).', ouverts: ['Texte 1'] });
    assert.deepStrictEqual(await rendu('Vu [P1, P2].'), { texte: 'Vu (p. 4).', ouverts: ['Texte 1,Texte 2'] });
    assert.deepStrictEqual(await rendu('Vu [P1][P4].'), { texte: 'Vu (p. 4, p. 6).', ouverts: ['Texte 1', 'Texte 4'] });
    assert.deepStrictEqual(await rendu('Vu [P2-P4].'), { texte: 'Vu (p. 4-6).', ouverts: ['Texte 2,Texte 3,Texte 4'] });
    assert.deepStrictEqual(await rendu('Vu [P1 à P2].'), { texte: 'Vu (p. 4).', ouverts: ['Texte 1,Texte 2'] });
    assert.deepStrictEqual(await rendu('Vu [P3-P9] et [P8].'), { texte: 'Vu (p. 5-6) et .', ouverts: ['Texte 3,Texte 4'] });
    /* Deux sources : le nom du document, sans extension, devant ses pages. */
    assert.deepStrictEqual(await rendu('Vu [P1, P4, P5].', true), { texte: 'Vu (Programme, p. 4, p. 6 ; Note, P5).', ouverts: ['Texte 1', 'Texte 4', 'Texte 5'] });
    /* Plage à cheval sur deux sources : numéros de passages, faute d'une page commune. */
    assert.deepStrictEqual(await rendu('Vu [P3-P9].', true), { texte: 'Vu (Programme, P3-P5).', ouverts: ['Texte 3,Texte 4,Texte 5'] });
    assert.deepStrictEqual(await page.evaluate(() => [
        'Annexe 2 - Programme de mathématiques pour le cycle 4-480716.pdf', '26-Maths-C4-reperes-eduscol_1114756.pdf', 'Cycle 4 - Compétences'
    ].map(nomCourt)), ['Annexe 2 - Programme de mathém...', '26-Maths-C4-reperes-eduscol', 'Cycle 4 - Compétences']);

    /* Copie : citations comme à l'écran si la case les montre, retirées sinon. */
    const copie = (visibles) => page.evaluate((visibles) => {
        document.documentElement.classList.toggle('citations-visibles', visibles);
        const passages = [1, 2].map(n => ({ n, nom: 'Programme', avecPages: true, page: 4 + n, chemin: '', texte: '' }));
        return texteCitations('Vu [P1] et [P1-P2], fin [P9].', passages);
    }, visibles);
    assert.strictEqual(await copie(true), 'Vu (p. 5) et (p. 5-6), fin.');
    assert.strictEqual(await copie(false), 'Vu et, fin.');
    assert.deepStrictEqual(erreurs, []);
});
