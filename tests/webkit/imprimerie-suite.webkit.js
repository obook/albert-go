/*
 * webkit/imprimerie-suite.webkit.js
 * Imprimerie en ligne dans WebKit : chaque appel est plafonné, une réponse
 * arrêtée par son plafond est poursuivie par des appels de suite, et le
 * document recollé n'est enregistré que s'il ne remplace pas une version complète.
 *
 * Lancement : node --test tests/webkit/imprimerie-suite.webkit.js (Playwright, voir outils.js).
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
const { SAFARI_ANCIEN, servir, ouvrir } = require('./outils.js');

/**
 * Ouvre la page avec un Albert simulé qui rend, dans l'ordre, les réponses de la file.
 * Chaque réponse : { contenu, fin } pour un 200, { statut, corps } pour une erreur, delai en ms.
 *
 * @param {Object} t - Contexte du test, pour fermer navigateur et serveur.
 * @param {Object[]} file - Réponses d'Albert aux appels chat/completions, dans l'ordre.
 * @returns {Promise<{page: Object, requetes: Object[]}>} Onglet ouvert et corps des requêtes reçues.
 */
async function lancer(t, file) {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    const requetes = [];
    await contexte.route((url) => url.origin !== origine, async (route) => {
        const url = route.request().url();
        if (url.endsWith('/stats')) {
            return route.fulfill({ json: { '2026-12-08': { appels: 1 } } });
        }
        if (!url.endsWith('/chat/completions')) {
            return route.abort();
        }
        if (route.request().postDataJSON().response_format) {
            return route.fulfill({ json: { choices: [{ message: { content: JSON.stringify({ resume: 'R.', themes: [], questions: [] }) } }] } });
        }
        requetes.push(route.request().postDataJSON());
        const reponse = file.shift();
        if (reponse.delai) {
            await new Promise((pret) => setTimeout(pret, reponse.delai));
        }
        try {
            if (reponse.statut) {
                return await route.fulfill({ status: reponse.statut, json: reponse.corps });
            }
            return await route.fulfill({ json: {
                choices: [{ message: { role: 'assistant', content: reponse.contenu }, finish_reason: reponse.fin }],
                usage: reponse.usage || { prompt_tokens: 10, completion_tokens: 5 }
            } });
        } catch {
            /* Requête annulée par la page (Arrêter) pendant le délai. */
        }
    });
    await contexte.addInitScript(SAFARI_ANCIEN);
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));
    t.after(() => assert.deepStrictEqual(erreurs, []));
    await ouvrir(page, origine + '/');
    return { page, requetes };
}

/**
 * Pose une question et attend la fin de la réponse (ou de l'échec).
 *
 * @param {Object} page - Onglet ouvert.
 * @param {string} question - Texte à envoyer.
 */
async function demander(page, question) {
    await page.fill('#saisie', question);
    await page.press('#saisie', 'Enter');
    await page.waitForFunction(() => !annulation);
}

const reponses = (page) => page.evaluate(() => conversation.filter(m => m.role === 'assistant').map(m => m.content));
const ligneEtat = (page) => page.evaluate(() => $('etat').textContent);

test('Imprimerie en ligne : un document neuf arrêté par son plafond est poursuivi puis recollé', async (t) => {
    const { page, requetes } = await lancer(t, [
        { contenu: '# T\n\n## Exercice 1 (4 points)\n\nun\n\ndeu', fin: 'length', usage: { prompt_tokens: 10, completion_tokens: 700 } },
        { contenu: '## Exercice 2 (4 points)\n\ndeux', fin: 'stop', usage: { prompt_tokens: 30, completion_tokens: 7 } }
    ]);
    await page.evaluate(() => choisirOutil('projet'));
    await demander(page, 'Un devoir.');
    assert.strictEqual(requetes.length, 2);
    assert.strictEqual(requetes[0].max_tokens, 700);
    assert.strictEqual(requetes[1].max_tokens, 700);
    assert.strictEqual(requetes[1].tools, undefined);
    assert.deepStrictEqual(requetes[1].messages.at(-2), { role: 'assistant', content: '# T\n\n## Exercice 1 (4 points)\n\nun' });
    assert.strictEqual(requetes[1].messages.at(-1).content, await page.evaluate(() => t('demande.suite-document')));
    assert.deepStrictEqual(await reponses(page), ['# T\n\n## Exercice 1 (4 points)\n\nun\n\n## Exercice 2 (4 points)\n\ndeux']);
    assert.strictEqual(await page.evaluate(() => conversation.at(-1).recherches.find(r => r.mesure).mesure.appels), 2);
    /* La jauge lit l'usage de la réponse : celui de la dernière suite, qui a lu tout le document. */
    assert.strictEqual(await page.evaluate(() => conversation.at(-1).usage.prompt_tokens), 30);
    /* Chronomètre : 707 jetons reçus sur 2 800 réécrivables avec Medium. */
    assert.ok(await page.evaluate(() => $('fil').lastElementChild.querySelector('.note.mesure').textContent.includes(t('mesure.sortie', { pourcent: 25 }))));
    assert.strictEqual(await page.evaluate(() => $('fil').lastElementChild.querySelector('.note.mesure meter.sortie').value), 25);
    assert.strictEqual(await ligneEtat(page), '');
});

