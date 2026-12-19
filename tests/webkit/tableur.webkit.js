/*
 * webkit/tableur.webkit.js
 * Tableurs dans WebKit : lecture des .csv, .xlsx et .ods déposés dans la
 * bibliothèque, puis question à laquelle Albert répond par l'outil tableur.
 *
 * Lancement : node --test tests/webkit/tableur.webkit.js (Playwright, voir outils.js).
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { webkit, devices } = require('playwright');
const { SAFARI_ANCIEN, servir, ouvrir, refuser } = require('./outils.js');

const FIXTURES = path.join(__dirname, '..', 'fixtures');

/**
 * Ouvre la page avec un Albert simulé : les fiches de lecture reçoivent un guide vide,
 * les autres appels les messages de la file, dans l'ordre.
 *
 * @param {Object} t - Contexte du test, pour fermer navigateur et serveur.
 * @param {Object[]} [file] - Champs message des réponses d'Albert.
 * @returns {Promise<{page: Object, requetes: Object[], guides: Object[]}>} Onglet et corps des requêtes reçues.
 */
async function lancer(t, file = []) {
    const serveur = await servir();
    const origine = 'http://127.0.0.1:' + serveur.address().port;
    const navigateur = await webkit.launch();
    t.after(async () => {
        await navigateur.close();
        serveur.close();
    });
    const contexte = await navigateur.newContext({ ...devices['iPad (gen 7)'], serviceWorkers: 'block', locale: 'fr-FR' });
    const requetes = [];
    const guides = [];
    await contexte.route((url) => url.origin !== origine, (route) => {
        if (!route.request().url().endsWith('/chat/completions')) {
            return refuser(route);
        }
        const corps = route.request().postDataJSON();
        if (corps.response_format) {
            guides.push(corps);
            return route.fulfill({ json: { choices: [{ message: { content: JSON.stringify({ resume: 'R.', themes: [], questions: [] }) } }] } });
        }
        requetes.push(corps);
        return route.fulfill({ json: { choices: [{ message: { role: 'assistant', ...file.shift() }, finish_reason: 'stop' }] } });
    });
    await contexte.addInitScript(SAFARI_ANCIEN);
    await contexte.addInitScript(() => {
        localStorage.setItem('albert-go.cle', 'sk-test');
        sessionStorage.setItem('albert-go.cle', 'sk-test');
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (err) => erreurs.push(String(err)));
    t.after(() => assert.deepStrictEqual(erreurs, []));
    await ouvrir(page, origine + '/');
    return { page, requetes, guides };
}

/** Dépose des fichiers dans la bibliothèque et attend la fin de leur lecture. */
async function deposer(page, fichiers) {
    await page.evaluate(() => $('bibliotheque').open || $('ouvrir-bibliotheque').click());
    await page.setInputFiles('#fichier-sources', fichiers);
    await page.waitForFunction(() => !depotEnCours && !guidesEnCours.size);
}

test('iPad (WebKit) : un .xlsx et un .ods donnent les mêmes tables, un CSV de Windows garde ses accents', async (t) => {
    const { page } = await lancer(t);
    await deposer(page, [path.join(FIXTURES, 'notes.xlsx'), path.join(FIXTURES, 'notes.ods')]);
    await deposer(page, [{ name: 'ancien.csv', mimeType: 'text/csv', buffer: Buffer.from('Élève;Note\r\nZoé;12,5\r\n', 'latin1') }]);
    const [xlsx, ods, csv] = await page.evaluate(() => bibliotheque.map(d => Tableur.tables([d])));
    assert.deepStrictEqual(xlsx, [{
        nom: 'notes (Trimestre 1)',
        colonnes: [{ nom: 'Élève', type: 'texte', ignorees: [] }, { nom: 'Note', type: 'nombre', ignorees: ['Abs'] },
            { nom: 'Date', type: 'date', ignorees: [] }, { nom: 'Double', type: 'nombre', ignorees: [] }, { nom: 'Réussite', type: 'nombre', ignorees: [], unite: '%' }],
        lignes: [['Zoé, "Z"', 12.5, '2026-01-05', 25, 80], ['Léo', null, '2026-01-12', null, 7], ['Ana', 8, '2026-01-13', 16, null]]
    }, {
        nom: 'notes (Trimestre 2)',
        colonnes: [{ nom: 'Élève', type: 'texte', ignorees: [] }, { nom: 'Note', type: 'nombre', ignorees: [] }],
        lignes: [['Zoé', 14]]
    }]);
    assert.deepStrictEqual(ods, xlsx);
    assert.deepStrictEqual(csv[0].lignes, [['Zoé', 12.5]]);
});

test('iPad (WebKit) : classeur d\'Excel (dates de 1904, heures, textes en ligne, erreurs) et .ods aux lignes vides répétées', async (t) => {
    const { page } = await lancer(t);
    const resultat = await page.evaluate(async () => {
        const fichier = (nom, entrees) => new File([Rendu.zip(entrees.map(([n, x]) => ({ nom: n, octets: new TextEncoder().encode(x) })))], nom);
        const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
        const excel = fichier('e.xlsx', [
            ['xl/workbook.xml', '<workbook ' + ns + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr date1904="1"/><sheets><sheet name="A" r:id="r1"/></sheets></workbook>'],
            ['xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://x/worksheet" Target="/xl/worksheets/s.xml"/></Relationships>'],
            ['xl/styles.xml', '<styleSheet ' + ns + '><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="20"/></cellXfs></styleSheet>'],
            ['xl/worksheets/s.xml', '<worksheet ' + ns + '><sheetData><row><c r="A1" t="inlineStr"><is><t>Le</t></is></c><c r="B1" t="inlineStr"><is><r><t>He</t></r><r><t>ure</t></r></is></c><c r="D1" t="str"><v>Taux</v></c></row>'
                + '<row><c r="A2" s="1"><v>1</v></c><c r="B2" s="2"><v>0.354166666666667</v></c><c r="D2"><v>0.30000000000000004</v></c></row>'
                + '<row><c r="A3" s="1"><v>366</v></c><c r="B3" s="2"><v>0.5</v></c><c r="D3" t="e"><v>#DIV/0!</v></c></row></sheetData></worksheet>']
        ]);
        const vide = '<table:table-row table:number-rows-repeated="1048000"><table:table-cell table:number-columns-repeated="16384"/></table:table-row>';
        const ligne = (v) => '<table:table-row><table:table-cell office:value-type="string"><text:p>' + v + '</text:p></table:table-cell><table:table-cell table:number-columns-repeated="16383"/></table:table-row>';
        const ods = fichier('r.ods', [['content.xml', '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><table:table table:name="F">'
            + ligne('Nom') + ligne('Zoé') + vide + '</table:table></office:document-content>']]);
        const debut = performance.now();
        const tables = Tableur.tables([{ nom: 'e.xlsx', texte: await Tableur.lireClasseur(excel) }, { nom: 'r.ods', texte: await Tableur.lireClasseur(ods) }]);
        return { tables: tables.map(x => [x.colonnes.map(c => c.nom), x.lignes]), duree: performance.now() - debut };
    });
    assert.deepStrictEqual(resultat.tables, [
        [['Le', 'Heure', 'Taux'], [['1904-01-02', '08:30', 0.3], ['1905-01-01', '12:00', null]]],
        [['Nom'], [['Zoé']]]
    ]);
    assert.ok(resultat.duree < 2000, 'lecture en ' + resultat.duree + ' ms');
});

test('iPad (WebKit) : un tableur trop long ou illisible est refusé avec la bonne raison', async (t) => {
    const { page } = await lancer(t);
    await deposer(page, [{ name: 'gros.csv', mimeType: 'text/csv', buffer: Buffer.from('a;b\n' + '1;2\n'.repeat(250001)) }]);
    assert.strictEqual(await page.textContent('#etat'), await page.evaluate(() => t('erreur.tableur-long')));
    await deposer(page, [{ name: 'faux.xlsx', mimeType: '', buffer: Buffer.from('pas un zip') }]);
    assert.ok((await page.textContent('#etat')).startsWith(await page.evaluate(() => t('erreur.document-illisible'))));
    assert.strictEqual(await page.evaluate(() => bibliotheque.length), 0);
});

/** Appel de l'outil tableur, tel que le rend Albert. */
const appelTableur = (requete) => ({ content: null, tool_calls: [{ id: 'a1', type: 'function', function: { name: 'tableur', arguments: JSON.stringify(requete) } }] });

const NOTES_CSV = { name: 'notes.csv', mimeType: 'text/csv', buffer: Buffer.from('Nom;Classe;Note\nZoé;3A;12,5\nLéo;3A;Abs\nAna;3B;8\nTom;3B;15\n') };

/** Pose une question et attend la réponse. */
async function demander(page, question) {
    await page.evaluate(() => $('bibliotheque').open && $('bibliotheque').close());
    await page.evaluate((q) => { $('saisie').value = q; return envoyer(); }, question);
}

test('iPad (WebKit) : Albert interroge le tableur coché sans recevoir ses lignes, et cite le PDF coché à côté', async (t) => {
    const { page, requetes, guides } = await lancer(t, [
        appelTableur({ groupes: [{ colonne: 'Classe' }], calculs: [{ fonction: 'moyenne', colonne: 'Note' }] }),
        { content: 'La 3B a 11,5 de moyenne. Le programme en parle [P1].' }
    ]);
    await deposer(page, [NOTES_CSV]);
    await deposer(page, [path.join(FIXTURES, 'programme.pdf')]);
    await demander(page, 'Quelle est la moyenne par classe ?');

    assert.strictEqual(requetes.length, 2);
    const [premiere, seconde] = requetes.map(r => JSON.stringify(r));
    assert.ok(requetes[0].tools.some(o => o.function.name === 'tableur'));
    assert.match(requetes[0].messages[0].content, /"notes"/);
    assert.ok(seconde.includes('11,5'));
    /* La question n'envoie aucun nom d'élève. */
    for (const envoi of [premiere, seconde]) {
        assert.doesNotMatch(envoi, /Zoé|Léo|Tom/);
    }
    /* Une seule fiche demandée à Albert, celle du PDF : la page écrit celle du tableur. */
    assert.strictEqual(guides.length, 1);
    assert.ok(!JSON.stringify(guides[0]).includes('notes'));
    assert.ok(await page.evaluate(() => bibliotheque.find(d => d.nom === 'notes.csv').guide.resume));
    const etat = await page.evaluate(() => {
        const recherches = conversation.at(-1).recherches;
        const premier = Albert.passagesSources([bibliotheque.find(d => d.nom === 'programme.pdf')])[0];
        const notes = [...document.querySelectorAll('.calculs')].map(n => n.textContent);
        return { passages: recherches.find(r => r.passages).passages, source: premier.nom, trace: notes.find(n => n.includes('notes')) };
    });
    assert.deepStrictEqual(etat.passages, ['programme.pdf']);
    assert.strictEqual(etat.source, 'programme.pdf');
    /* La trace dit ce qui a été lu, sans recopier le tableau. */
    assert.ok(etat.trace && !etat.trace.includes('|'), etat.trace);
});

test('iPad (WebKit) : sans tableur coché, ou outil éteint, l\'outil ne part pas', async (t) => {
    const { page, requetes } = await lancer(t, [{ content: 'a' }, { content: 'b' }]);
    const noms = r => (r.tools || []).map(o => o.function.name);
    await demander(page, 'Bonjour');
    assert.ok(!noms(requetes[0]).includes('tableur'));
    await deposer(page, [NOTES_CSV]);
    await page.evaluate(() => { reglages.tableur = false; });
    await demander(page, 'Quelle est la moyenne ?');
    assert.ok(!noms(requetes[1]).includes('tableur'));
    /* Outil éteint : le fichier part en texte, comme les autres sources. */
    assert.match(JSON.stringify(requetes[1]), /Zoé/);
});

test('iPad (WebKit) : un tableur joint à la question va dans la bibliothèque, qui reste en pause si elle l\'était', async (t) => {
    const { page } = await lancer(t);
    await page.evaluate(() => mettreEnPause(true));
    await page.setInputFiles('#fichier', [NOTES_CSV]);
    await page.waitForFunction(() => !depotEnCours && bibliotheque.length === 1);
    assert.deepStrictEqual(await page.evaluate(() => ({ piece: pieceJointe, coches: sourcesProjet, envoyees: sourcesEnvoyees().length })),
        { piece: null, coches: ['notes.csv'], envoyees: 0 });
    /* Les autres sources cochées ne repartent pas sans qu'on l'ait demandé : le message dit de réactiver. */
    assert.ok(await page.evaluate(() => document.body.innerText.includes(t('toast.tableur-pause', { nom: 'notes.csv' }))));
    /* Reformuler n'a pas de bibliothèque : le texte est joint à la demande. */
    await page.evaluate(() => choisirOutil('reformuler'));
    await page.setInputFiles('#fichier', [path.join(FIXTURES, 'notes.ods')]);
    await page.waitForFunction(() => pieceJointe);
    assert.match(await page.evaluate(() => pieceJointe.texte), /Trimestre 1/);
    /* Joint à la demande, il part en entier : au-delà de la limite d'un texte, le refus se voit. */
    await page.setInputFiles('#fichier', [{ name: 'long.csv', mimeType: 'text/csv', buffer: Buffer.from('a;b\n' + '1;2\n'.repeat(75000)) }]);
    await page.waitForFunction(() => $('etat').textContent === t('erreur.document-long'), null, { timeout: 5000 });
    assert.strictEqual(await page.evaluate(() => pieceJointe), null);
});

test('iPad (WebKit) : le graphique du résultat se dessine sous la réponse, même avec des noms difficiles', async (t) => {
    const { page } = await lancer(t, [
        appelTableur({ groupes: [{ colonne: 'Classe' }], calculs: [{ fonction: 'moyenne', colonne: 'Note "T1" [sur 20]' }], graphique: { type: 'barres', titre: 'Moyennes; "bilan" (T1)' } }),
        { content: 'Voici les moyennes.' }
    ]);
    await deposer(page, [{ name: 'n.csv', mimeType: 'text/csv', buffer: Buffer.from('Classe;"Note ""T1"" [sur 20]"\n"3""A"" <b>";12\n3B (latin), <i>;8\n3B (latin), <i>;9\n') }]);
    await demander(page, 'Trace les moyennes par classe.');
    await page.waitForSelector('#conversation svg[aria-roledescription=xychart], #fil svg[aria-roledescription=xychart], main svg[aria-roledescription=xychart]', { timeout: 10000 });
    assert.strictEqual(await page.locator('.erreur-diagramme').count(), 0);
});

test('iPad (WebKit) : cellules fusionnées, feuille masquée, formule sans valeur et durées d\'un classeur', async (t) => {
    const { page } = await lancer(t);
    const tables = await page.evaluate(async () => {
        const fichier = (nom, entrees) => new File([Rendu.zip(entrees.map(([n, x]) => ({ nom: n, octets: new TextEncoder().encode(x) })))], nom);
        const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
        const texte = (r, v) => '<c r="' + r + '" t="inlineStr"><is><t>' + v + '</t></is></c>';
        const feuille = (contenu, suite = '') => '<worksheet ' + ns + '><sheetData>' + contenu + '</sheetData>' + suite + '</worksheet>';
        const excel = fichier('f.xlsx', [
            ['xl/workbook.xml', '<workbook ' + ns + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Notes" r:id="r1"/><sheet name="Secret" state="hidden" r:id="r2"/></sheets></workbook>'],
            ['xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://x/worksheet" Target="worksheets/a.xml"/><Relationship Id="r2" Type="http://x/worksheet" Target="worksheets/b.xml"/></Relationships>'],
            ['xl/styles.xml', '<styleSheet ' + ns + '><numFmts><numFmt numFmtId="164" formatCode="[h]:mm"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="46"/></cellXfs></styleSheet>'],
            ['xl/worksheets/a.xml', feuille('<row>' + texte('A1', 'Classe') + texte('B1', 'Note') + texte('C1', 'Double') + texte('D1', 'Heures') + '</row>'
                + '<row>' + texte('A2', '3A') + '<c r="B2"><v>10</v></c><c r="C2"><v>20</v></c><c r="D2" s="1"><v>1.5</v></c></row>'
                + '<row><c r="B3"><v>18</v></c><c r="C3"><f>B3*2</f></c><c r="D3" s="2"><v>0.3125</v></c></row>', '<mergeCells><mergeCell ref="A2:A3"/></mergeCells>')],
            ['xl/worksheets/b.xml', feuille('<row>' + texte('A1', 'Nom') + '</row><row>' + texte('A2', 'Zoé') + '</row>')]
        ]);
        const o = 'urn:oasis:names:tc:opendocument:xmlns:';
        const cellule = (v, suite = '') => '<table:table-cell office:value-type="string"' + suite + '><text:p>' + v + '</text:p></table:table-cell>';
        const note = v => '<table:table-cell office:value-type="float" office:value="' + v + '"/>';
        const ods = fichier('f.ods', [['content.xml', '<office:document-content xmlns:office="' + o + 'office:1.0" xmlns:table="' + o + 'table:1.0" xmlns:text="' + o + 'text:1.0" xmlns:style="' + o + 'style:1.0">'
            + '<office:automatic-styles><style:style style:name="m" style:family="table"><style:table-properties table:display="false"/></style:style></office:automatic-styles>'
            + '<table:table table:name="Notes"><table:table-row>' + cellule('Classe') + cellule('Note') + cellule('Double') + '</table:table-row>'
            + '<table:table-row>' + cellule('3A', ' table:number-rows-spanned="2"') + note(10) + note(20) + '</table:table-row>'
            + '<table:table-row><table:covered-table-cell/>' + note(18) + '<table:table-cell table:formula="of:=[.B3]*2"/></table:table-row></table:table>'
            + '<table:table table:name="Secret" table:style-name="m"><table:table-row>' + cellule('Nom') + '</table:table-row><table:table-row>' + cellule('Zoé') + '</table:table-row></table:table>'
            + '<table:table table:name="file:///home/x/y.ods"><table:table-source/><table:table-row>' + cellule('Nom') + '</table:table-row><table:table-row>' + cellule('Zoé') + '</table:table-row></table:table>'
            + '</office:document-content>']]);
        const lire = async f => Tableur.tables([{ nom: f.name, texte: await Tableur.lireClasseur(f) }]);
        return [await lire(excel), await lire(ods)];
    });
    for (const [classeur, largeur] of [[tables[0], 4], [tables[1], 3]]) {
        assert.strictEqual(classeur.length, 1);
        assert.deepStrictEqual(classeur[0].lignes, [['3A', 10, 20, 36], ['3A', 18, null, 7.5]].map(l => l.slice(0, largeur)));
        assert.strictEqual(classeur[0].colonnes[2].ignorees.length, 1);
    }
});

test('iPad (WebKit) : un tableur refusé n\'est pas annoncé dans la bibliothèque', async (t) => {
    const { page } = await lancer(t);
    await deposer(page, [NOTES_CSV]);
    await page.evaluate(() => $('bibliotheque').close());
    await page.setInputFiles('#fichier', [{ name: 'notes.csv', mimeType: 'text/csv', buffer: Buffer.from('a;b\n' + '1;2\n'.repeat(250001)) }]);
    await page.waitForFunction(() => !depotEnCours && $('etat').textContent);
    assert.strictEqual(await page.textContent('#etat'), await page.evaluate(() => t('erreur.tableur-long')));
    assert.ok(!(await page.evaluate(() => document.body.innerText.includes(t('toast.tableur-bibliotheque', { nom: 'notes.csv' })))));
});

test('iPad (WebKit) : le rappel du tableur suit chaque question sans entrer dans la discussion, et une réponse sans lecture le dit', async (t) => {
    const { page, requetes } = await lancer(t, [
        appelTableur({ calculs: [{ fonction: 'compte' }] }), { content: 'Il y a 4 élèves.' },
        { content: 'Il y a 5 élèves sous 10.' },
        { content: 'Avec plaisir.' },
        { content: 'Elle commence en 1789.' }
    ]);
    const rappel = await page.evaluate(() => t('tableur.rappel'));
    await deposer(page, [NOTES_CSV]);
    await demander(page, 'Combien d\'élèves ?');
    /* Sur la question, aussi quand l'appel d'outil et son résultat la suivent ; pas sur la rédaction finale. */
    assert.ok(requetes[0].messages.at(-1).content.includes(rappel));
    assert.strictEqual(requetes[1].messages.filter(m => m.role === 'user' && m.content.includes(rappel)).length, 1);
    assert.strictEqual(await page.locator('#fil .sans-tableur').count(), 0);

    await demander(page, 'Et sous 10 ?');
    assert.strictEqual(requetes[2].messages.filter(m => m.content && m.content.includes(rappel)).length, 1);
    assert.ok(!JSON.stringify(await page.evaluate(() => conversation)).includes(rappel));
    assert.ok(await page.locator('#fil .sans-tableur').isVisible());

    /* Aucun chiffre : rien à signaler. */
    await demander(page, 'Merci');
    assert.strictEqual(await page.locator('#fil .sans-tableur').count(), 1);

    /* Un chiffre sans rapport avec le tableur coché : rien non plus. */
    await demander(page, 'En quelle année la Révolution ?');
    assert.strictEqual(await page.locator('#fil .sans-tableur').count(), 1);
});

/* Deux feuilles fictives, réponses calculées à part : élèves (absents, moyenne par formule), dépenses (euros, ligne "Total"). */
test('iPad (WebKit) : classeur d\'essai, mêmes réponses en .xlsx et en .ods', async (t) => {
    const { page } = await lancer(t);
    for (const fichier of ['essai-tableur.xlsx', 'essai-tableur.ods']) {
        await page.evaluate(() => { bibliotheque = []; });
        await deposer(page, [path.join(FIXTURES, fichier)]);
        const reponses = await page.evaluate(() => {
            const tables = Tableur.tables(bibliotheque);
            const [eleves, depenses] = tables.map(x => x.nom);
            const compte = { calculs: [{ fonction: 'compte' }] };
            const montant = [{ fonction: 'compte' }, { fonction: 'somme', colonne: 'Montant' }];
            /* Sommes lues comme le modèle les reçoit : au plus dix chiffres. */
            const lire = requete => Tableur.interroger(tables, requete, 'fr').lignes.map(l => l.map(v => Tableur.ecrireValeur(v, 'fr')));
            return {
                classes: lire({ table: eleves, groupes: ['Classe'], calculs: [{ fonction: 'compte' }, { fonction: 'moyenne', colonne: 'Trimestre 1' }] }),
                sousDix: lire({ table: eleves, ...compte, filtres: [{ colonne: 'Trimestre 2', op: '<', valeur: 10 }] }),
                absents: lire({ table: eleves, ...compte, filtres: [{ colonne: 'Trimestre 1', op: 'vide' }] }),
                meilleur: lire({ table: eleves, colonnes: ['Prénom', 'Nom', 'Trimestre 2'], tri: [{ colonne: 'Trimestre 2', decroissant: true }], limite: 1 }),
                nes2011: lire({ table: eleves, ...compte, filtres: [{ colonne: 'Naissance', op: '=', valeur: '2011' }] }),
                total: lire({ table: depenses, calculs: montant }),
                services: lire({ table: depenses, groupes: ['Service'], calculs: montant.slice(1) }),
                impayees: lire({ table: depenses, calculs: montant, filtres: [{ colonne: 'Payé', op: '=', valeur: 'non' }] })
            };
        });
        assert.deepStrictEqual(reponses, {
            classes: [['3A', '8', '12,07'], ['3B', '8', '13,79'], ['3C', '8', '13,69']],
            sousDix: [['9']],
            absents: [['2']],
            meilleur: [['Oscar', 'Olivet', '18,5']],
            nes2011: [['8']],
            total: [['30', '30808,14']],
            services: [['Administration', '6052,87'], ['Cantine', '8829,38'], ['CDI', '8707,78'], ['Sciences', '7218,11']],
            impayees: [['5', '5252,73']]
        }, fichier);
    }
});
