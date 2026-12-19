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
    /* Ni nom ni valeur : la colonne vide d'une mise en page ne sert à rien. */
    const [aeree] = Tableur.tables([{ nom: 'c.csv', texte: 'A;;B;C\n1;;2;3' }]);
    assert.deepStrictEqual(aeree.lignes, [[1, 2, 3]]);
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

test('typer : erreurs de formule et notation scientifique, mais la classe 3E1 reste du texte', () => {
    const [table] = Tableur.tables([{ nom: 'a.csv', texte: 'Taux;Charge;Classe\n#DIV/0!;1.6E-19;3E1\n0,5;2;5E2' }]);
    assert.deepStrictEqual(table.colonnes.map(c => c.type), ['nombre', 'nombre', 'texte']);
    assert.deepStrictEqual(table.lignes, [[null, 1.6e-19, '3E1'], [0.5, 2, '5E2']]);
    assert.deepStrictEqual(table.colonnes[0].ignorees, ['#DIV/0!']);
});

test('formatDate : dates et heures d\'un .xlsx, pas les nombres', () => {
    assert.deepStrictEqual([14, 20, 22].map(n => Tableur.formatDate(n)), [true, true, true]);
    assert.deepStrictEqual([0, 2, 9, 44].map(n => Tableur.formatDate(n)), [false, false, false, false]);
    assert.strictEqual(Tableur.formatDate(164, '[$-40C]d mmm yyyy;@'), true);
    assert.strictEqual(Tableur.formatDate(164, 'hh:mm'), true);
    assert.strictEqual(Tableur.formatDate(164, '#,##0.00 "dollars"'), false);
    assert.strictEqual(Tableur.formatDate(164, '[Red]0.0\\ \\d'), false);
    assert.strictEqual(Tableur.formatDate(164, 'General'), false);
});

const NOTES = Tableur.tables([{ nom: 'notes.csv', texte: 'Nom;Classe;Note;Le\nZoé;3A;12,5;05/01/2026\nLéo;3a;Abs;12/01/2026\nAna;3B;8;02/02/2026\nTom;3B;15;03/02/2026\nIda;3B;10;04/02/2026 08:30' }]);
const noms = requete => Tableur.interroger(NOTES, { colonnes: ['Nom'], ...requete }, 'fr').lignes.map(l => l[0]);

test('interroger : moyenne par classe, absents ignorés et annoncés', () => {
    const r = Tableur.interroger(NOTES, { groupes: [{ colonne: 'classe' }], calculs: [{ fonction: 'moyenne', colonne: 'note' }, { fonction: 'compte' }],
        tri: [{ colonne: 'moyenne Note', decroissant: true }] }, 'fr');
    assert.deepStrictEqual(r.entetes, ['Classe', 'moyenne Note', 'compte']);
    assert.deepStrictEqual(r.lignes, [['3A', 12.5, 2], ['3B', 11, 3]]);
    assert.match(r.phrase, /notes/);
    assert.match(r.phrase, /Abs/);
});

test('interroger : tous les calculs, sans groupe', () => {
    const calculs = ['compte', 'somme', 'moyenne', 'mediane', 'min', 'max', 'distincts'].map(fonction => ({ fonction, colonne: 'Note' }));
    assert.deepStrictEqual(Tableur.interroger(NOTES, { calculs }, 'fr').lignes, [[4, 45.5, 11.38, 11.25, 8, 15, 4]]);
    /* Aucune ligne retenue : un compte nul, pas de moyenne. */
    assert.deepStrictEqual(Tableur.interroger(NOTES, { filtres: [{ colonne: 'Note', op: '>', valeur: 20 }], calculs: calculs.slice(0, 3) }, 'fr').lignes, [[0, null, null]]);
    assert.deepStrictEqual(Tableur.interroger(NOTES, { calculs: [{ fonction: 'max', colonne: 'Le' }] }, 'fr').lignes, [['2026-02-04 08:30']]);
});

test('interroger : filtres sur les nombres, les textes, les dates et les vides', () => {
    assert.deepStrictEqual(noms({ filtres: [{ colonne: 'Note', op: '>=', valeur: '10' }] }), ['Zoé', 'Tom', 'Ida']);
    assert.deepStrictEqual(noms({ filtres: [{ colonne: 'Note', op: '=', valeur: '12,5' }] }), ['Zoé']);
    assert.deepStrictEqual(noms({ filtres: [{ colonne: 'nom', op: 'parmi', valeur: ['zoe', 'TOM'] }] }), ['Zoé', 'Tom']);
    assert.deepStrictEqual(noms({ filtres: [{ colonne: 'Nom', op: 'contient', valeur: 'é' }] }), ['Zoé', 'Léo']);
    assert.deepStrictEqual(noms({ filtres: [{ colonne: 'Note', op: 'vide' }] }), ['Léo']);
    assert.deepStrictEqual(noms({ filtres: [{ colonne: 'Classe', op: '!=', valeur: '3B' }, { colonne: 'Note', op: 'rempli' }] }), ['Zoé']);
    assert.deepStrictEqual(noms({ filtres: [{ colonne: 'Le', op: '<=', valeur: '04/02/2026' }, { colonne: 'Le', op: '>', valeur: '2026-01' }] }), ['Ana', 'Tom', 'Ida']);
});