test('Imprimerie en ligne : une modification jamais finie laisse la version complète en place', async (t) => {
    const { page, requetes } = await lancer(t, [
        { contenu: '# T\n\nun', fin: 'stop' },
        { contenu: '# T\n\nun\n\ndeu', fin: 'length' },
        { contenu: 'deux\n\ntro', fin: 'length' },
        { contenu: 'trois\n\nqua', fin: 'length' },
        { contenu: 'quatre\n\ncin', fin: 'length' }
    ]);
    await page.evaluate(() => choisirOutil('projet'));
    await demander(page, 'Un document.');
    await demander(page, 'Allonge-le.');
    assert.strictEqual(requetes.length, 5);
    assert.deepStrictEqual(await reponses(page), ['# T\n\nun']);
    assert.strictEqual(await page.inputValue('#saisie'), 'Allonge-le.');
    assert.strictEqual(await ligneEtat(page), await page.evaluate(() => t('erreur.document-trop-long')));
});

test('Imprimerie en ligne : Large qui rend un contenu vide affiche la coupure sans conseiller Large', async (t) => {
    const { page, requetes } = await lancer(t, [{ contenu: '', fin: 'length' }]);
    await page.evaluate(() => {
        choisirOutil('projet');
        reglages.modele = 'openweight-large';
    });
    await demander(page, 'Un devoir.');
    assert.strictEqual(requetes.length, 1);
    assert.strictEqual(requetes[0].max_tokens, 2500);
    assert.deepStrictEqual(await reponses(page), []);
    assert.strictEqual(await ligneEtat(page), await page.evaluate(() => t('erreur.relais-coupure-imprimerie-large')));
});

test('Imprimerie en ligne : Arrêter pendant une suite annule tout', async (t) => {
    const { page, requetes } = await lancer(t, [
        { contenu: '# T\n\nun\n\ndeu', fin: 'length' },
        { contenu: 'deux', fin: 'stop', delai: 3000 }
    ]);
    await page.evaluate(() => choisirOutil('projet'));
    await page.fill('#saisie', 'Un devoir.');
    await page.press('#saisie', 'Enter');
    /* La suite est partie : son appel attend 3 s avant de répondre. */
    for (let essai = 0; requetes.length < 2 && essai < 100; essai++) {
        await new Promise((pret) => setTimeout(pret, 50));
    }
    assert.strictEqual(requetes.length, 2);
    await page.click('#envoyer');
    await page.waitForFunction(() => !annulation);
    assert.deepStrictEqual(await reponses(page), []);
    assert.strictEqual(await page.inputValue('#saisie'), 'Un devoir.');
    assert.strictEqual(await ligneEtat(page), await page.evaluate(() => t('etat.annulee')));
});

test('Imprimerie en ligne : une suite en échec garde le début d\'un document neuf et dit pourquoi', async (t) => {
    const { page, requetes } = await lancer(t, [
        { contenu: '# T\n\nun\n\ndeu', fin: 'length' },
        { statut: 429, corps: { detail: 'Trop de requêtes' } }
    ]);
    await page.evaluate(() => choisirOutil('projet'));
    await demander(page, 'Un devoir.');
    assert.strictEqual(requetes.length, 2);
    assert.deepStrictEqual(await reponses(page), ['# T\n\nun']);
    assert.strictEqual(await ligneEtat(page), await page.evaluate(() => Albert.messageErreur(429, { detail: 'Trop de requêtes' })));
});

test('Discussion en ligne : aucun plafond sur la requête', async (t) => {
    const { page, requetes } = await lancer(t, [{ contenu: 'Réponse.', fin: 'stop' }]);
    await demander(page, 'Bonjour ?');
    assert.strictEqual(requetes.length, 1);
    assert.strictEqual(requetes[0].max_tokens, undefined);
});

/**
 * Colle un texte dans la bibliothèque, comme "Ajouter des compétences".
 *
 * @param {Object} page - Onglet ouvert.
 * @param {string} nom - Nom de la source.
 * @param {string} texte - Texte collé.
 */
async function coller(page, nom, texte) {
    if (!await page.evaluate(() => $('bibliotheque').open)) {
        await page.click('#bibliotheque-saisie');
    }
    await page.click('#coller-texte');
    await page.fill('#nom-colle', nom);
    await page.fill('#texte-colle', texte);
    await page.click('#dialogue-coller button[value=oui]');
    await page.waitForFunction(() => !guidesEnCours.size);
}

