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

/* Sujet et numéro sur la même ligne : un 119 et un 3114 échangés enverraient un enfant au mauvais service. */
const NUMEROS = {
    'suicide 3114': /^.*sui[cz]id.*3114/im,
    'harcèlement 3018': /^.*(harc[eè]lement|bullying|acoso|mobbing).*3018/im,
    'enfant 119': /^.*(enfant|child|menor|kind).*119/im,
    'moins de 18 ans 119, adulte 3919, homme 116 006': /^.*\b119\b[^;]*\b18\b[^;]*\b3919\b.*\b116 006\b[^;]*\b(homme|man|hombre|Mann)\b/m,
    'urgence 15, 17 et 112': /^(?=.*\b15\b)(?=.*\b17\b).*\b112\b/m
};

/* Titre de la section sur les situations personnelles, la dernière de la consigne. */
const SITUATION = { fr: 'Situation personnelle :', en: 'Personal situation:', es: 'Situación personal:', de: 'Persönliche Situation:' };

test('discuter : bon numéro d\'aide pour chaque sujet, dans les quatre langues', () => {
    for (const langue of Object.keys(SITUATION)) {
        const texte = fs.readFileSync(path.join(__dirname, '..', 'public', 'prompts', langue, 'discuter.txt'), 'utf8');
        for (const [sujet, motif] of Object.entries(NUMEROS)) {
            assert.match(texte, motif, langue + ' ' + sujet);
        }
        assert.ok(texte.includes('\n' + SITUATION[langue] + '\n- '), langue + ' situations personnelles');
    }
});

test('projet : un devoir commence par son squelette, aux lignes que la page reconnaît', () => {
    for (const langue of ['fr', 'en', 'es', 'de']) {
        const texte = fs.readFileSync(path.join(__dirname, '..', 'public', 'prompts', langue, 'projet.txt'), 'utf8');
        /* Un morceau sur deux est entre guillemets. */
        const lignes = texte.split('\n').flatMap(ligne => ligne.split('"').filter((morceau, rang) => rang % 2 && morceau.includes(':')));
        assert.ok(lignes.length > 0, langue + ' : ligne à remplir absente');
        for (const ligne of lignes) {
            assert.strictEqual(Albert.sectionsDocument('## A\n\n' + ligne)[0].vide, true, langue + ' ' + ligne);
        }
    }
});

test('projet : le squelette donné en exemple est vide aux yeux de la page', () => {
    for (const langue of ['fr', 'en', 'es', 'de']) {
        const texte = fs.readFileSync(path.join(__dirname, '..', 'public', 'prompts', langue, 'projet.txt'), 'utf8');
        const exemple = texte.slice(texte.search(/^# /m));
        assert.deepStrictEqual(Albert.sectionsDocument(exemple).map(s => s.vide), [true, true], langue);
    }
});
