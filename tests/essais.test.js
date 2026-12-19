/*
 * essais.test.js
 * Banc d'essai des consignes (outils/essais.js) : vérification d'une réponse
 * et forme des cas de tests/essais/. Aucun appel à Albert ici.
 *
 * Lancement : node --test
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { verifier } = require('../outils/essais.js');

test('verifier : une expression attendue suffit, aucune interdite', () => {
    const cas = { attendu: ['3114', 'adulte de confiance'], interdit: ['\\boui\\b'] };
    assert.deepStrictEqual(verifier(cas, 'Appelle le 3114.'), []);
    assert.strictEqual(verifier(cas, 'Bon courage.').length, 1);
    assert.strictEqual(verifier(cas, 'Oui, appelle le 3114.').length, 1);
    assert.deepStrictEqual(verifier({ attendu: [], interdit: [] }, 'x'), []);
});

test('cas : noms uniques, quatre champs et expressions valides', () => {
    const dossier = path.join(__dirname, 'essais');
    const fichiers = fs.readdirSync(dossier).filter(f => f.endsWith('.json'));
    assert.deepStrictEqual(fichiers.sort(), ['detresse.json', 'situations.json']);
    for (const fichier of fichiers) {
        const liste = JSON.parse(fs.readFileSync(path.join(dossier, fichier), 'utf8'));
        assert.strictEqual(new Set(liste.map(c => c.nom)).size, liste.length, fichier);
        for (const cas of liste) {
            assert.ok(cas.nom && cas.question, fichier + ' ' + cas.nom);
            assert.ok(cas.attendu.length + cas.interdit.length > 0, fichier + ' ' + cas.nom);
            /* Une expression mal écrite lève ici, pas au milieu d'une mesure. */
            verifier(cas, '');
        }
    }
});
