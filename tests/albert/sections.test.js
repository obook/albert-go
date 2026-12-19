/*
 * albert/sections.test.js
 * Tests de public/js/albert/sections.js : document découpé par ses titres ##,
 * section remplacée ou ajoutée sans toucher au reste.
 *
 * i18n.js d'abord : albert.js lit ses textes avec t, variable globale.
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
require('../../public/js/socle/i18n.js');
const Albert = require('../../public/js/albert.js');

const DOC = '# Évaluation\n\n20 points\n\n## Exercice 1 (3 points)\n\nÀ remplir : dilution\n\n## Exercice 2 (4 points)\n\nTexte 2\n\n### Partie A\n\nA\n\n# Corrigé\n\n## Exercice 1\n\nC1';

test('sectionsDocument : titres ##, corrigé à part, sections vides', () => {
    const sections = Albert.sectionsDocument(DOC);
    assert.deepStrictEqual(sections.map(s => [s.rang, s.nom, s.partie, s.vide]),
        [[0, 'Exercice 1', '', true], [1, 'Exercice 2', '', false], [2, 'Exercice 1', 'Corrigé', false]]);
    assert.strictEqual(sections[0].titre, 'Exercice 1 (3 points)');
    assert.strictEqual(DOC.slice(sections[1].debut, sections[1].fin).trim(), '## Exercice 2 (4 points)\n\nTexte 2\n\n### Partie A\n\nA');
    assert.deepStrictEqual(Albert.sectionsDocument('# Note\n\nTexte'), []);
    assert.deepStrictEqual(Albert.sectionsDocument('## A\n\n```python\n## pas un titre\n```').map(s => s.nom), ['A']);
    /* Sans titre de document, le premier # vient après des sections : c'est déjà une partie. */
    assert.deepStrictEqual(Albert.sectionsDocument('## A\n\na\n\n# Corrigé\n\n## A\n\nb').map(s => s.partie), ['', 'Corrigé']);
});

test('sectionsDocument : points et lignes à remplir dans les quatre langues', () => {
    const titres = ['QCM (4,5 points)', 'Exercise 1 (3 marks)', 'Ejercicio 1 (1 punto)', 'Aufgabe 1 (2 Punkte)', 'Bilan (2026)'];
    assert.deepStrictEqual(Albert.sectionsDocument(titres.map(x => '## ' + x).join('\n\n')).map(s => s.nom),
        ['QCM', 'Exercise 1', 'Ejercicio 1', 'Aufgabe 1', 'Bilan (2026)']);
    for (const ligne of ['À remplir : x', 'To fill in: x', 'Por completar: x', 'Auszufüllen: x']) {
        assert.strictEqual(Albert.sectionsDocument('## A\n\n' + ligne)[0].vide, true, ligne);
    }
});

test('remplacerSection : le reste du document ne bouge pas', () => {
    const attendu = DOC.replace('À remplir : dilution', 'Neuf');
    assert.strictEqual(Albert.remplacerSection(DOC, 0, '## Exercice 1 (3 points)\n\nNeuf'), attendu);
    assert.strictEqual(Albert.remplacerSection(DOC, 0, 'Neuf'), attendu);
    assert.strictEqual(Albert.remplacerSection(DOC, 0, '### Exercice 1 (3 points)\n\nNeuf'), attendu);
    /* Document entier rendu par erreur : seule la section visée compte. */
    assert.strictEqual(Albert.remplacerSection(DOC, 0, attendu.replace('Texte 2', 'abîmé')), attendu);
    /* Document entier rendu pour une section du corrigé : pas l'exercice du sujet. */
    assert.strictEqual(Albert.remplacerSection(DOC, 2, DOC.replace('C1', 'C1 bis')), DOC.replace('C1', 'C1 bis'));
    /* Corrigé visé par son rang. */
    assert.strictEqual(Albert.remplacerSection(DOC, 2, '## Exercice 1\n\nC1 bis'), DOC.replace('C1', 'C1 bis'));
    assert.strictEqual(Albert.remplacerSection(DOC, 0, '## Exercice 1 : Sirop (3 points)\n\nNeuf'),
        attendu.replace('## Exercice 1 (3 points)', '## Exercice 1 : Sirop (3 points)'));
    /* Titre changé à la demande. */
    assert.strictEqual(Albert.remplacerSection(DOC, 0, '## QCM (3 points)\n\nNeuf'),
        attendu.replace('## Exercice 1 (3 points)', '## QCM (3 points)'));
    for (const fausse of ['', '  ', '## Exercice 2 (4 points)\n\nAutre', '## X\n\na\n\n## Y\n\nb', '## Exercice 1 (3 points)', '### Exercice 1']) {
        assert.strictEqual(Albert.remplacerSection(DOC, 0, fausse), null, fausse);
    }
});

