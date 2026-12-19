/*
 * i18n.test.js
 * Chaque langue a les clés et les {variables} du français.
 *
 * Lancement : node --test
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Septembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const I18n = require('../public/js/socle/i18n.js');

const FR = I18n.TEXTES.fr;
const variables = texte => (texte.match(/\{\w+\}/g) || []).sort();

for (const langue of I18n.LANGUES.filter(l => l !== 'fr')) {
    test(`${langue} : mêmes clés que le français`, () => {
        const textes = I18n.TEXTES[langue];
        assert.deepStrictEqual(Object.keys(FR).filter(c => !(c in textes)), [], 'clés manquantes');
        assert.deepStrictEqual(Object.keys(textes).filter(c => !(c in FR)), [], 'clés en trop');
    });

    test(`${langue} : mêmes {variables} que le français`, () => {
        const textes = I18n.TEXTES[langue];
        for (const cle of Object.keys(FR)) {
            assert.deepStrictEqual(variables(textes[cle] || ''), variables(FR[cle]), cle);
        }
    });
}

test('accorde : singulier ou pluriel selon le nombre et la langue', () => {
    const avant = I18n.langue;
    try {
        I18n.langue = 'fr';
        /* En français, 0 et 1 sont au singulier. */
        assert.strictEqual(I18n.accorde('contexte.echanges', 0, { n: 0 }), 'Contexte : 0 échange');
        assert.strictEqual(I18n.accorde('contexte.echanges', 1, { n: 1 }), 'Contexte : 1 échange');
        assert.strictEqual(I18n.accorde('contexte.echanges', 2, { n: 2 }), 'Contexte : 2 échanges');
        I18n.langue = 'en';
        assert.strictEqual(I18n.accorde('contexte.echanges', 0, { n: 0 }), 'Context: 0 exchanges');
        assert.strictEqual(I18n.accorde('contexte.echanges', 1, { n: 1 }), 'Context: 1 exchange');
    } finally {
        I18n.langue = avant;
    }
});

test('aucun pluriel entre parenthèses, et un singulier pour chaque texte accordé', () => {
    for (const langue of I18n.LANGUES) {
        const textes = I18n.TEXTES[langue];
        /* calcul.* décrit la syntaxe math.js au modèle : ses parenthèses sont des fonctions. */
        const fautifs = Object.keys(textes).filter(c => !c.startsWith('calcul.') && /\((s|es|e|n|en)\)/.test(textes[c]));
        assert.deepStrictEqual(fautifs, [], langue);
    }
    for (const cle of ['contexte.echanges', 'toast.memoire-pleine', 'calendrier.ecart', 'calendrier.decale',
        'calendrier.ecart-ouvres', 'calendrier.decale-ouvres', 'calendrier.decale-heures', 'compteur.mots', 'compteur.caracteres',
        'sections.vides', 'sections.points']) {
        assert.ok(FR[cle + '-un'], cle);
    }
});

test('heure : l\'heure seule, au format court de la langue', () => {
    const avant = I18n.langue;
    try {
        I18n.langue = 'fr';
        assert.strictEqual(I18n.heure(new Date(2026, 9, 5, 18, 41)), '18:41');
    } finally {
        I18n.langue = avant;
    }
});

test('accueil : chaque fichier d\'exemples a autant d\'exemples dans chaque langue', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const page = require('./page-complete.js').lirePageComplete();
    assert.match(page, /data-exemple="bienvenue\.exemple-formel" data-t="bienvenue\.formel"/);
    const dossier = path.join(__dirname, '../public/exemples');
    const compter = (langue, fichier) => fs.readFileSync(path.join(dossier, langue, fichier), 'utf8')
        .split(/\n\s*\n/).filter(v => v.trim()).length;
    for (const fichier of fs.readdirSync(path.join(dossier, 'fr'))) {
        for (const langue of I18n.LANGUES) {
            assert.strictEqual(compter(langue, fichier), compter('fr', fichier), langue + '/' + fichier);
        }
    }
    for (const langue of I18n.LANGUES) {
        assert.ok(I18n.TEXTES[langue]['bienvenue.formel'], langue);
    }
});

test('le relais n8n n\'apparaît que dans les textes de la version en ligne', () => {
    /* Textes propres à la version en ligne (cle.js, Albert.appels, Albert.texte). */
    const enLigne = /^(cle\.|info\.appels|toast\.relais-retabli$|erreur\.origine$)|-en-ligne$/;
    for (const langue of I18n.LANGUES) {
        const textes = I18n.TEXTES[langue];
        const fautifs = Object.keys(textes).filter(c => /incubat|inkubator|n8n/i.test(textes[c]) && !enLigne.test(c));
        assert.deepStrictEqual(fautifs, [], langue);
    }
});

test('chaque data-t de la page a son texte en français', () => {
    const page = require('./page-complete.js').lirePageComplete();
    /* Hors commentaires HTML, qui gardent les anciens textes retirés. */
    const cles = [...page.replace(/<!--[\s\S]*?-->/g, '').matchAll(/data-t="([^"]+)"/g)].map(m => m[1]);
    assert.deepStrictEqual(cles.filter(c => !(c in FR)), []);
});

test('document trop long : chaque message nomme la liste des sections comme la page l\'affiche', () => {
    for (const langue of I18n.LANGUES) {
        const textes = I18n.TEXTES[langue];
        const liste = '"' + textes['sections.changer'].replace(/\s*:$/, '') + '"';
        const fin = '"' + textes['sections.fin'].replace(/ \(.*$/, '') + '"';
        for (const cle of ['documents.longueur-alerte', 'etat.coupee-composition', 'erreur.relais-coupure-composition', 'erreur.document-trop-long']) {
            for (const message of [textes[cle], textes[cle + '-large']]) {
                assert.ok(message.includes(liste), langue + ' ' + cle);
                assert.ok(!cle.startsWith('etat.') || message.includes(fin), langue + ' ' + cle);
            }
        }
    }
});
