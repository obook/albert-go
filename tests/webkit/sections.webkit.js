/*
 * webkit/sections.webkit.js
 * Imprimerie par sections dans WebKit : Albert ne rend que la section visée, la page
 * la remet à sa place et le reste du document ne bouge pas.
 *
 * Lancement : node --test tests/webkit/sections.webkit.js (Playwright, voir outils.js).
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { lancer, demander } = require('./outils.js');

const DOC = '# T\n\n## Exercice 1 (4 points)\n\nun\n\n## Exercice 2 (4 points)\n\ndeux';

const reponses = (page) => page.evaluate(() => conversation.filter(m => m.role === 'assistant').map(m => m.content));

/**
 * Ouvre l'Imprimerie, reçoit DOC, puis vise une section.
 *
 * @param {Object} t - Contexte du test.
 * @param {Object[]} suite - Réponses d'Albert après celle du document.
 * @param {number|string} visee - Rang de la section, ou 'fin'.
 * @returns {Promise<{page: Object, requetes: Object[]}>} Onglet ouvert et requêtes reçues.
 */
async function viser(t, suite, visee) {
    const ouvert = await lancer(t, [{ contenu: DOC, fin: 'stop' }, ...suite]);
    await ouvert.page.evaluate(() => choisirOutil('projet'));
    await demander(ouvert.page, 'Un devoir.');
    await ouvert.page.selectOption('#cible', String(visee));
    return ouvert;
}

test('une section remplie laisse le reste intact', async (t) => {
    /* Le gras est retiré avant de comparer les titres. */
    const { page, requetes } = await viser(t, [{ contenu: '## **Exercice 2** (4 points)\n\nneuf', fin: 'stop' }], 1);
    await demander(page, 'plus simple');
    assert.deepStrictEqual(await reponses(page), [DOC, DOC.replace('deux', 'neuf')]);
    assert.strictEqual(await page.evaluate(() => conversation.at(-2).affiche), 'Exercice 2 : plus simple');
    assert.ok(requetes[1].messages.at(-1).content.includes('"Exercice 2 (4 points)"'));
    /* La bulle montre le document entier, pas la seule section. */
    assert.ok(await page.evaluate(() => $('fil').lastElementChild.textContent.includes('Exercice 1')));
});

test('une réponse sans la section demandée ne change rien', async (t) => {
    const { page } = await viser(t, [{ contenu: '## Exercice 1 (4 points)\n\nx', fin: 'stop' }], 1);
    await demander(page, 'plus simple');
    assert.deepStrictEqual(await reponses(page), [DOC]);
    assert.strictEqual(await page.evaluate(() => $('etat').textContent), await page.evaluate(() => t('erreur.section-absente')));
    assert.strictEqual(await page.inputValue('#saisie'), 'plus simple');
});

test('un corrigé s\'ajoute à la fin', async (t) => {
    const { page } = await viser(t, [{ contenu: '# Corrigé\n\n## Exercice 1\n\nC1', fin: 'stop' }], 'fin');
    await demander(page, 'Fais le corrigé');
    assert.deepStrictEqual(await reponses(page), [DOC, DOC + '\n\n# Corrigé\n\n## Exercice 1\n\nC1']);
    assert.strictEqual(await page.evaluate(() => conversation.at(-2).affiche), 'Fais le corrigé');
});

test('en ligne, une section coupée par son plafond est recollée puis remise à sa place', async (t) => {
    const { page, requetes } = await viser(t, [
        { contenu: '## Exercice 1 (4 points)\n\na\n\nb', fin: 'length' },
        { contenu: 'b\n\nc', fin: 'stop' }
    ], 0);
    await demander(page, 'plus long');
    assert.strictEqual(requetes.length, 3);
    assert.deepStrictEqual(await reponses(page), [DOC, DOC.replace('un', 'a\n\nb\n\nc')]);
});

test('un nouveau document et la Discussion ignorent la cible', async (t) => {
    const { page } = await lancer(t, [{ contenu: DOC, fin: 'stop' }, { contenu: 'Bonjour.', fin: 'stop' }]);
    await page.evaluate(() => { choisirOutil('projet'); cibleActuelle = 1; });
    await demander(page, 'Un devoir.');
    assert.deepStrictEqual(await reponses(page), [DOC]);
    await page.evaluate(() => { choisirOutil('discuter'); cibleActuelle = 1; });
    await demander(page, 'Bonjour');
    assert.deepStrictEqual(await reponses(page), ['Bonjour.']);
});

const SQUELETTE = DOC.replace('un', 'À remplir : dilution');

/**
 * Ouvre l'Imprimerie et reçoit un document.
 *
 * @param {Object} t - Contexte du test.
 * @param {string} contenu - Document rendu par Albert.
 * @param {Object[]} [suite] - Réponses suivantes.
 * @returns {Promise<Object>} Onglet ouvert.
 */
async function recevoir(t, contenu, suite = []) {
    const { page } = await lancer(t, [{ contenu: contenu, fin: 'stop' }, ...suite]);
    await page.evaluate(() => choisirOutil('projet'));
    await demander(page, 'Un devoir.');
    return page;
}

const liste = (page) => page.evaluate(() => ({
    visible: !$('choix-section').hidden,
    textes: [...$('cible').options].map(o => o.textContent),
    choisie: $('cible').value,
    cible: cibleActuelle
}));

