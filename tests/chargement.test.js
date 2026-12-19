/*
 * chargement.test.js
 * Tests de public/js/socle/chargement.js : ses deux listes suivent les fichiers.
 * Le script travaille sur la page dès son chargement : on lit ses listes dans le texte.
 *
 * Lancement : node --test
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Novembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { lirePageComplete } = require('./page-complete.js');

const PUBLIC = path.join(__dirname, '..', 'public');
const SOURCE = fs.readFileSync(path.join(PUBLIC, 'js', 'socle', 'chargement.js'), 'utf8');

/**
 * Lit une liste de chaînes du script, par exemple const MORCEAUX = [...].
 *
 * @param {string} nom - Nom de la constante.
 * @returns {string[]} Les chaînes de la liste.
 */
function liste(nom) {
    const bloc = SOURCE.match(new RegExp('const ' + nom + ' = \\[([^\\]]*)\\]'))[1];
    return [...bloc.matchAll(/'([^']+)'/g)].map((trouve) => trouve[1]);
}

/**
 * Noms des morceaux présents dans pages/, sans l'extension.
 *
 * @param {string} dossier - Dossier à parcourir.
 * @returns {string[]} Noms comme "reglages/ia".
 */
function morceauxPresents(dossier) {
    const noms = [];
    for (const entree of fs.readdirSync(dossier, { withFileTypes: true })) {
        const chemin = path.join(dossier, entree.name);
        if (entree.isDirectory()) {
            noms.push(...morceauxPresents(chemin));
        } else if (entree.name.endsWith('.html')) {
            noms.push(path.relative(path.join(PUBLIC, 'pages'), chemin).replace(/\.html$/, '').split(path.sep).join('/'));
        }
    }
    return noms;
}

test('chargement : MORCEAUX liste chaque fichier de pages/, et lui seul', () => {
    assert.deepStrictEqual(liste('MORCEAUX').slice().sort(), morceauxPresents(path.join(PUBLIC, 'pages')).sort());
});

test('chargement : chaque emplacement data-page a son morceau dans MORCEAUX', () => {
    const emplacements = [...lirePageComplete().matchAll(/data-page="([^"]+)"/g)].map((trouve) => trouve[1]);
    assert.ok(emplacements.length > 0, 'aucun emplacement');
    const manquants = emplacements.filter((nom) => !liste('MORCEAUX').includes(nom));
    assert.deepStrictEqual(manquants, []);
});

test('chargement : chaque script de SCRIPTS existe', () => {
    const absents = liste('SCRIPTS').filter((chemin) => !fs.existsSync(path.join(PUBLIC, chemin)));
    assert.deepStrictEqual(absents, []);
});

/* Les scripts partagent leurs fonctions : la seconde du même nom remplace la première sans erreur. */
test('chargement : aucune fonction globale déclarée par deux scripts', () => {
    const noms = liste('SCRIPTS').filter((chemin) => chemin.startsWith('js/')).flatMap((chemin) =>
        [...fs.readFileSync(path.join(PUBLIC, chemin), 'utf8').matchAll(/^(?:async )?function (\w+)/gm)].map((trouve) => trouve[1]));
    assert.ok(noms.length > 0, 'aucune fonction');
    assert.deepStrictEqual(noms.filter((nom, rang) => noms.indexOf(nom) !== rang), []);
});

/**
 * Fichiers .js d'un dossier et de ses sous-dossiers, en chemins depuis public/.
 *
 * @param {string} dossier - Dossier à parcourir.
 * @returns {string[]} Chemins comme "js/tools/calcul/calcul.js".
 */
function scriptsPresents(dossier) {
    const chemins = [];
    for (const entree of fs.readdirSync(dossier, { withFileTypes: true })) {
        const chemin = path.join(dossier, entree.name);
        if (entree.isDirectory()) {
            chemins.push(...scriptsPresents(chemin));
        } else if (entree.name.endsWith('.js')) {
            chemins.push(path.relative(PUBLIC, chemin).split(path.sep).join('/'));
        }
    }
    return chemins;
}

test('chargement : chaque fichier de public/js est chargé quelque part', () => {
    /* Balises <script> des deux pages, sans le ?v= de version. */
    const balises = ['index.html', 'kiosque.html'].flatMap((page) => {
        const texte = fs.readFileSync(path.join(PUBLIC, page), 'utf8');
        return [...texte.matchAll(/<script src="([^"?]+)/g)].map((trouve) => trouve[1]);
    });
    /* Workers : leur adresse est écrite dans le script qui les lance (WORKER: '...'). */
    const workers = scriptsPresents(path.join(PUBLIC, 'js')).flatMap((chemin) => {
        const texte = fs.readFileSync(path.join(PUBLIC, chemin), 'utf8');
        return [...texte.matchAll(/WORKER: '([^']+)'/g)].map((trouve) => trouve[1]);
    });
    const charges = new Set([...liste('SCRIPTS'), ...balises, ...workers]);
    const oublies = scriptsPresents(path.join(PUBLIC, 'js')).filter((chemin) => !charges.has(chemin));
    assert.deepStrictEqual(oublies, []);
});
