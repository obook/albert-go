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
    await ouvert.page.evaluate((valeur) => { cible = valeur; }, visee);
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
    await page.evaluate(() => { choisirOutil('projet'); cible = 1; });
    await demander(page, 'Un devoir.');
    assert.deepStrictEqual(await reponses(page), [DOC]);
    await page.evaluate(() => { choisirOutil('discuter'); cible = 1; });
    await demander(page, 'Bonjour');
    assert.deepStrictEqual(await reponses(page), ['Bonjour.']);
});
