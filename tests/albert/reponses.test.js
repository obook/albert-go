/*
 * albert/reponses.test.js
 * Tests de public/js/albert/reponses.js : variantes de Reformuler, langue d'une
 * réponse, trace de la calculatrice, schémas Mermaid.
 *
 * i18n.js d'abord : albert.js lit ses textes avec t, variable globale.
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Novembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
require('../../public/js/socle/i18n.js');
const Albert = require('../../public/js/albert.js');

test('decouperVariantes : trois variantes, ou null si le format manque', () => {
    const reponse = '### Plus courte\nCourt.\n\n### Même longueur\nMoyen, plus fluide.\n\n### Plus soutenue\nTexte soutenu.\n\nSecond paragraphe.';
    assert.deepStrictEqual(Albert.decouperVariantes(reponse), [
        { titre: 'Plus courte', texte: 'Court.' },
        { titre: 'Même longueur', texte: 'Moyen, plus fluide.' },
        { titre: 'Plus soutenue', texte: 'Texte soutenu.\n\nSecond paragraphe.' }
    ]);
    assert.strictEqual(Albert.decouperVariantes('Une seule reformulation.'), null);
    assert.strictEqual(Albert.decouperVariantes('### Seule\nUne variante.'), null);
});

test('demandeCorrectionMermaid : code et erreur envoyés, température 0', () => {
    const demande = Albert.demandeCorrectionMermaid('large', 'A + B --> C', 'Parse error on line 1');
    assert.strictEqual(demande.model, 'large');
    assert.strictEqual(demande.temperature, 0);
    assert.strictEqual(demande.messages[0].role, 'system');
    assert.match(demande.messages[1].content, /A \+ B --> C[\s\S]*Parse error on line 1/);
});

test('codeMermaid : bloc ```mermaid retiré s\'il y en a un', () => {
    assert.strictEqual(Albert.codeMermaid('Voici :\n```mermaid\nflowchart LR\n A --> B\n```\nFin.'), 'flowchart LR\n A --> B');
    assert.strictEqual(Albert.codeMermaid('```\ngraph TD\n A --> B\n```'), 'graph TD\n A --> B');
    assert.strictEqual(Albert.codeMermaid('  graph TD\n A --> B\n'), 'graph TD\n A --> B');
});

test('langueDuTexte : traductions faites dans Chat', () => {
    assert.strictEqual(Albert.langueDuTexte('Hola, quisiera pedir cita para la semana que viene.', 'fr'), 'es');
    assert.strictEqual(Albert.langueDuTexte('Hello, I would like to make an appointment next week.', 'fr'), 'en');
    assert.strictEqual(Albert.langueDuTexte('Hallo, ich möchte nächste Woche einen Termin vereinbaren.', 'fr'), 'de');
    assert.strictEqual(Albert.langueDuTexte('Ciao, vorrei prendere un appuntamento per la settimana prossima.', 'fr'), 'it');
    assert.strictEqual(Albert.langueDuTexte('Olá, gostaria de marcar uma consulta para a próxima semana.', 'fr'), 'pt');
    assert.strictEqual(Albert.langueDuTexte('Hallo, ik wil graag een afspraak maken voor volgende week.', 'fr'), 'nl');
    assert.strictEqual(Albert.langueDuTexte('Здравствуйте, я хотел бы записаться на следующую неделю.', 'fr'), 'ru');
    assert.strictEqual(Albert.langueDuTexte('您好，我想预约下周的时间。', 'fr'), 'zh');
    assert.strictEqual(Albert.langueDuTexte('こんにちは、来週の予約をしたいです。', 'fr'), 'ja');
    assert.strictEqual(Albert.langueDuTexte('مرحبا، أود حجز موعد الأسبوع المقبل.', 'fr'), 'ar');
});

test('langueDuTexte : dans le doute, la langue de l\'interface', () => {
    const francais = 'Il suffit de doubler les quantités : 500 g de farine, 8 œufs et 1 litre de lait.';
    assert.strictEqual(Albert.langueDuTexte(francais, 'fr'), 'fr');
    /* Le code en anglais ne compte pas. */
    assert.strictEqual(Albert.langueDuTexte('Voici la boucle :\n```js\nfor (const item of the list) { if (it is not done) return; }\n```\nElle est simple.', 'fr'), 'fr');
    assert.strictEqual(Albert.langueDuTexte('OK', 'fr'), 'fr');
    assert.strictEqual(Albert.langueDuTexte('142,8571429', 'es'), 'es');
});