test('interroger : périodes, tri par une colonne non rendue, limite annoncée', () => {
    const mois = Tableur.interroger(NOTES, { groupes: [{ colonne: 'Le', periode: 'mois' }] }, 'fr');
    assert.deepStrictEqual([mois.entetes, mois.lignes], [['Le (mois)', 'compte'], [['2026-01', 2], ['2026-02', 3]]]);
    assert.deepStrictEqual(Tableur.interroger(NOTES, { groupes: [{ colonne: 'Le', periode: 'trimestre' }] }, 'fr').lignes, [['2026-T1', 5]]);
    /* Les cases vides restent en dernier dans les deux sens. */
    assert.deepStrictEqual(noms({ tri: [{ colonne: 'Note', decroissant: true }] }), ['Tom', 'Zoé', 'Ida', 'Ana', 'Léo']);
    assert.deepStrictEqual(noms({ tri: [{ colonne: 'Note' }] }).at(-1), 'Léo');
    const coupe = Tableur.interroger(NOTES, { limite: 2 }, 'fr');
    assert.strictEqual(coupe.lignes.length, 2);
    assert.match(coupe.phrase, /2 .*5/);
});

test('interroger : formes approchées des modèles, acceptées', () => {
    assert.deepStrictEqual(Tableur.interroger(NOTES, { table: 'notes.csv', groupes: 'Classe', calculs: { fonction: 'Moyenne', colonne: 'Note' }, tri: 'Note' }, 'fr').lignes,
        [['3B', 11], ['3A', 12.5]]);
    assert.deepStrictEqual(noms({ filtres: '[{"colonne":"Note","op":"==","valeur":8}]' }), ['Ana']);
});

test('interroger : une erreur dit quoi corriger', () => {
    const erreur = (requete, motif) => assert.throws(() => Tableur.interroger(NOTES, requete, 'fr'), motif);
    erreur({ colonnes: ['Prénom'] }, /Prénom[\s\S]*Nom[\s\S]*Classe[\s\S]*Note/);
    erreur({ calculs: [{ fonction: 'somme', colonne: 'Nom' }] }, /Nom/);
    erreur({ calculs: [{ fonction: 'variance', colonne: 'Note' }] }, /variance[\s\S]*moyenne/);
    erreur({ filtres: [{ colonne: 'Note', op: '>', valeur: 'dix' }] }, /dix/);
    erreur({ filtres: [{ colonne: 'Le', op: '>', valeur: 'janvier' }] }, /janvier/);
    erreur({ groupes: [{ colonne: 'Nom', periode: 'mois' }] }, /Nom/);
    const deux = Tableur.tables([{ nom: 'a.csv', texte: 'A;B\n1;2' }, { nom: 'b.csv', texte: 'A;B\n1;2' }]);
    assert.throws(() => Tableur.interroger(deux, { colonnes: ['A'] }, 'fr'), /"a"[\s\S]*"b"/);
});

test('enMarkdown : nombres à la française, SIRET entier, barres et lignes échappées', () => {
    assert.strictEqual(Tableur.enMarkdown({ entetes: ['A|B', 'n'], lignes: [['x|y\nz', 11.375], [null, 13002526500014], ['t', 1 / 3]] }, 'fr'),
        '| A\\|B | n |\n|---|---|\n| x\\|y z | 11,375 |\n|  | 13002526500014 |\n| t | 0,3333333333 |');
});

test('decrire : colonnes, bornes et valeurs courantes, aucun nom d\'élève', () => {
    const texte = Tableur.decrire(NOTES, 'fr');
    assert.match(texte, /"notes"[\s\S]*5/);
    assert.match(texte, /"Classe".*"3A".*"3B"/);
    assert.match(texte, /"Note".*8.*15.*Abs/);
    assert.match(texte, /"Le".*2026-01-05.*2026-02-04/);
    assert.doesNotMatch(texte, /Zoé|Léo|Ana|Tom|Ida/);
});

test('decrire : une colonne remplie une fois par ligne ne montre pas ses valeurs', () => {
    const texte = Tableur.decrire(Tableur.tables([{ nom: 'a.csv', texte: 'Nom;Groupe\nZoé;1\nLéo;1' }]), 'fr');
    assert.doesNotMatch(texte, /Zoé|Léo/);
});

