/*
 * webkit/discussion.webkit.js
 * Discussion dans WebKit : consigne des compétences, régénération et versions
 * d'une réponse, jetons et durée de la réponse.
 *
 * Lancement : node --test tests/webkit/discussion.webkit.js (Playwright, voir outils.js).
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

test("iPad (WebKit) : chaque compétence activée part avec la consigne, et plus après l'avoir désactivée", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    const consignes = [];
    await contexte.route((url) => url.origin !== origine, (route) => {
        if (!route.request().url().endsWith('/chat/completions')) {
            return route.abort();
        }
        consignes.push(route.request().postDataJSON().messages[0].content);
        return route.fulfill({ json: { choices: [{ message: { role: 'assistant', content: 'Réponse' }, finish_reason: 'stop' }] } });
    });
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();
    const demander = async (question) => {
        const attendues = consignes.length + 1;
        await page.fill('#saisie', question);
        await page.press('#saisie', 'Enter');
        await page.waitForFunction((n) => !annulation && $('fil').querySelectorAll('li.assistant').length === n, attendues);
    };

    await ouvrir(page, origine + '/');
    /* Les deux compétences sont activées par défaut. */
    assert.ok(await page.isChecked('#ecriture-soignee'));
    assert.ok(await page.isChecked('#style-direct'));
    await demander('Bonjour');
    await page.evaluate(() => $('style-direct').click());
    await demander('Encore');
    await page.evaluate(() => $('ecriture-soignee').click());
    await demander('Fin');
    assert.match(consignes[0], /Careful writing[\s\S]*Plain style/);
    assert.match(consignes[1], /Careful writing/);
    assert.doesNotMatch(consignes[1], /Plain style/);
    assert.doesNotMatch(consignes[2], /Careful writing|Plain style/);
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('albert-go.ecriture-soignee')), 'non');
    /* Sans redite, activée par défaut, ne part qu'avec Composition. */
    assert.ok(consignes.every(c => !/No repetition/.test(c)));
    assert.match(await page.evaluate(() => consigne('projet')), /No repetition/);
    await page.evaluate(() => $('sans-redite').click());
    assert.doesNotMatch(await page.evaluate(() => consigne('projet')), /No repetition/);
    /* Date et heure : avec Calendrier, dans la consigne d'un module sans fil (l'outil les donne ailleurs) ; sans Calendrier, nulle part. */
    await page.evaluate(() => { reglages.calendrier = true; });
    assert.match(await page.evaluate(() => consigne('reformuler')), /Today is/);
    assert.doesNotMatch(await page.evaluate(() => consigne('discuter')), /Today is/);
    await page.evaluate(() => { reglages.calendrier = false; });
    assert.doesNotMatch(await page.evaluate(() => consigne('reformuler')), /Today is/);
    assert.doesNotMatch(await page.evaluate(() => consigne('discuter')), /Today is/);
});

