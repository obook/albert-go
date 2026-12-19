/*
 * webkit/sources.webkit.js
 * Sources de la bibliothèque dans WebKit : fiche de lecture, modification
 * d'une source, texte collé et réponse gardée comme note.
 *
 * Lancement : node --test tests/webkit/sources.webkit.js (Playwright, voir outils.js).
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
const { SAFARI_ANCIEN, servir, ouvrir, recharger, refuser } = require('./outils.js');

test("iPad (WebKit) : la fiche de lecture d'une source s'ouvre par son nom et sa question arrive dans la saisie", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    /* Albert simulé : une fiche de lecture en JSON, avec du gras, comme la rend Small. */
    const guide = { resume: 'Le **programme** de physique-chimie.', themes: ['Énergie'], questions: ['Que dit le programme ?'] };
    await contexte.route((url) => url.origin !== origine, (route) => (route.request().url().endsWith('/chat/completions')
        ? route.fulfill({ json: { choices: [{ message: { role: 'assistant', content: JSON.stringify(guide) }, finish_reason: 'stop' }] } })
        : refuser(route)));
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
    /* Tiroir : un clic dans le vide sous son contenu le laisse ouvert, un clic sur le fond le ferme. */
    await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)));
    const tiroir = await page.locator('#bibliotheque').boundingBox();
    await page.mouse.click(tiroir.x + tiroir.width / 2, tiroir.y + tiroir.height - 40);
    assert.ok(await page.evaluate(() => $('bibliotheque').open), 'tiroir fermé par un clic dans son vide');
    await page.mouse.click(20, 300);
    assert.ok(!await page.evaluate(() => $('bibliotheque').open), 'tiroir resté ouvert après un clic sur le fond');
    await page.click('#ouvrir-bibliotheque');
    await page.setInputFiles('#fichier-sources', path.join(__dirname, '..', 'fixtures', 'programme.pdf'));
    await page.waitForFunction(() => !depotEnCours && !guidesEnCours.size);
    /* Décochée : la question du guide la recoche. */
    await page.click('#liste-documents input[type=checkbox]');
    await page.click('#liste-documents .nom-source');
    assert.strictEqual(await page.textContent('#resume-guide'), 'Le programme de physique-chimie.');
    await page.click('#questions-guide .suggestion');
    assert.strictEqual(await page.inputValue('#saisie'), 'Que dit le programme ?');
    assert.ok(await page.evaluate(() => !$('guide').open && sourcesProjet.length === 1));
    assert.deepStrictEqual(erreurs, []);
});

test("iPad (WebKit) : 'Modifier la source' remplace son texte et son nom sans la cocher et refait sa fiche", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    /* Albert simulé : chaque fiche reprend le texte lu entre ses balises, pour voir laquelle est gardée. */
    await contexte.route((url) => url.origin !== origine, (route) => {
        if (!route.request().url().endsWith('/chat/completions')) {
            return refuser(route);
        }
        const lu = route.request().postDataJSON().messages.at(-1).content.match(/<(document-[0-9a-f]{16})>\n([\s\S]*)\n<\/\1>/)[2];
        return route.fulfill({ json: { choices: [{ message: { content: JSON.stringify({ resume: lu, themes: [], questions: [] }) } }] } });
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
    await page.fill('#texte-colle', 'Le basalte est une roche.');
    await page.click('#dialogue-coller button[value=oui]');
    await page.waitForFunction(() => !guidesEnCours.size);
    /* Décochée : la modifier ne la recoche pas. */
    await page.click('#liste-documents input[type=checkbox]');
    await page.click('#liste-documents .nom-source');
    await page.click('#modifier-source');
    assert.deepStrictEqual(await page.evaluate(() => ({
        texte: $('texte-colle').value, nomActuel: $('nom-colle').value === bibliotheque[0].nom, nomFige: $('nom-colle').readOnly
    })), { texte: 'Le basalte est une roche.', nomActuel: true, nomFige: false });
    await page.fill('#nom-colle', 'Basalte');
    await page.fill('#texte-colle', 'Le basalte est une roche volcanique.');
    await page.click('#dialogue-coller button[value=oui]');
    await page.waitForFunction(() => !guidesEnCours.size);
    assert.deepStrictEqual(await page.evaluate(() => ({
        noms: bibliotheque.map(d => d.nom), sources: bibliotheque.map(d => d.texte), coches: sourcesProjet.length,
        titre: $('titre-guide').textContent, fiche: $('guide').open && $('resume-guide').textContent
    })), { noms: ['Basalte'], sources: ['Le basalte est une roche volcanique.'], coches: 0,
        titre: 'Basalte', fiche: 'Le basalte est une roche volcanique.' });

    /* Un nouveau texte collé retrouve la boîte vide, nom modifiable. */
    await page.evaluate(() => $('guide').close());
    await page.click('#coller-texte');
    assert.deepStrictEqual(await page.evaluate(() => ({ texte: $('texte-colle').value, nomFige: $('nom-colle').readOnly })),
        { texte: '', nomFige: false });
    assert.deepStrictEqual(erreurs, []);
});

test("iPad (WebKit) : le crayon donne un titre à une source, sans rien renvoyer à Albert ; sa fiche garde son vrai nom sous le titre", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    let appels = 0;
    await contexte.route((url) => url.origin !== origine, (route) => {
        if (!route.request().url().endsWith('/chat/completions')) {
            return refuser(route);
        }
        appels++;
        return route.fulfill({ json: { choices: [{ message: { content: JSON.stringify({ resume: 'Fiche.', themes: [], questions: [] }) } }] } });
    });
    await contexte.addInitScript(SAFARI_ANCIEN);
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));
    const crayon = '#liste-documents .nom-source + .bouton-action';
    const liste = () => page.evaluate(() => ({
        titre: bibliotheque[0].titre, nom: bibliotheque[0].nom, court: nomCourt('programme-4e.pdf'),
        affiche: $('liste-documents').querySelector('.nom-source').textContent,
        /* Fiche ouverte puis refermée : son titre et le vrai nom dessous. */
        fiche: (ouvrirGuide('programme-4e.pdf'), $('guide').close(), $('titre-guide').textContent),
        vrai: $('nom-guide').hidden ? undefined : $('nom-guide').textContent
    }));

    await ouvrir(page, origine + '/');
    await page.click('#ouvrir-bibliotheque');
    await page.click('#coller-texte');
    await page.fill('#nom-colle', 'programme-4e.pdf');
    await page.fill('#texte-colle', 'Le programme de quatrième.');
    await page.click('#dialogue-coller button[value=oui]');
    await page.waitForFunction(() => !guidesEnCours.size);
    await page.evaluate(() => $('guide').close());
    const avant = appels;
    /* Pas encore renommée : la fiche montre le nom lisible, le vrai nom dessous. */
    assert.deepStrictEqual(await liste(), { titre: undefined, nom: 'programme-4e.pdf', court: 'programme-4e',
        affiche: 'programme-4e', fiche: 'programme-4e', vrai: 'programme-4e.pdf' });

    await page.click(crayon);
    assert.strictEqual(await page.evaluate(() => document.activeElement.className + ' ' + document.activeElement.value),
        'titre-source programme-4e');
    await page.fill('.titre-source', 'Programme de 4e');
    await page.press('.titre-source', 'Enter');
    const renomme = { titre: 'Programme de 4e', nom: 'programme-4e.pdf', court: 'Programme de 4e',
        affiche: 'Programme de 4e', fiche: 'Programme de 4e', vrai: 'programme-4e.pdf' };
    assert.deepStrictEqual(await liste(), renomme);
    /* Le nom ne change pas : la case reste cochée. */
    assert.deepStrictEqual(await page.evaluate(() => sourcesProjet), ['programme-4e.pdf']);

    /* Échap : rien ne change. */
    await page.click(crayon);
    await page.fill('.titre-source', 'Autre');
    await page.press('.titre-source', 'Escape');
    assert.deepStrictEqual(await liste(), renomme);

    /* Gardé d'un chargement à l'autre. */
    await recharger(page);
    await page.click('#ouvrir-bibliotheque');
    assert.deepStrictEqual(await liste(), renomme);

    /* Vide : la source reprend son nom lisible. */
    await page.click(crayon);
    await page.fill('.titre-source', '');
    await page.press('.titre-source', 'Enter');
    assert.deepStrictEqual(await liste(), { titre: undefined, nom: 'programme-4e.pdf',
        court: 'programme-4e', affiche: 'programme-4e', fiche: 'programme-4e', vrai: 'programme-4e.pdf' });
    assert.strictEqual(appels, avant);
    assert.deepStrictEqual(erreurs, []);
});

