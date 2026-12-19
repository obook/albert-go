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
const { SAFARI_ANCIEN, servir, ouvrir } = require('./outils.js');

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
            return route.abort();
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
            { nom: 'Date', type: 'date', ignorees: [] }, { nom: 'Double', type: 'nombre', ignorees: [] }, { nom: 'Réussite', type: 'nombre', ignorees: [] }],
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