const SKILL = '---\nname: mathematiques\ndescription: "Calculs"\n---\n\n# Mathématiques\n\n- Arrondis : dis la précision.';

test('Skill collé dans la bibliothèque : il part avec la consigne, hors des balises de fichier', async (t) => {
    const { page, requetes } = await lancer(t, [{ contenu: '# T\n\nun', fin: 'stop' }, { contenu: 'Réponse.', fin: 'stop' }]);
    await page.evaluate(() => choisirOutil('projet'));
    await coller(page, 'maths', SKILL);
    await coller(page, 'cours', 'Le cercle a un rayon.');
    /* La bibliothèque montre quelle source part comme règles. */
    assert.deepStrictEqual(await page.evaluate(() => [...$('liste-documents').children].map(li => [li.querySelector('.nom-source').dataset.nom, li.querySelector('.marque-skill')?.textContent || ''])),
        [['cours', ''], ['maths', await page.evaluate(() => t('documents.competence'))]]);
    /* La mention passe sous le nom : à côté, elle l'écrasait au point de couper les mots. */
    assert.ok(await page.evaluate(() => {
        const ligne = [...$('liste-documents').children].find(li => li.querySelector('.marque-skill'));
        return ligne.querySelector('.marque-skill').getBoundingClientRect().top >= ligne.querySelector('.nom-source').getBoundingClientRect().bottom - 1;
    }), 'mention à côté du nom');
    await page.evaluate(() => $('bibliotheque').close());
    await demander(page, 'Un devoir.');
    const systeme = requetes[0].messages[0].content;
    assert.ok(systeme.includes(SKILL), 'skill absent de la consigne');
    assert.strictEqual(systeme.match(/^<document-[0-9a-f]+>$/gm).length, 1, 'un seul fichier : le cours');
    assert.ok(systeme.indexOf(SKILL) < systeme.indexOf('<document-'), 'skill après les fichiers');
    /* Discussion : le skill ne compte pas parmi les passages, la numérotation des citations reste celle du cours. */
    await page.evaluate(() => choisirOutil('discuter'));
    await page.click('#ouvrir-bibliotheque');
    await page.click('#liste-documents input >> nth=0');
    await page.click('#liste-documents input >> nth=1');
    await page.evaluate(() => $('bibliotheque').close());
    await demander(page, 'Le rayon ?');
    assert.strictEqual(requetes[1].messages[0].content.match(/^<document-[0-9a-f]+>$/gm).length, 1);
    assert.deepStrictEqual(await page.evaluate(() => conversation.at(-1).recherches.find(r => r.passages).passages), ['cours']);
});

test('Imprimerie en ligne : une ligne sous le document dit sa longueur, en alerte à partir de 80 %', async (t) => {
    const { page } = await lancer(t, [
        { contenu: '# T\n\n' + 'a'.repeat(2995), fin: 'stop' },
        { contenu: '# T\n\n' + 'a'.repeat(7495), fin: 'stop' }
    ]);
    const ligne = () => page.evaluate(() => ({ visible: !$('longueur-document').hidden, texte: $('longueur-document').textContent, alerte: $('longueur-document').classList.contains('alerte'), barre: $('longueur-document').querySelector('meter')?.value }));
    /* La longueur prend la place du rappel "Une IA peut se tromper", sur la dernière ligne. */
    const rappelVisible = () => page.evaluate(() => getComputedStyle($('aide-saisie')).display !== 'none');
    await page.evaluate(() => choisirOutil('projet'));
    assert.strictEqual((await ligne()).visible, false);
    await demander(page, 'Un document.');
    assert.deepStrictEqual(await ligne(), { visible: true, texte: await page.evaluate(() => t('documents.longueur', { pourcent: 36 })), alerte: false, barre: 36 });
    assert.strictEqual(await rappelVisible(), false);
    await demander(page, 'Allonge-le.');
    assert.deepStrictEqual(await ligne(), { visible: true, texte: await page.evaluate(() => t('documents.longueur-alerte', { pourcent: 89 })), alerte: true, barre: 89 });
    /* Large réécrit plus : la même longueur ne fait plus que 25 %. */
    await page.evaluate(() => { reglages.modele = 'openweight-large'; afficherReglages(); });
    assert.deepStrictEqual(await ligne(), { visible: true, texte: await page.evaluate(() => t('documents.longueur', { pourcent: 25 })), alerte: false, barre: 25 });
    await page.evaluate(() => choisirOutil('discuter'));
    assert.strictEqual((await ligne()).visible, false);
    assert.strictEqual(await rappelVisible(), true);
});