test('interroger : un code postal ne se confond pas avec le nombre sans zéro', () => {
    const villes = Tableur.tables([{ nom: 'v.csv', texte: 'Ville;CP\nBourg;01000\nAutre;1000A\nUn;1000' }]);
    assert.deepStrictEqual(Tableur.interroger(villes, { filtres: [{ colonne: 'CP', op: '=', valeur: '1000' }], colonnes: ['Ville'] }, 'fr').lignes, [['Un']]);
});

test('separer : les tableurs à part, sauf si l\'outil est éteint', () => {
    const sources = [{ nom: 'a.csv', texte: 'A;B\n1;2' }, { nom: 'b.pdf', texte: 'x' }];
    globalThis.reglages = { tableur: true };
    assert.deepStrictEqual(Tableur.separer(sources), { tableurs: [sources[0]], autres: [sources[1]] });
    /* Place occupée : celle de la description, pas celle des lignes. */
    assert.deepStrictEqual(Tableur.allegees(sources).map(d => d.texte), [Tableur.decrire(Tableur.tables([sources[0]]), 'fr'), 'x']);
    globalThis.reglages = { tableur: false };
    assert.deepStrictEqual(Tableur.separer(sources), { tableurs: [], autres: sources });
    assert.deepStrictEqual(Tableur.allegees(sources), sources);
    delete globalThis.reglages;
});

test('outil tableur : proposé avec un tableur ouvert, une erreur revient en texte au modèle', () => {
    const { OUTILS_LOCAUX } = require('../public/js/tools/calcul/calcul.js');
    const outil = OUTILS_LOCAUX.tableur;
    assert.strictEqual(outil.disponible(), false);
    Tableur.ouvertes = NOTES;
    assert.strictEqual(outil.disponible(), true);
    assert.match(outil.executer({ colonnes: ['Prénom'] }, 'fr'), /"Prénom"[\s\S]*"Nom"/);
    const rendu = outil.executer({ calculs: [{ fonction: 'moyenne', colonne: 'Note' }] }, 'fr');
    assert.match(rendu, /^Table notes[^\n]*\n\n\| moyenne Note \|\n\|---\|\n\| 11,38 \|$/);
    Tableur.ouvertes = [];
});

test('interroger : moyenne au centième, trois chiffres sous 1, notes rendues telles quelles', () => {
    const t1 = Tableur.tables([{ nom: 'a.csv', texte: 'A;B\n0,001234;48,85661\n0,002;2,35\n0,002;1' }]);
    assert.deepStrictEqual(Tableur.interroger(t1, { calculs: [{ fonction: 'moyenne', colonne: 'A' }, { fonction: 'moyenne', colonne: 'B' }] }, 'fr').lignes, [[0.00174, 17.4]]);
    assert.strictEqual(Tableur.interroger(t1, { colonnes: ['B'] }, 'fr').lignes[0][0], 48.85661);
});

test('interroger : "Abs" dans un filtre de notes vise les cases vides', () => {
    assert.deepStrictEqual(noms({ filtres: [{ colonne: 'Note', op: '!=', valeur: 'Abs' }] }), ['Zoé', 'Ana', 'Tom', 'Ida']);
    assert.deepStrictEqual(noms({ filtres: [{ colonne: 'Note', op: '=', valeur: 'absent' }] }), ['Léo']);
});

test('interroger : compter une valeur, et un compte de cases remplies qui dit son nom', () => {
    const r = Tableur.interroger(NOTES, { calculs: [{ fonction: 'compte', colonne: 'Classe', valeur: '3B' }, { fonction: 'compte', colonne: 'Note' }, { fonction: 'compte' }] }, 'fr');
    assert.deepStrictEqual(r.entetes, ['compte Classe = 3B', 'compte Note (cases remplies)', 'compte']);
    assert.deepStrictEqual(r.lignes, [[3, 4, 5]]);
    const tri = { groupes: ['Classe'], calculs: [{ fonction: 'compte', colonne: 'Note' }], tri: [{ colonne: 'compte Note' }] };
    assert.deepStrictEqual(Tableur.interroger(NOTES, tri, 'fr').lignes, [['3A', 1], ['3B', 3]]);
});

test('interroger : les ex aequo du dernier rendu ne sont pas coupés', () => {
    const t1 = Tableur.tables([{ nom: 'a.csv', texte: 'Nom;Note\nA;12\nB;17\nC;17\nD;9' }]);
    const r = Tableur.interroger(t1, { colonnes: ['Nom'], tri: [{ colonne: 'Note', decroissant: true }], limite: 1 }, 'fr');
    assert.deepStrictEqual(r.lignes, [['B'], ['C']]);
    assert.match(r.phrase, /2 .*4/);
    /* Sans tri, la limite coupe où elle est demandée. */
    assert.strictEqual(Tableur.interroger(t1, { limite: 1 }, 'fr').lignes.length, 1);
});

