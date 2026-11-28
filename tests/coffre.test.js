/*
 * coffre.test.js
 * Tests de public/js/socle/coffre.js : la clé Albert n'est écrite que chiffrée.
 *
 * Lancement : node --test tests/coffre.test.js
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Novembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test, beforeEach } = require('node:test');
const assert = require('node:assert');

/* Globales de albert.js et stockage.js, lues par le coffre à chaque appel. */
let valeurs = {};
global.Albert = { CLE_PAGE: true, cle: null };
global.lire = (nom, defaut) => (('albert-go.' + nom) in valeurs ? valeurs['albert-go.' + nom] : defaut);
global.ecrire = (nom, valeur) => {
    if (valeur === null) {
        delete valeurs['albert-go.' + nom];
    } else {
        valeurs['albert-go.' + nom] = valeur;
    }
    return true;
};

const { Coffre } = require('../public/js/socle/coffre.js');

/**
 * Magasin en mémoire, qui refuse un second ajout comme IndexedDB refuse un add sur une clé prise.
 *
 * @returns {Object} Magasin { lire, ajouter }.
 */
function magasinNeuf() {
    let cle = null;
    return {
        lire: async () => cle,
        ajouter: async (c) => {
            if (cle) {
                throw new Error('ConstraintError');
            }
            cle = c;
        }
    };
}

beforeEach(() => {
    valeurs = {};
    Albert.CLE_PAGE = true;
    Albert.cle = null;
    Coffre.magasin = magasinNeuf();
});

test('aller-retour', async () => {
    assert.strictEqual(await Coffre.dechiffrer(await Coffre.chiffrer('sk-test')), 'sk-test');
});

test('enregistrerCle écrit un chiffré', async () => {
    assert.strictEqual(await Coffre.enregistrerCle('sk-test'), true);
    assert.strictEqual(Albert.cle, 'sk-test');
    const stocke = valeurs['albert-go.cle'];
    assert.ok(stocke.startsWith('v1:'));
    assert.ok(!stocke.includes('sk-test'));
});

test('deux chiffrements de la même clé diffèrent', async () => {
    assert.notStrictEqual(await Coffre.chiffrer('sk-test'), await Coffre.chiffrer('sk-test'));
});

test("migration d'une clé en clair", async () => {
    valeurs['albert-go.cle'] = 'sk-ancienne';
    assert.strictEqual(await Coffre.chargerCle(), true);
    assert.strictEqual(Albert.cle, 'sk-ancienne');
    assert.ok(valeurs['albert-go.cle'].startsWith('v1:'));
});

test('migration impossible signalée', async () => {
    valeurs['albert-go.cle'] = 'sk-ancienne';
    Coffre.magasin = { lire: async () => { throw new Error('indisponible'); }, ajouter: async () => {} };
    assert.strictEqual(await Coffre.chargerCle(), false);
    assert.strictEqual(Albert.cle, 'sk-ancienne');
    assert.strictEqual(valeurs['albert-go.cle'], undefined);
});

test("stockage plein pendant la migration : la clé en clair ne reste pas", async () => {
    valeurs['albert-go.cle'] = 'sk-ancienne';
    const ecrireNormal = global.ecrire;
    /* Comme ecrire de stockage.js sur un quota dépassé : false, et l'ancienne valeur reste. */
    global.ecrire = (nom, valeur) => (valeur === null ? ecrireNormal(nom, valeur) : false);
    try {
        assert.strictEqual(await Coffre.chargerCle(), false);
    } finally {
        global.ecrire = ecrireNormal;
    }
    assert.strictEqual(valeurs['albert-go.cle'], undefined);
});

test('IndexedDB muet au démarrage : le chiffré reste', { timeout: 2000 }, async () => {
    await Coffre.enregistrerCle('sk-test');
    const stocke = valeurs['albert-go.cle'];
    Albert.cle = null;
    Coffre.magasin = { lire: () => new Promise(() => {}), ajouter: () => new Promise(() => {}) };
    const delai = Coffre.DELAI_MS;
    Coffre.DELAI_MS = 50;
    try {
        assert.strictEqual(await Coffre.chargerCle(), true);
    } finally {
        Coffre.DELAI_MS = delai;
    }
    assert.strictEqual(valeurs['albert-go.cle'], stocke);
    assert.strictEqual(Albert.cle, null);
});

test("erreur passagère d'IndexedDB : le chiffré reste", async () => {
    await Coffre.enregistrerCle('sk-test');
    const stocke = valeurs['albert-go.cle'];
    Albert.cle = null;
    Coffre.magasin = { lire: async () => { throw new Error('UnknownError'); }, ajouter: async () => {} };
    await Coffre.chargerCle();
    assert.strictEqual(valeurs['albert-go.cle'], stocke);
    assert.strictEqual(Albert.cle, null);
});

test('chiffré relu au démarrage', async () => {
    await Coffre.enregistrerCle('sk-test');
    Albert.cle = null;
    await Coffre.chargerCle();
    assert.strictEqual(Albert.cle, 'sk-test');
});

test('chiffré illisible effacé', async () => {
    await Coffre.enregistrerCle('sk-test');
    Albert.cle = null;
    Coffre.magasin = magasinNeuf();
    await Coffre.chargerCle();
    assert.strictEqual(valeurs['albert-go.cle'], undefined);
    assert.strictEqual(Albert.cle, null);
});

test('magasin indisponible', async () => {
    Coffre.magasin = { lire: async () => { throw new Error('indisponible'); }, ajouter: async () => {} };
    assert.strictEqual(await Coffre.enregistrerCle('sk-test'), false);
    assert.strictEqual(valeurs['albert-go.cle'], undefined);
    assert.strictEqual(Albert.cle, 'sk-test');
});

test('deux onglets au premier lancement', async () => {
    const [a, b] = await Promise.all([Coffre.chiffrer('sk-a'), Coffre.chiffrer('sk-b')]);
    assert.strictEqual(await Coffre.dechiffrer(a), 'sk-a');
    assert.strictEqual(await Coffre.dechiffrer(b), 'sk-b');
});

test('sans clé côté page', async () => {
    Albert.CLE_PAGE = false;
    valeurs['albert-go.cle'] = 'sk-x';
    await Coffre.chargerCle();
    assert.strictEqual(Albert.cle, null);
    assert.strictEqual(valeurs['albert-go.cle'], 'sk-x');
});

test('sans crypto.subtle', async () => {
    const avant = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
    try {
        assert.strictEqual(await Coffre.enregistrerCle('sk-test'), false);
        assert.strictEqual(valeurs['albert-go.cle'], undefined);
        assert.strictEqual(Albert.cle, 'sk-test');
    } finally {
        Object.defineProperty(globalThis, 'crypto', avant);
    }
});