test("iPad (WebKit) : un texte collé devient une source cochée et une réponse devient une note", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    /* Albert simulé : une fiche de lecture en JSON, sinon une réponse. */
    await contexte.route((url) => url.origin !== origine, (route) => {
        if (!route.request().url().endsWith('/chat/completions')) {
            return refuser(route);
        }
        const fiche = !!route.request().postDataJSON().response_format;
        const contenu = fiche ? JSON.stringify({ resume: 'Les volcans.', themes: [], questions: [] }) : 'Un volcan effusif émet de la lave fluide.';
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
    /* Noms dans la langue du navigateur, l'anglais pour Playwright. */
    const [colle, note] = await page.evaluate(() => [t('documents.texte-colle'), t('documents.note')]);
    assert.deepStrictEqual(await page.evaluate(() => ({ noms: bibliotheque.map(d => d.nom), coches: sourcesProjet, fiche: !!bibliotheque[0].guide })),
        { noms: [colle], coches: [colle], fiche: true });

    await page.evaluate(() => $('bibliotheque').close());
    await page.fill('#saisie', 'Volcan effusif ?');
    await page.press('#saisie', 'Enter');
    await page.waitForFunction(() => !annulation);
    await page.click('#fil li.assistant [aria-label="' + await page.evaluate(() => t('reponse.vers-bibliotheque')) + '"]');
    /* La note n'est pas cochée : la réponse est déjà dans la conversation. */
    assert.deepStrictEqual(await page.evaluate(() => ({ noms: bibliotheque.map(d => d.nom), coches: sourcesProjet, texte: bibliotheque[1].texte })),
        { noms: [colle, note + ' - Volcan effusif ?.md'], coches: [colle], texte: 'Un volcan effusif émet de la lave fluide.' });

    /* "Nouvelle discussion" vide le fil, pas les cases. Clic par script : le bouton est dans le menu fermé. */
    await page.evaluate(() => $('nouvelle').click());
    assert.deepStrictEqual(await page.evaluate(() => ({
        fil: conversation.length, coches: sourcesProjet, envoyes: documentsProjet.map(d => d.nom),
        cases: [...$('liste-documents').querySelectorAll('li')].map(l => [l.querySelector('.nom-source').textContent, l.querySelector('input').checked])
    })), { fil: 0, coches: [colle], envoyes: [colle], cases: [[note + ' - Volcan effusif ?', false], [colle, true]] });
    /* Liste par titre, pas par ajout : la note, ajoutée après, passe devant. L'ordre enregistré reste celui de l'ajout. */
    assert.deepStrictEqual(await page.evaluate(() => bibliotheque.map(d => d.nom)), [colle, note + ' - Volcan effusif ?.md']);
    assert.deepStrictEqual(erreurs, []);
});
