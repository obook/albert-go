/*
 * webkit/interface.webkit.js
 * Interface dans WebKit : menu du grand écran, "Effacer la clé et quitter"
 * dans Réglages, synthèse vocale en ligne dans la carte Outils.
 *
 * Lancement : node --test tests/webkit/interface.webkit.js (Playwright, voir outils.js).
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
const { servir, ouvrir, recharger, lancer, demander } = require('./outils.js');

test("Grand écran (WebKit) : le menu s'ouvre au lancement et reste ouvert après un clic au centre", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    await contexte.route((url) => url.origin !== origine, (route) => route.abort());
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));

    await ouvrir(page, origine + '/');
    assert.ok(await page.evaluate(() => $('menu').open), 'menu fermé au lancement');
    await page.click('#principal', { position: { x: 400, y: 300 } });
    assert.ok(await page.evaluate(() => $('menu').open), 'menu replié par un clic au centre');
    /* La bibliothèque en colonne non plus. */
    await page.click('#ouvrir-bibliotheque');
    await page.click('#principal', { position: { x: 400, y: 300 } });
    assert.ok(await page.evaluate(() => $('bibliotheque').open && !$('bibliotheque').matches(':modal')),
        'bibliothèque repliée par un clic au centre');
    /* Ni un clic dans le vide sous son contenu, que le dialog reçoit si le contenu n'en prend pas toute la hauteur. */
    await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)));
    const colonne = await page.locator('#bibliotheque').boundingBox();
    await page.mouse.click(colonne.x + colonne.width / 2, colonne.y + colonne.height - 40);
    assert.ok(await page.evaluate(() => $('bibliotheque').open), 'bibliothèque repliée par un clic dans son vide');
    /* Ouverte, le bouton de l'en-tête s'efface : sa flèche la replie. */
    assert.ok(!await page.isVisible('#ouvrir-bibliotheque'), 'bouton de l\'en-tête visible sur la colonne ouverte');
    await page.click('.fermer-bibliotheque');
    /* Seul son bouton le replie : ni une nouvelle discussion, ni un module, ni Composition, ni Réglages. */
    for (const choix of ['#nouvelle', '#nouveau-projet', '[data-outil="discuter"]', '#ouvrir-reglages']) {
        /* Clic par script : le groupe des modules reste masqué tant qu'il n'y en a qu'un. */
        assert.ok(await page.evaluate((choix) => {
            const bouton = document.querySelector(choix);
            if (bouton) {
                bouton.click();
            }
            return !!bouton;
        }, choix), 'bouton absent : ' + choix);
        assert.ok(await page.evaluate(() => $('menu').open), 'menu replié par ' + choix);
        await page.evaluate(() => $('reglages').open && $('reglages').close());
    }
    /* Ouvert, son bouton montre une flèche vers la gauche ; replié, l'icône du volet. */
    assert.ok(await page.isVisible('#ouvrir-menu .icone-replier') && !await page.isVisible('#ouvrir-menu .icone-volet'), 'pas de flèche sur le menu ouvert');
    await page.click('#ouvrir-menu');
    assert.ok(!await page.evaluate(() => $('menu').open), 'menu non replié par son bouton');
    assert.ok(await page.isVisible('#ouvrir-menu .icone-volet') && !await page.isVisible('#ouvrir-menu .icone-replier'), 'pas d\'icône du volet sur le menu replié');
    await page.click('#ouvrir-menu');

    /* Bibliothèque en colonne (80rem) : sa flèche vers la droite la replie et s'en souvient. */
    await page.click('#ouvrir-bibliotheque');
    assert.ok(await page.evaluate(() => $('bibliotheque').open && !$('bibliotheque').matches(':modal')), 'bibliothèque pas en colonne');
    await page.click('.fermer-bibliotheque');
    assert.ok(!await page.evaluate(() => $('bibliotheque').open), 'bibliothèque non repliée par sa flèche');
    assert.strictEqual(await page.evaluate(() => lire('bibliotheque-volet', null)), null);
    await recharger(page);
    assert.ok(await page.evaluate(() => $('menu').open), 'menu fermé au rechargement');
    assert.deepStrictEqual(erreurs, []);
});