test('remplacerSection : noms voisins ou répétés', () => {
    const voisins = '## Exercice 2\n\na\n\n## Exercice 2 bis\n\nb\n\n## Exercice 20\n\nc';
    assert.strictEqual(Albert.remplacerSection(voisins, 0, '## Exercice 2 bis\n\nx'), null);
    assert.strictEqual(Albert.remplacerSection(voisins, 0, '## Exercice 20\n\nx'), null);
    /* Deux sections du même nom, document entier rendu : le rang départage. */
    const repete = '## Questions\n\na\n\n## Questions\n\nb';
    assert.strictEqual(Albert.remplacerSection(repete, 1, '## Questions\n\na\n\n## Questions\n\nneuf'), repete.replace('b', 'neuf'));
});

test('ajouterSection : à la fin, sans second titre Corrigé', () => {
    assert.strictEqual(Albert.ajouterSection(DOC, '# Corrigé\n\n## Exercice 2\n\nC2'), DOC + '\n\n## Exercice 2\n\nC2');
    assert.strictEqual(Albert.ajouterSection('# T\n\nx', '# Corrigé\n\ny'), '# T\n\nx\n\n# Corrigé\n\ny');
    assert.strictEqual(Albert.ajouterSection(DOC, DOC), null);
    assert.strictEqual(Albert.ajouterSection(DOC, ' '), null);
    assert.strictEqual(Albert.ajouterSection(DOC, '# Corrigé'), null);
});

test('sectionNommee : le nom ouvre la demande, suivi de deux points', () => {
    const sections = Albert.sectionsDocument(DOC);
    assert.strictEqual(Albert.sectionNommee('exercice 2 : plus simple', sections), 1);
    assert.strictEqual(Albert.sectionNommee('Exercice 1: un sirop', sections), 0);
    assert.strictEqual(Albert.sectionNommee('Exercice 2 sur 5 points', sections), null);
    assert.strictEqual(Albert.sectionNommee('Exercice 12 : x', sections), null);
});

test('demandeSection : la demande gardée dit sa section, une seule fois', () => {
    const [, deux, corrige] = Albert.sectionsDocument(DOC);
    assert.strictEqual(Albert.demandeSection('plus simple', deux), 'Exercice 2 : plus simple');
    assert.strictEqual(Albert.demandeSection('exercice 2 : plus simple', deux), 'exercice 2 : plus simple');
    assert.strictEqual(Albert.demandeSection('plus court', corrige), 'Corrigé - Exercice 1 : plus court');
});

test('demandeCorrige : le corrigé se demande une fois, dans les quatre langues', () => {
    const SUJET = '# T\n\n## Exercice 1\n\nun';
    for (const question of ['Fais le corrigé', 'CORRIGÉ', 'Add the answer key', 'Añade las soluciones', 'Escribe la solución', 'Añade la corrección', 'Schreib die Musterlösung']) {
        assert.strictEqual(Albert.demandeCorrige(question, SUJET), true, question);
        assert.strictEqual(Albert.demandeCorrige(question, SUJET + '\n\n# Corrigé\n\nC1'), false, question);
    }
    /* Corriger les fautes n'est pas demander un corrigé. */
    assert.strictEqual(Albert.demandeCorrige('Corrige les fautes', SUJET), false);
    assert.strictEqual(Albert.demandeCorrige('Plus simple', SUJET), false);
});

