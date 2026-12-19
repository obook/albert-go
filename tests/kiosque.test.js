/*
 * kiosque.test.js
 * Réglages du prof recopiés chez les élèves (public/js/kiosque/kiosque.js).
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Octobre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { reglagesProf, reglagesAppliques, reglagesChanges, valeurStockee, adresseDeSortie, heureDeFin } = require('../public/js/kiosque/kiosque.js');

test('reglagesProf : seulement les réglages partagés', () => {
    const r = { modele: 'm', temperature: 0.2, topK: 40, echanges: 11, recherche: true, calcul: true, tableur: true,
        tirage: false, calendrier: true, compteur: true, ecritureSoignee: false, styleDirect: true, sansRedite: true, fournisseurs: ['wikipedia'], nom: 'Mythos', voixEnLigne: true, cleRecherche: 'x' };
    assert.deepStrictEqual(Object.keys(reglagesProf(r)).sort(),
        ['calcul', 'calendrier', 'compteur', 'echanges', 'ecritureSoignee', 'fournisseurs', 'modele', 'nom', 'recherche', 'sansRedite', 'styleDirect', 'tableur', 'temperature', 'tirage', 'topK']);
});

test('reglagesAppliques : moteurs inconnus retirés, réglages absents ignorés', () => {
    assert.deepStrictEqual(reglagesAppliques({ temperature: 0.7, fournisseurs: ['wikipedia', 'inconnu'], session: 12 }, ['wikipedia', 'hal']),
        [['temperature', 0.7], ['fournisseurs', ['wikipedia']]]);
});

/* L'élève suit le prof pendant la session, sans perdre ses propres choix. */
test('reglagesChanges : tout à l\'arrivée, ensuite ce que le prof a changé', () => {
    const prof = { session: 1, calcul: false, temperature: 0.7, fournisseurs: ['hal'] };
    assert.deepStrictEqual(reglagesChanges(prof, null), prof);
    assert.deepStrictEqual(reglagesChanges(prof, { ...prof, session: 0 }), prof);
    assert.deepStrictEqual(reglagesChanges(prof, { ...prof }), {});
    assert.deepStrictEqual(reglagesChanges({ ...prof, calcul: true, fournisseurs: ['hal', 'wikipedia'] }, prof),
        { calcul: true, fournisseurs: ['hal', 'wikipedia'] });
});

test('valeurStockee : comme stockage.js les écrit', () => {
    assert.strictEqual(valeurStockee(true), 'oui');
    assert.strictEqual(valeurStockee(false), 'non');
    assert.strictEqual(valeurStockee(['a', 'b']), 'a,b');
    assert.strictEqual(valeurStockee(0.2), '0.2');
});

/* L'invité qui quittait la session tombait sur le formulaire du prof (16/10/2026). */
test('adresseDeSortie : l\'invité lit un message, le prof retrouve son formulaire', () => {
    assert.strictEqual(adresseDeSortie({ role: 'eleve' }), '/kiosque?quittee');
    assert.strictEqual(adresseDeSortie({ role: 'enseignant' }), '/kiosque');
    assert.strictEqual(adresseDeSortie({ role: 'eleve' }, true), '/kiosque?terminee');
    assert.strictEqual(adresseDeSortie({ role: 'enseignant' }, true), '/kiosque?erreur=terminee');
});

test('heureDeFin : heure de ce poste, à la minute la plus proche', () => {
    assert.strictEqual(heureDeFin(7200, new Date(2026, 10, 27, 13, 30, 0)), '15:30');
    /* Le sondage arrive un peu après l'ouverture : 15:29:58 reste 15:30. */
    assert.strictEqual(heureDeFin(7198, new Date(2026, 10, 27, 13, 30, 0)), '15:30');
    assert.strictEqual(heureDeFin(600, new Date(2026, 10, 27, 8, 55, 20)), '09:05');
    assert.strictEqual(heureDeFin(3600, new Date(2026, 10, 27, 23, 30, 0)), '00:30');
});