test("iPad (WebKit) : 'Effacer la clé et quitter' est dans Réglages, Application", async (t) => {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block' });
    await contexte.route((url) => url.origin !== origine, (route) => route.abort());
    await contexte.addInitScript(() => {
        /* Clé conservée, le réglage par défaut : elle est dans localStorage. */
        if (!sessionStorage.getItem('deja')) {
            sessionStorage.setItem('deja', '1');
            localStorage.setItem('albert-go.cle', 'sk-test');
        }
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));

    await ouvrir(page, origine + '/');
    assert.strictEqual(await page.locator('#menu #changer-cle').count(), 0, 'bouton encore dans le menu');
    await page.evaluate(() => $('ouvrir-reglages').click());
    await page.click('#reglages details:has(#changer-cle) > summary');
    await page.click('#changer-cle');
    await page.click('#confirmer-cle button[value=oui]');
    /* L'événement close de la confirmation arrive après le clic. */
    await page.waitForFunction(() => !$('reglages').open);
    assert.strictEqual(await page.evaluate(() => Albert.cle), null);
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('albert-go.cle')), null);
    assert.deepStrictEqual(erreurs, []);
});

test("iPad (WebKit) : 'Autoriser la synthèse vocale en ligne' est dans Outils, sous les moteurs", async (t) => {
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
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));

    await ouvrir(page, origine + '/');
    assert.ok(await page.evaluate(() => $('choix-moteur').compareDocumentPosition($('voix-en-ligne')) & Node.DOCUMENT_POSITION_FOLLOWING),
        'voix pas sous les moteurs');
    await page.evaluate(() => $('ouvrir-reglages').click());
    await page.click('#reglages details:has(#voix-en-ligne) > summary');
    await page.click('label:has(#voix-en-ligne)');
    assert.strictEqual(await page.evaluate(() => lire('voix-en-ligne', 'non')), 'oui');
    /* Réglages conseillés de la carte Outils : Internet désactivé, Wikipédia seul, voix de l'appareil seules. */
    await page.click('#outils-conseilles');
    assert.ok(!await page.evaluate(() => $('voix-en-ligne').checked), 'interrupteur resté coché');
    assert.strictEqual(await page.evaluate(() => lire('voix-en-ligne', 'non')), 'non');
    assert.deepStrictEqual(await page.evaluate(() => [lire('recherche', null), lire('fournisseurs', null)]), ['non', 'wikipedia']);
    assert.ok(!await page.evaluate(() => $('recherche-reglage').checked), 'Internet resté activé');
    assert.deepStrictEqual(await page.evaluate(() => [...$('moteurs').querySelectorAll('input:checked')].map(c => c.value)), ['wikipedia']);
    assert.deepStrictEqual(erreurs, []);
});