/* Sous la calculatrice, la ligne rendue au modèle montrait sa consigne et le tableau en LaTeX (14/10/2026). */
test('traceCalcul : un tableau de variations garde sa lecture, sans la consigne au modèle ni le LaTeX', () => {
    const ligne = "x : -\\infty ; -1 ; 1 ; +\\infty\nf'(x) : + ; 0 ; - ; 0 ; +\nf(x) : -\\infty ↗ 2 ↘ -2 ↗ +\\infty\n"
        + "La page affiche déjà ce tableau de variations sous ta réponse : n'écris aucun tableau, ni en LaTeX ni en Markdown, commente seulement les variations.\n"
        + '$$\\def\\arraystretch{1.4}\\begin{array}{c|ccc} x & -\\infty & & +\\infty \\end{array}$$';
    assert.strictEqual(Albert.traceCalcul(ligne), "x : -∞ ; -1 ; 1 ; +∞\nf'(x) : + ; 0 ; - ; 0 ; +\nf(x) : -∞ ↗ 2 ↘ -2 ↗ +∞");
    assert.strictEqual(Albert.traceCalcul('x : -\\frac{\\sqrt{3}}{3} ; \\frac{1}{e}\nConsigne.\n$$t$$'), 'x : -√3/3 ; 1/e');
    assert.strictEqual(Albert.traceCalcul('2+2 = 4'), '2+2 = 4');
});

test('liensInconnus : seules les adresses que rien n\'a fournies', () => {
    const connus = ['Voir https://eduscol.education.fr/123/ et la suite'];
    assert.deepStrictEqual(Albert.liensInconnus('[a](https://eduscol.education.fr/123#p2) puis https://invente.fr/x.', connus), ['https://invente.fr/x']);
    assert.deepStrictEqual(Albert.liensInconnus('```html\n<a href="https://exemple.fr/a">\n``` et `https://exemple.fr/b`', []), []);
    /* Un début d'adresse connue n'est pas une adresse connue. */
    assert.deepStrictEqual(Albert.liensInconnus('https://eduscol.education.fr/12', connus), ['https://eduscol.education.fr/12']);
});

test('liensInconnus : formes d\'écriture d\'une même adresse', () => {
    const connus = ['site www.lycee-x.fr ; https://fr.wikipedia.org/wiki/%C3%89lys%C3%A9e_(palais) ; eduscol.education.fr/maths'];
    for (const lien of ['https://www.lycee-x.fr/', 'http://lycee-x.fr', 'https://fr.wikipedia.org/wiki/Élysée_(palais)', 'https://Eduscol.education.fr/maths']) {
        assert.deepStrictEqual(Albert.liensInconnus('Voir [ici](' + lien + ').', connus), [], lien);
    }
});

test('liensInconnus : Markdown, parenthèses, doublons et ponctuation', () => {
    assert.deepStrictEqual(Albert.liensInconnus('[a](https://a.fr/x),[b](https://b.fr/y_(z)) ; **https://a.fr/x**, <https://c.fr/1>, (voir https://d.fr/2).', []),
        ['https://a.fr/x', 'https://b.fr/y_(z)', 'https://c.fr/1', 'https://d.fr/2']);
});

test('liensInconnus : pas les pages d\'accueil de l\'État', () => {
    assert.deepStrictEqual(Albert.liensInconnus('https://www.education.gouv.fr https://www.service-public.fr/ https://eduscol.education.fr', []), []);
    assert.deepStrictEqual(Albert.liensInconnus('https://www.education.gouv.fr/bo/inventé https://faux-gouv.fr', []),
        ['https://www.education.gouv.fr/bo/inventé', 'https://faux-gouv.fr']);
});

const ECHANGE = [
    { role: 'user', content: 'Un lien ?' },
    { role: 'assistant', content: 'https://invente.fr/x et https://trouve.fr/y', recherches: [{ liens: ['https://invente.fr/x'] }, { mots: 'm', sources: [{ titre: 'S', url: 'https://source.fr/s' }] }] }
];

test('liensNonVerifies : un lien déjà signalé le reste quand la réponse suivante le répète', () => {
    const texte = 'https://invente.fr/x https://trouve.fr/y https://outil.fr/z https://source.fr/s https://neuf.fr/n';
    const preuves = ['Consigne', 'Résultats : https://outil.fr/z'];
    assert.deepStrictEqual(Albert.liensNonVerifies(texte, preuves, [...ECHANGE, { role: 'user', content: 'Répète.' }]), ['https://invente.fr/x', 'https://neuf.fr/n']);
    /* Demander s'il est juste ne le prouve pas ; un outil, si. */
    const doute = [...ECHANGE, { role: 'user', content: 'Tu es sûr de https://invente.fr/x ?' }];
    assert.deepStrictEqual(Albert.liensNonVerifies('Oui, https://invente.fr/x est bon.', [], doute), ['https://invente.fr/x']);
    assert.deepStrictEqual(Albert.liensNonVerifies('https://invente.fr/x', ['https://invente.fr/x'], doute), []);
    /* Donné par l'utilisateur avant la première réponse, il est connu. */
    assert.deepStrictEqual(Albert.liensNonVerifies('https://moi.fr/a', [], [{ role: 'user', content: 'Lis https://moi.fr/a' }]), []);
});