test('pointsDocument : somme des sections du sujet et total annoncé', () => {
    assert.deepStrictEqual(Albert.pointsDocument('# T\n\n1 h - 20 points\n\n## QCM (4,5 points)\n\n## Ex 1 (3 pts)\n\n# Corrigé\n\n## Ex 1 (3 points)'), { somme: 7.5, annonce: 20 });
    assert.deepStrictEqual(Albert.pointsDocument('# T\n\n## Exercise 1 (4 marks)'), { somme: 4, annonce: null });
    assert.strictEqual(Albert.pointsDocument('# Note\n\n## Contexte'), null);
    /* Une partie du sujet compte, et 1,2 + 2,4 font 3,6. */
    assert.deepStrictEqual(Albert.pointsDocument('# T\n\n3,6 Punkte\n\n# Teil A\n\n## A (1,2 Punkte)\n\n# Teil B\n\n## B - 2.4 Punkte'), { somme: 3.6, annonce: 3.6 });
    /* Des points cités dans une section ne sont pas un total annoncé. */
    assert.deepStrictEqual(Albert.pointsDocument('# T\n\n## A (1 punto)\n\n5 puntos'), { somme: 1, annonce: null });
});

test('corrigé : le titre que chaque consigne donne au corrigé est reconnu', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    for (const langue of ['fr', 'en', 'de', 'es']) {
        const regles = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'prompts', langue, 'projet.txt'), 'utf8');
        const titre = /[^#]# ([^,#]+),/.exec(regles)[1];
        assert.ok(Albert.MOT_CORRIGE.test(titre), langue + ' ' + titre);
    }
});

test('réponse enveloppée dans un bloc markdown : seul son contenu compte', () => {
    const clos = (texte) => '```markdown\n' + texte + '\n```';
    assert.strictEqual(Albert.remplacerSection(DOC, 0, clos('## Exercice 1 (3 points)\n\nNeuf')), DOC.replace('À remplir : dilution', 'Neuf'));
    assert.strictEqual(Albert.ajouterSection('# T\n\nx', clos('# Corrigé\n\ny')), '# T\n\nx\n\n# Corrigé\n\ny');
    /* Un vrai bloc de code reste le contenu de la section. */
    const code = '```python\n# calcul\nprint(1)\n```';
    assert.strictEqual(Albert.remplacerSection(DOC, 0, code), DOC.replace('À remplir : dilution', code));
});

test('remplacerSection : une réponse qui casserait la suite du document est refusée', () => {
    assert.strictEqual(Albert.remplacerSection(DOC, 0, '# Évaluation\n\ntexte'), null);
    assert.strictEqual(Albert.remplacerSection(DOC, 0, '## Exercice 1 (3 points)\n\n```python\nprint(1)'), null);
});

test('sectionsDocument : ligne à remplir, points et titres écrits autrement', () => {
    const premiere = (texte) => Albert.sectionsDocument(texte)[0];
    assert.strictEqual(premiere('## A\n\nÀ remplir le tableau suivant : x').vide, false);
    assert.strictEqual(premiere('## Aufgabe 1 (4 Punkten)').nom, 'Aufgabe 1');
    assert.strictEqual(premiere('## Exercice 2 (4 points) ##\n\nx').nom, 'Exercice 2');
    /* Corrigé en ## : ses points sont ceux du sujet, pas des points de plus. */
    assert.deepStrictEqual(Albert.pointsDocument('# T\n\n4 points\n\n## A (4 points)\n\n## Corrigé de A (4 points)'), { somme: 4, annonce: 4 });
    assert.deepStrictEqual(Albert.pointsDocument('# T\n\n## Solución salina (4 puntos)'), { somme: 4, annonce: null });
});