test("iPad (WebKit) : Discussion déplie son historique, comme Composition ses documents", async (t) => {
    const { page } = await lancer(t, [{ contenu: 'Bonjour.', fin: 'stop' }]);
    /* Titre plus long que le volet : il se coupe, il n'élargit pas la liste. */
    await demander(page, 'Ma question sur une sortie au musée avec deux classes de quatrième');
    await page.click('#ouvrir-menu');
    const summary = '#menu-historique > summary';
    /* Repliée, la section cache aussi Nouvelle discussion ; dépliée, ce bouton est au-dessus de l'historique. */
    assert.strictEqual(await page.isVisible('#liste-historique') || await page.isVisible('#nouvelle'), false);
    await page.click(summary);
    assert.ok((await page.locator('#nouvelle').boundingBox()).y < (await page.locator('#liste-historique').boundingBox()).y);
    assert.ok(await page.isVisible('#liste-historique >> text=Ma question'));
    assert.ok(await page.evaluate(() => $('menu').open), 'menu fermé en dépliant la liste');
    assert.strictEqual(await page.getAttribute(summary, 'aria-current'), 'true');
    await page.click(summary);
    assert.strictEqual(await page.isVisible('#liste-historique'), false);

    /* Une seule liste ouverte à la fois, et Discussion ramène à la discussion laissée. */
    const ouvertes = () => page.evaluate(() => [$('menu-historique').open, $('menu-projets').open]);
    await page.click(summary);
    await page.click('#menu-projets > summary');
    assert.deepStrictEqual(await ouvertes(), [false, true]);
    assert.strictEqual(await page.evaluate(() => outilActuel), 'projet');
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#menu summary[aria-current]')].map(s => s.dataset.outil)), ['projet']);
    await page.click(summary);
    assert.deepStrictEqual(await ouvertes(), [true, false]);
    assert.deepStrictEqual(await page.evaluate(() => [outilActuel, conversation.length]), ['discuter', 2]);

    await page.click('#loupe-historique');
    /* Rien ne déborde du volet, et les trois points suppriment la discussion. */
    const depasse = await page.evaluate(() => {
        const droite = document.querySelector('.volet-contenu').getBoundingClientRect().right;
        return [...document.querySelectorAll('#recherche-historique, #loupe-historique, #liste-historique .supprimer-conversation')].filter(e => e.getBoundingClientRect().right > droite).length;
    });
    assert.strictEqual(depasse, 0, 'liste plus large que le volet');
    await page.click('#liste-historique .supprimer-conversation');
    await page.click('#confirmer-suppression button[value=oui]');
    /* La boîte supprime à son événement close, après le clic. */
    await page.waitForFunction(() => !$('liste-historique').children.length);
    /* Plus rien à chercher : ni loupe ni champ. */
    assert.strictEqual(await page.isVisible('#loupe-historique') || await page.isVisible('#recherche-historique'), false);
    assert.ok(await page.evaluate(() => $('menu').open), 'menu fermé par la suppression');
    await page.click('#nouvelle');
    assert.deepStrictEqual(await page.evaluate(() => [conversation.length, $('menu').open]), [0, false]);
});

test("iPad (WebKit) : la recherche de Composition filtre les documents", async (t) => {
    const { page } = await lancer(t, [{ contenu: '# Salon', fin: 'stop' }, { contenu: '# Volcans', fin: 'stop' }]);
    await page.evaluate(() => choisirOutil('projet'));
    /* Aucun document : ni loupe, ni champ, ni message. */
    await page.click('#ouvrir-menu');
    await page.click('#menu-projets > summary');
    assert.strictEqual(await page.isVisible('#loupe-projets') || await page.isVisible('#recherche-projets') || await page.isVisible('#projets-vide'), false);
    await page.click('#nouveau-projet');
    await demander(page, 'Compte rendu du salon');
    await page.evaluate(() => $('nouveau-projet').click());
    await demander(page, 'Exposé');
    await page.click('#ouvrir-menu');
    const titres = () => page.locator('#liste-projets .titre-conversation').allTextContents();
    assert.deepStrictEqual(await titres(), ['Exposé', 'Compte rendu du salon']);
    /* Champ caché jusqu'à un appui sur la loupe, qui garde le menu ouvert et place le curseur. */
    const etat = () => page.evaluate(() => [$('menu').open, !$('recherche-projets').hidden, $('loupe-projets').getAttribute('aria-expanded'), document.activeElement.id]);
    assert.strictEqual(await page.isVisible('#recherche-projets'), false);
    await page.click('#loupe-projets');
    assert.deepStrictEqual(await etat(), [true, true, 'true', 'recherche-projets']);
    await page.fill('#recherche-projets', 'SALON');
    assert.deepStrictEqual(await titres(), ['Compte rendu du salon']);
    await page.fill('#recherche-projets', 'introuvable');
    assert.strictEqual(await page.textContent('#projets-vide'), await page.evaluate(() => t('projets.aucun')));
    /* Échap ferme la recherche, pas le menu, et rend la liste entière ; la loupe fait de même. */
    await page.press('#recherche-projets', 'Escape');
    assert.deepStrictEqual(await etat(), [true, false, 'false', 'loupe-projets']);
    assert.strictEqual((await titres()).length, 2);
    await page.click('#loupe-projets');
    await page.fill('#recherche-projets', 'SALON');
    await page.click('#loupe-projets');
    assert.deepStrictEqual([await page.isVisible('#recherche-projets'), (await titres()).length], [false, 2]);
    /* Menu rouvert : la recherche est fermée et vidée. */
    await page.click('#loupe-projets');
    await page.fill('#recherche-projets', 'SALON');
    await page.click('.fermer-menu');
    await page.click('#ouvrir-menu');
    assert.deepStrictEqual([await page.isVisible('#recherche-projets'), (await titres()).length], [false, 2]);
});