test('liensNonVerifies : un lien laissé dans du code ne fait pas preuve ensuite', () => {
    const avant = [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'Essayez `https://code.fr/c`.' }, { role: 'user', content: 'Et ?' }];
    assert.deepStrictEqual(Albert.liensNonVerifies('https://code.fr/c', [], avant), ['https://code.fr/c']);
});

test('liensNonVerifies : les images que la page contrôle déjà sont laissées de côté', () => {
    const image = 'https://commons.wikimedia.org/wiki/File:A.jpg';
    assert.deepStrictEqual(Albert.liensNonVerifies(image, [], []), [image]);
    assert.deepStrictEqual(Albert.liensNonVerifies(image + ' https://x.fr/%E0%A4%A', [], [], l => l === image), ['https://x.fr/%E0%A4%A']);
});

test('liensInconnus : adresse coupée entre deux lignes d\'un PDF, site d\'une page fournie', () => {
    const pdf = 'Voir https://www.education.gouv.fr/bo/Hebdo12/pr\nogramme-cycle4.htm\nSuite du texte';
    assert.deepStrictEqual(Albert.liensInconnus('https://www.education.gouv.fr/bo/Hebdo12/programme-cycle4.htm', [pdf]), []);
    assert.deepStrictEqual(Albert.liensInconnus('https://www.education.gouv.fr/bo/Hebdo12/autre.htm', [pdf]).length, 1);
    assert.deepStrictEqual(Albert.liensInconnus('https://www.insee.fr', ['https://www.insee.fr/fr/statistiques/1']), []);
    assert.deepStrictEqual(Albert.liensInconnus('https://insee.fr', ['https://data.insee.fr/1']), ['https://insee.fr']);
});

test('liensInconnus : liens en www, ponctuation collée, échappements', () => {
    assert.deepStrictEqual(Albert.liensInconnus('www.invente.example/page et [ici](www.invente.example/p2).', []), ['www.invente.example/page', 'www.invente.example/p2']);
    for (const connu of [';https://a.fr/x_b;Pau', ',https://a.fr/x_b,Pau', '\u00abhttps://a.fr/x_b\u00bb', '\u201chttps://a.fr/x_b\u201d', '\\url{https://a.fr/x_b}']) {
        assert.deepStrictEqual(Albert.liensInconnus('https://a.fr/x_b', [connu]), [], connu);
    }
    for (const ecrit of ['https://a.fr/x_b\u00bb', 'https://a.fr/x_b\u2026', 'https://a.fr/x_b[1]', 'https://a.fr/x\\_b']) {
        assert.deepStrictEqual(Albert.liensInconnus(ecrit, ['https://a.fr/x_b']), [], ecrit);
    }
    assert.deepStrictEqual(Albert.liensInconnus('https://a.fr/?p=1&q=2', ['<a href="https://a.fr/?p=1&amp;q=2">']), []);
    assert.deepStrictEqual(Albert.liensInconnus('https://a.fr/\u00e9', ['https://a.fr/e\u0301']), []);
});

test('liensInconnus : fausses pages de l\'État, adresse vide, accents graves dépareillés', () => {
    assert.deepStrictEqual(Albert.liensInconnus('https://evil.fr?a.gouv.fr https://evil.fr#.gouv.fr/', []), ['https://evil.fr?a.gouv.fr', 'https://evil.fr#.gouv.fr/']);
    assert.deepStrictEqual(Albert.liensInconnus('https://... et www.', ['bonjour']), []);
    assert.deepStrictEqual(Albert.liensInconnus('`` ` `` https://invente.fr/x `b`', []), ['https://invente.fr/x']);
});

test('liensInconnus : une adresse plus longue ou un autre domaine ne valent pas preuve', () => {
    for (const connu of ['https://a.fr/x/y', 'https://a.fr/xy', 'https://a.fr/x?p=1', 'https://b-a.fr/x', 'https://b.a.fr/x', 'moi@a.fr/x']) {
        assert.deepStrictEqual(Albert.liensInconnus('https://a.fr/x', [connu]), ['https://a.fr/x'], connu);
    }
    for (const connu of ['a.fr/x.', '(https://www.a.fr/x/)', '"http://a.fr/x#haut"', 'https://a.fr/xy puis https://a.fr/x']) {
        assert.deepStrictEqual(Albert.liensInconnus('https://a.fr/x', [connu]), [], connu);
    }
});

test('liensInconnus : rapide sur de grosses sources, même sans espaces', () => {
    const source = 'Le programme, page www.exemple.fr/a-b-c. '.repeat(6000) + 'a-'.repeat(100000) + 'x'.repeat(100000) + '%C3%89'.repeat(20000) + 'a.'.repeat(50000);
    const debut = performance.now();
    assert.deepStrictEqual(Albert.liensInconnus('https://x.fr/1 https://exemple.fr/a-b-c', [source]), ['https://x.fr/1']);
    assert.ok(performance.now() - debut < 500);
});
