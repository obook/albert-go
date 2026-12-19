/*
 * prompts.test.js
 * Chaque consigne nommée dans Albert.OUTILS existe dans chaque langue.
 *
 * Lancement : node --test
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Octobre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
require('../public/js/socle/i18n.js');
const Albert = require('../public/js/albert.js');

test('consignes : un fichier par langue pour chaque consigne, revue et complément', () => {
    const manquants = [];
    for (const langue of ['fr', 'en', 'es', 'de']) {
        for (const outil of Object.values(Albert.OUTILS)) {
            /* Compétences de la carte du même nom, ajoutées à toute consigne. */
            for (const fichier of [outil.consigne, outil.revue, outil.complement, 'ecriture-soignee.txt', 'style-direct.txt', 'sans-redite.txt'].filter(Boolean)) {
                const chemin = path.join(__dirname, '..', 'public', 'prompts', langue, fichier);
                if (!fs.existsSync(chemin) || !fs.readFileSync(chemin, 'utf8').trim()) {
                    manquants.push(langue + '/' + fichier);
                }
            }
        }
    }
    assert.deepStrictEqual(manquants, []);
});

test('discuter : numéros d\'aide dans les quatre langues', () => {
    for (const langue of ['fr', 'en', 'es', 'de']) {
        const texte = fs.readFileSync(path.join(__dirname, '..', 'public', 'prompts', langue, 'discuter.txt'), 'utf8');
        for (const numero of ['3114', '3018', '119', '112']) {
            assert.ok(texte.includes(numero), langue + ' ' + numero);
        }
    }
});