test("iPad (WebKit) : la discussion ou le document ouvert est marqué dans sa liste", async (t) => {
    const { page } = await lancer(t, [{ contenu: 'Oui.', fin: 'stop' }, { contenu: '# Salon', fin: 'stop' }, { contenu: '# Volcans', fin: 'stop' }]);
    const marques = () => page.evaluate(() => [...document.querySelectorAll('.liste-historique [aria-current]')].map(b => b.textContent));
    await demander(page, 'Une question');
    assert.deepStrictEqual(await marques(), ['Une question']);
    await page.evaluate(() => choisirOutil('projet'));
    /* Document neuf, pas encore enregistré : rien n'est marqué. */
    assert.deepStrictEqual(await marques(), []);
    await demander(page, 'Compte rendu du salon');
    await page.evaluate(() => $('nouveau-projet').click());
    await demander(page, 'Exposé');
    assert.deepStrictEqual(await marques(), ['Exposé']);
    await page.click('#ouvrir-menu');
    await page.click('#menu-projets > summary');
    await page.click('#liste-projets >> text=Compte rendu du salon');
    assert.deepStrictEqual(await marques(), ['Compte rendu du salon']);
    /* La recherche refait la liste : la marque reste. */
    await page.click('#ouvrir-menu');
    await page.click('#loupe-projets');
    await page.fill('#recherche-projets', 'salon');
    assert.deepStrictEqual(await marques(), ['Compte rendu du salon']);
});

test("iPad (WebKit) : Empreinte montre l'eau, seulement si Albert donne l'énergie", async (t) => {
    const { page } = await lancer(t, [
        { contenu: 'Un.', fin: 'stop' },
        { contenu: 'Deux.', fin: 'stop', usage: { prompt_tokens: 10, completion_tokens: 5, impacts: { kWh: 0.004, kgCO2eq: 0.0002 } } }
    ]);
    const eau = () => page.evaluate(() => { $('ouvrir-empreinte').click(); const vue = $('empreinte-eau').checkVisibility(); $('empreinte').close(); return vue ? $('empreinte-eau').textContent : null; });
    await demander(page, 'Bonjour');
    assert.strictEqual(await eau(), null);
    await demander(page, 'Encore');
    assert.match(await eau(), /^21\smL /);
});

test("iPad (WebKit) : une boîte de texte s'ouvre sur son titre, pas défilée jusqu'à un bouton", async (t) => {
    const { page } = await lancer(t, []);
    for (const boite of ['aide', 'guide', 'empreinte', 'obtenir']) {
        /* Le focus est vérifié, pas le défilement : ce WebKit ne défile pas jusqu'au bouton, Chrome si. */
        assert.strictEqual(await page.evaluate((boite) => {
            $(boite).showModal();
            const focus = document.activeElement.id;
            $(boite).close();
            return focus;
        }, boite), 'titre-' + boite);
    }
});