test('la liste nomme les sections du document', async (t) => {
    const page = await recevoir(t, SQUELETTE + '\n\n# Corrigé\n\n## Exercice 1\n\nC1');
    const [tout, vide, fin] = await page.evaluate(() => [t('sections.tout'), t('sections.a-remplir', { nom: 'Exercice 1' }), t('sections.fin')]);
    assert.deepStrictEqual(await liste(page), { visible: true, textes: [tout, vide, 'Exercice 2', 'Corrigé - Exercice 1', fin], choisie: '', cible: null });
    await page.selectOption('#cible', '2');
    assert.strictEqual((await liste(page)).cible, 2);
    await page.selectOption('#cible', 'fin');
    assert.strictEqual((await liste(page)).cible, 'fin');
    await page.selectOption('#cible', '');
    assert.strictEqual((await liste(page)).cible, null);
    /* Discussion : pas de liste, et la cible ne suit pas. */
    await page.selectOption('#cible', '1');
    await page.evaluate(() => choisirOutil('discuter'));
    assert.strictEqual((await liste(page)).visible, false);
    assert.strictEqual((await liste(page)).cible, null);
});

test('la demande choisit sa section, sauf si elle l\'a été à la main', async (t) => {
    const page = await recevoir(t, DOC);
    await page.fill('#saisie', 'Exercice 2 : plus simple');
    assert.strictEqual((await liste(page)).choisie, '1');
    await page.fill('#saisie', 'Plus simple');
    assert.strictEqual((await liste(page)).cible, null);
    await page.fill('#saisie', 'Fais le corrigé');
    assert.strictEqual((await liste(page)).choisie, 'fin');
    await page.selectOption('#cible', '0');
    await page.fill('#saisie', 'Exercice 2 : plus simple');
    assert.strictEqual((await liste(page)).cible, 0);
});

test('toucher un titre choisit sa section, sans rien ajouter au document', async (t) => {
    const page = await recevoir(t, DOC);
    const avant = await page.evaluate(() => $('fil').innerHTML);
    await page.click('#fil h2 >> nth=1');
    assert.strictEqual((await liste(page)).choisie, '1');
    assert.strictEqual(await page.evaluate(() => $('fil').innerHTML), avant);
    /* Un titre dans une citation n'est pas une section : les rangs ne se suivent plus, rien n'est choisi. */
    const autre = await recevoir(t, '# T\n\n> ## Cité\n\n## A\n\na');
    await autre.click('#fil h2 >> nth=1');
    assert.strictEqual((await liste(autre)).cible, null);
});

test('la cible s\'efface après un succès et reste après un échec', async (t) => {
    const page = await recevoir(t, DOC, [
        { contenu: '## Exercice 1 (4 points)\n\nx', fin: 'stop' },
        { contenu: '## Exercice 2 (4 points)\n\nneuf', fin: 'stop' }
    ]);
    await page.selectOption('#cible', '1');
    await demander(page, 'plus simple');
    assert.deepStrictEqual(await reponses(page), [DOC]);
    assert.strictEqual((await liste(page)).choisie, '1');
    await demander(page, 'plus simple');
    assert.strictEqual((await reponses(page)).length, 2);
    assert.strictEqual((await liste(page)).choisie, '');
    /* Le choix à la main ne vaut que pour une demande : la suivante choisit de nouveau seule. */
    await page.fill('#saisie', 'Exercice 1 : plus court');
    assert.strictEqual((await liste(page)).choisie, '0');
    /* Ancienne version reprise : retour à tout le document. */
    assert.strictEqual((await liste(page)).cible, 0);
    await page.evaluate(() => $('liste-versions').querySelector('button').click());
    assert.strictEqual((await reponses(page)).at(-1), DOC);
    assert.strictEqual((await liste(page)).cible, null);
});

test('un document sans section n\'a pas de liste', async (t) => {
    const page = await recevoir(t, '# Note\n\nTexte');
    assert.strictEqual((await liste(page)).visible, false);
});

test('une ligne compte les sections à remplir et les points, en erreur si le total est faux', async (t) => {
    const squelette = '# T\n\n20 points\n\n## QCM (5 points)\n\nÀ remplir : 8 questions\n\n## Exercice 1 (14,5 points)\n\nÀ remplir : dilution';
    const page = await recevoir(t, squelette, [{ contenu: '## Exercice 1 (15 points)\n\nun', fin: 'stop' }, { contenu: '# Note\n\n## Contexte\n\nx', fin: 'stop' }]);
    const ligne = () => page.evaluate(() => ({ texte: $('etat-sections').hidden ? '' : $('etat-sections').textContent, erreur: $('etat-sections').classList.contains('erreur') }));
    await page.evaluate(() => { I18n.langue = 'fr'; afficherSections(); });
    assert.deepStrictEqual(await ligne(), { texte: '2 sections à remplir - 19,5 points sur 20', erreur: true });
    await page.selectOption('#cible', '1');
    await demander(page, 'un sirop');
    assert.deepStrictEqual(await ligne(), { texte: '1 section à remplir - 20 points sur 20', erreur: false });
    /* Ni points ni section vide : pas de ligne, mais la liste reste. */
    await demander(page, 'Plutôt une note');
    assert.deepStrictEqual(await ligne(), { texte: '', erreur: false });
    assert.strictEqual((await liste(page)).visible, true);
    await page.evaluate(() => choisirOutil('discuter'));
    assert.deepStrictEqual(await ligne(), { texte: '', erreur: false });
});