test('interroger : compter les lignes par n\'importe quelle colonne', () => {
    const compter = (requete) => { const r = Tableur.interroger(NOTES, requete, 'fr'); return [r.entetes, r.lignes]; };
    /* Cases toutes vides : on compte les absents, pas zéro case remplie. */
    assert.deepStrictEqual(compter({ filtres: [{ colonne: 'Note', op: 'vide' }], calculs: [{ fonction: 'compte', colonne: 'Note' }] }), [['compte'], [[1]]]);
    assert.deepStrictEqual(compter({ calculs: [{ fonction: 'compte', colonne: '*' }, { fonction: 'compte', colonne: 'Nom' }] }), [['compte'], [[5]]]);
    assert.deepStrictEqual(compter({ groupes: ['Classe'], calculs: [{ fonction: 'compte', colonne: 'Nom' }], tri: [{ colonne: 'compte Nom', decroissant: true }] }),
        [['Classe', 'compte'], [['3B', 3], ['3A', 2]]]);
});

test('interroger : entre deux bornes, comprises', () => {
    assert.deepStrictEqual(noms({ filtres: [{ colonne: 'Note', op: 'entre', valeur: [8, '12,5'] }] }), ['Zoé', 'Ana', 'Ida']);
    /* La borne du 04/02 garde une case du 04/02 à 08:30. */
    assert.deepStrictEqual(noms({ filtres: [{ colonne: 'Le', op: 'entre', valeur: ['2026-02-03', '2026-02-04'] }] }), ['Tom', 'Ida']);
    assert.throws(() => noms({ filtres: [{ colonne: 'Note', op: 'entre', valeur: 8 }] }), /\[/);
});

test('graphique : valeurs du résultat, barres depuis zéro, noms sans guillemets ni retour à la ligne', () => {
    const resultat = { entetes: ['Classe', 'moyenne "Note"'], lignes: [['3"A"', 12.5], ['3B\n[x]', 1 / 3], ['3C', null]] };
    assert.strictEqual(Tableur.graphique(resultat, { type: 'barres', titre: 'Le "bilan"' }),
        '```mermaid\nxychart-beta\ntitle "Le \'bilan\'"\nx-axis ["3\'A\'", "3B [x]"]\ny-axis "moyenne \'Note\'" 0 --> 12.5\nbar [12.5, 0.3333333333]\n```');
    /* Deux groupes : une étiquette par couple. Une courbe garde l'échelle de Mermaid. */
    assert.strictEqual(Tableur.graphique({ entetes: ['Classe', 'Le (mois)', 'compte'], lignes: [['3A', '2026-01', 2]] }, { type: 'ligne' }),
        '```mermaid\nxychart-beta\nx-axis ["3A 2026-01"]\ny-axis "compte"\nline [2]\n```');
    assert.strictEqual(Tableur.graphique({ entetes: ['Nom'], lignes: [['Zoé']] }, { type: 'barres' }), null);
    assert.strictEqual(Tableur.graphique({ entetes: ['Classe', 'compte'], lignes: [] }, { type: 'barres' }), null);
});

test('outil tableur : le graphique demandé suit le tableau, ou le modèle sait qu\'il n\'y en a pas', () => {
    const { OUTILS_LOCAUX } = require('../public/js/tools/calcul/calcul.js');
    const { avecTableaux } = require('../public/js/tools/recherche/outils-modele.js');
    Tableur.ouvertes = NOTES;
    const rendu = OUTILS_LOCAUX.tableur.executer({ groupes: ['Classe'], graphique: { type: 'barres', titre: 'Effectifs' } }, 'fr');
    assert.match(rendu, /\| 3B \| 3 \|[\s\S]*```mermaid\nxychart-beta\ntitle "Effectifs"[\s\S]*bar \[2, 3\]\n```$/);
    assert.ok(OUTILS_LOCAUX.tableur.executer({ colonnes: ['Nom'], graphique: { type: 'barres' } }, 'fr').endsWith(t('tableur.sans-graphique')));
    Tableur.ouvertes = [];
    /* La page ajoute le graphique calculé et retire celui que le modèle a dessiné lui-même. */
    const bloc = /```mermaid[\s\S]*```$/.exec(rendu)[0];
    const autre = '```mermaid\nflowchart TD\nA --> B\n```';
    const texte = avecTableaux('Voici.\n\n```mermaid\nxychart-beta\nbar [9, 9]\n```\n\n' + autre, [{ tableur: rendu }]);
    assert.strictEqual(texte, 'Voici.\n\n' + autre + '\n\n' + bloc);
    assert.strictEqual(avecTableaux('Un xychart de mémoire.\n\n' + bloc, []), 'Un xychart de mémoire.\n\n' + bloc);
});
