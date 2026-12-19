/*
 * tableur.test.js
 * Tableurs de la bibliothèque : lecture d'un CSV, types des colonnes,
 * description pour la consigne et requêtes.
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
require('../public/js/socle/i18n.js');
const Tableur = require('../public/js/tools/tableur/lecture-tableur.js');

test('estTableur : par l\'extension', () => {
    assert.deepStrictEqual(['notes.csv', 'a.TSV', 'b.xlsx', 'c.ods', 'd.pdf', 'csv'].map(n => Tableur.estTableur(n)),
        [true, true, true, true, false, false]);
});

test('decoder : cp1252 d\'Excel, UTF-8 et UTF-16', () => {
    assert.strictEqual(Tableur.decoder(Uint8Array.from([0xC9, 0x6C, 0xE8, 0x76, 0x65]).buffer), 'Élève');
    assert.strictEqual(Tableur.decoder(new TextEncoder().encode('\uFEFFÉlève').buffer), 'Élève');
    assert.strictEqual(Tableur.decoder(Uint8Array.from([0xFF, 0xFE, 0xC9, 0x00, 0x61, 0x00]).buffer), 'Éa');
});

test('lireCsv : guillemets, séparateur et retour à la ligne dans une case', () => {
    assert.deepStrictEqual(Tableur.lireCsv('a,b\n"x, ""y""","l1\nl2"'), [['a', 'b'], ['x, "y"', 'l1\nl2']]);
    assert.deepStrictEqual(Tableur.lireCsv('a\tb\r\n1\t2\r\n'), [['a', 'b'], ['1', '2']]);
    /* Titre avec une virgule au-dessus, virgules décimales : le séparateur reste le point-virgule. */
    assert.deepStrictEqual(Tableur.lireCsv('Notes, 3A\nNom;T1\nZoé;12,5')[2], ['Zoé', '12,5']);
});

test('typer : notes françaises, absents, codes et dates', () => {
    const [table] = Tableur.tables([{ nom: 'notes.csv',
        texte: 'Classe 3A;;;;\nNom;Note;CP;Date;Total\nZoé;12,5;01000;05/01/2026;1 250\nLéo;Abs;33000;12/01/2026;80' }]);
    assert.strictEqual(table.nom, 'notes');
    assert.deepStrictEqual(table.colonnes.map(c => c.type), ['texte', 'nombre', 'texte', 'date', 'nombre']);
    assert.deepStrictEqual(table.colonnes[1].ignorees, ['Abs']);
    assert.deepStrictEqual(table.lignes, [['Zoé', 12.5, '01000', '2026-01-05', 1250], ['Léo', null, '33000', '2026-01-12', 80]]);
});

test('typer : euros, pourcentages, années courtes et dates impossibles', () => {
    const [table] = Tableur.tables([{ nom: 'a.csv', texte: 'Prix;Part;Le;Faux\n12,50 €;20 %;05/01/26;31/02/2026\n1\u202f200 €;5%;6/1/26 08:30;01/03/2026' }]);
    assert.deepStrictEqual(table.colonnes.map(c => c.type), ['nombre', 'nombre', 'date', 'texte']);
    assert.deepStrictEqual(table.lignes[1].slice(0, 3), [1200, 5, '2026-01-06 08:30']);
});

test('typer : en-têtes vides ou en double, cases manquantes, nombres mêlés à du texte', () => {
    const [table] = Tableur.tables([{ nom: 'a.csv', texte: 'Note;Note;;Remarque\n1;2;3;12\n4;5' }]);
    assert.deepStrictEqual(table.colonnes.map(c => c.nom), ['Note', 'Note (2)', 'colonne 3', 'Remarque']);
    assert.deepStrictEqual(table.lignes[1], [4, 5, null, null]);
    const [mele] = Tableur.tables([{ nom: 'b.csv', texte: 'A;B\n1;x\ndouze;y' }]);
    assert.deepStrictEqual(mele.lignes, [['1', 'x'], ['douze', 'y']]);
});

test('tables : une par feuille, noms distincts, rien pour un fichier vide', () => {
    const tables = Tableur.tables([
        { nom: 'notes.xlsx', texte: '=== Feuille : T1 ===\nNom,Note\n"a;b",12.5\n=== Feuille : T2 ===\nNom,Note\nZoé,8' },
        { nom: 'vide.csv', texte: '\n\n' }, { nom: 'x.csv', texte: 'A;B\n1;2' }, { nom: 'x.tsv', texte: 'A\tB\n1\t2' }
    ]);
    assert.deepStrictEqual(tables.map(t => t.nom), ['notes (T1)', 'notes (T2)', 'x', 'x (2)']);
    assert.deepStrictEqual(tables[0].lignes, [['a;b', 12.5]]);
});