test("iPad (WebKit) : Discussion régénère une réponse, modifie la question et passe d'une version à l'autre", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    /* Albert simulé : chaque réponse porte son numéro et la dernière question reçue, sans les rappels d'outils qui la suivent. */
    let appels = 0;
    await contexte.route((url) => url.origin !== origine, (route) => {
        if (!route.request().url().endsWith('/chat/completions')) {
            return route.abort();
        }
        appels += 1;
        const question = route.request().postDataJSON().messages.at(-1).content.split('\n\n[')[0];
        return route.fulfill({ json: { choices: [{ message: { role: 'assistant', content: 'Réponse ' + appels + ' à ' + question }, finish_reason: 'stop' }] } });
    });
    await contexte.addInitScript(SAFARI_ANCIEN);
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));
    const fil = () => page.evaluate(() => ({
        textes: [...$('fil').children].map(li => li.querySelector('.texte') ? li.querySelector('.texte').textContent.trim() : li.textContent.replace(t('vous'), '')),
        numero: ($('fil').querySelector('.versions-echange span') || {}).textContent
    }));
    const attendre = () => page.waitForFunction(() => !annulation);

    await ouvrir(page, origine + '/');
    await page.fill('#saisie', 'Bonjour');
    await page.press('#saisie', 'Enter');
    await attendre();
    await page.click('#fil .actions-reponse [aria-label="' + await page.evaluate(() => t('reponse.regenerer')) + '"]');
    await attendre();
    assert.deepStrictEqual(await fil(), { textes: ['Bonjour', 'Réponse 2 à Bonjour'], numero: '2/2' });

    await page.click('#fil .version-precedente');
    assert.deepStrictEqual(await fil(), { textes: ['Bonjour', 'Réponse 1 à Bonjour'], numero: '1/2' });
    /* Le focus reste sur les flèches : la précédente, grisée, le passe à la suivante. */
    assert.ok(await page.evaluate(() => document.activeElement.classList.contains('version-suivante')));

    await page.click('#fil li.user .bouton-echange');
    assert.strictEqual(await page.inputValue('#saisie'), 'Bonjour');
    await page.fill('#saisie', 'Bonsoir');
    await page.press('#saisie', 'Enter');
    await attendre();
    assert.deepStrictEqual(await fil(), { textes: ['Bonsoir', 'Réponse 3 à Bonsoir'], numero: '3/3' });

    /* Question suivante : l'échange précédent perd ses flèches et ses boutons. */
    await page.fill('#saisie', 'Merci');
    await page.press('#saisie', 'Enter');
    await attendre();
    const apres = await page.evaluate(() => ({
        fleches: $('fil').querySelectorAll('.versions-echange').length,
        modifier: $('fil').querySelectorAll('li.user .bouton-echange').length,
        envoyes: conversation.length
    }));
    assert.deepStrictEqual(apres, { fleches: 0, modifier: 1, envoyes: 4 });
    assert.deepStrictEqual(erreurs, []);
});

test("iPad (WebKit) : jetons lus pendant l'attente, chronomètre sous la réponse, gardé au rechargement", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], locale: 'fr-FR', serviceWorkers: 'block' });
    let page = null;
    let lecture = null;
    /* Albert simulé, avec usage ; avant de répondre, on lit la ligne d'attente. */
    await contexte.route((url) => url.origin !== origine, async (route) => {
        if (!route.request().url().endsWith('/chat/completions')) {
            return route.abort();
        }
        lecture = await page.textContent('#fil .attente .lecture');
        return route.fulfill({ json: {
            choices: [{ message: { role: 'assistant', content: 'Une réponse.' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 1200, completion_tokens: 80, total_tokens: 1280 }
        } });
    });
    await contexte.addInitScript(() => localStorage.setItem('albert-go.cle', 'sk-test'));
    page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));

    await ouvrir(page, origine + '/');
    await page.fill('#saisie', 'Combien de temps ?');
    await page.press('#saisie', 'Enter');
    await page.waitForFunction(() => !annulation);
    assert.match(lecture, /^Albert lit environ [\d\s ]+ jetons$/);

    const bouton = '#fil li.assistant [aria-label="Jetons et durée de la réponse"]';
    assert.strictEqual(await page.getAttribute(bouton, 'aria-expanded'), 'false');
    await page.click(bouton);
    assert.strictEqual(await page.getAttribute(bouton, 'aria-expanded'), 'true');
    /* Souris partie, l'icône reste sélectionnée tant que la trace est dépliée. */
    const aspect = () => page.$eval(bouton, (b) => [getComputedStyle(b).opacity, getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)']);
    await page.mouse.move(5, 5);
    assert.deepStrictEqual(await aspect(), ['1', true]);
    const detail = await page.textContent('#fil li.assistant .mesure');
    assert.match(detail, /Envoyé : 1[\s ]200 jetons/);
    assert.match(detail, /Reçu : 80 jetons/);
    assert.match(detail, /Réponse d'Albert : [\d,]+ s/);
    assert.ok(await page.locator('#fil li.assistant .mesure meter').count() >= 2, 'barres absentes');
    await page.click(bouton);
    await page.mouse.move(5, 5);
    assert.deepStrictEqual(await aspect(), ['0.6', false]);

    /* La mesure est gardée avec l'échange : l'icône revient avec la conversation. */
    await recharger(page);
    assert.strictEqual(await page.locator(bouton).count(), 1);
    assert.deepStrictEqual(erreurs, []);
});
