/*
 * tools/tableur/lecture-tableur.js
 * Du fichier .csv, .tsv, .xlsx ou .ods à des tables dont chaque colonne a un
 * type : nombre, date ou texte.
 *
 * La bibliothèque garde le texte d'un CSV tel quel ; celui d'un classeur est
 * réécrit en CSV, chaque feuille sous une ligne "=== Feuille : Nom ===".
 * L'idée de types devinés puis interrogés par le code vient de Conversations
 * (DINUM), https://github.com/suitenumerique/conversations.
 * Complété par tableur.js (description et requêtes).
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

/** Nombre français ou anglais : milliers séparés par une espace, virgule ou point décimal. */
const NOMBRES = [',', '.'].map(d => new RegExp('^([+-]?)(\\d{1,3}(?: \\d{3})+|\\d+)(?:\\' + d + '(\\d+))?(?: ?[€%])?$'));

/** Date jj/mm/aaaa, jj/mm/aa ou ISO, avec une heure facultative. */
const DATE_FR = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?:[ T](\d{1,2}):(\d{2})(?::\d{2})?)?$/;
const DATE_ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?$/;

/** Cases sans note dans une colonne de nombres, sans casse, ni accents, ni point final. */
const SANS_VALEUR = new Set(['abs', 'absent', 'absente', 'disp', 'dispense', 'dispensee', 'nn', 'n.n', 'n/a', '-']);

/** Erreur de formule laissée dans une case : #DIV/0!, #N/A, #VALEUR!... */
const ERREUR_FORMULE = /^#[A-ZÀ-Ý0-9\/ ]+[!?]?$/;

/** Notation scientifique, exposant signé : "3E1" et "5E2" sont des classes, pas des nombres. */
const SCIENTIFIQUE = /^[+-]?\d+(?:[.,]\d+)?E[+-]\d+$/i;

/** Espaces de noms d'un .ods et des liens d'un .xlsx. */
const XML_TABLE = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';
const XML_BUREAU = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0';
const XML_RELATION = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** Jours entre l'origine des dates d'Excel (30/12/1899) ou du calendrier 1904 et 1970. */
const ORIGINE_1900 = 25569;
const ORIGINE_1904 = 24107;
const MINUTES_PAR_JOUR = 1440;

/** Au-delà, des chiffres sont un identifiant (SIRET avec clé, numéro de carte), pas une quantité. */
const CHIFFRES_MAX = 15;

/** Texte comparable : sans casse, ni accents, ni espaces autour. */
const simplifier = (texte) => String(texte).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Case qui remplace une note (Abs, Disp, -) ou erreur de formule. */
const sansValeur = c => SANS_VALEUR.has(simplifier(c).replace(/\.$/, '')) || ERREUR_FORMULE.test(c);

const Tableur = {
    /** Taille maximale du texte d'un tableur, en caractères : rien ne part au modèle, seul le stockage compte. */
    TEXTE_MAX: 1000000,

    /** Séparateurs reconnus ; à égalité, le premier l'emporte. */
    SEPARATEURS: [';', '\t', '|', ','],

    /**
     * Indique si un fichier est un tableur, d'après son extension.
     *
     * @param {string} nom - Nom du fichier.
     * @returns {boolean}
     */
    estTableur(nom) {
        return /\.(csv|tsv|xlsx|ods)$/i.test(nom);
    },

    /**
     * Texte d'un CSV : UTF-8, UTF-16 ("Texte Unicode" d'Excel) ou, à défaut,
     * windows-1252, celui d'Excel en français.
     *
     * @param {ArrayBuffer} octets - Contenu du fichier.
     * @returns {string}
     */
    decoder(octets) {
        const debut = new Uint8Array(octets, 0, Math.min(2, octets.byteLength));
        if (debut[0] === 0xFF && debut[1] === 0xFE) {
            return new TextDecoder('utf-16le').decode(octets);
        }
        try {
            return new TextDecoder('utf-8', { fatal: true }).decode(octets);
        } catch (err) {
            return new TextDecoder('windows-1252').decode(octets);
        }
    },

    /**
     * Séparateur d'un CSV : celui que contient le plus grand nombre des premières lignes.
     *
     * @param {string} texte - Contenu du fichier.
     * @returns {string}
     */
    separateur(texte) {
        const lignes = texte.split('\n', 20);
        const presence = this.SEPARATEURS.map(s => lignes.filter(l => l.includes(s)).length);
        return this.SEPARATEURS[presence.indexOf(Math.max(...presence))];
    },

    /**
     * Cases d'un CSV, ligne par ligne.
     *
     * @param {string} texte - Contenu du fichier.
     * @param {string} [separateur] - Deviné par défaut.
     * @returns {string[][]}
     */
    lireCsv(texte, separateur = this.separateur(texte)) {
        const lignes = [];
        let ligne = [];
        /* Une case : entre guillemets (doublés à l'intérieur), ou sans ; puis ce qui la ferme. */
        const fin = separateur === '|' ? '\\|' : separateur;
        const motif = new RegExp('(?:"([^"]*(?:""[^"]*)*)"|([^' + fin + '\\r\\n]*))[^' + fin + '\\r\\n]*(' + fin + '|\\r?\\n|\\r|$)', 'y');
        while (motif.lastIndex < texte.length) {
            const [, guillemets, simple, ferme] = motif.exec(texte);
            ligne.push(guillemets === undefined ? simple : guillemets.replace(/""/g, '"'));
            if (ferme !== separateur) {
                lignes.push(ligne);
                ligne = [];
            } else if (motif.lastIndex === texte.length) {
                /* Séparateur en toute fin de fichier : une dernière case, vide. */
                lignes.push([...ligne, '']);
                ligne = [];
            }
        }
        return lignes;
    },

    /**
     * Nombre écrit dans une case.
     *
     * @param {string} texte - Contenu de la case.
     * @param {RegExp} motif - Entrée de NOMBRES.
     * @returns {?number} null si ce n'en est pas un : texte, code à zéro initial, identifiant.
     */
    lireNombre(texte, motif) {
        if (SCIENTIFIQUE.test(texte)) {
            return Number(texte.replace(',', '.'));
        }
        const trouve = motif.exec(texte.replace(/[\u00a0\u202f]/g, ' '));
        if (!trouve) {
            return null;
        }
        const entier = trouve[2].replace(/ /g, '');
        if ((entier.length > 1 && entier[0] === '0' && !trouve[3]) || entier.length > CHIFFRES_MAX) {
            return null;
        }
        return Number(trouve[1] + entier + '.' + (trouve[3] || '0'));
    },

    /**
     * Date écrite dans une case.
     *
     * @param {string} texte - Contenu de la case.
     * @returns {?string} AAAA-MM-JJ, suivi de HH:MM s'il y a une heure ; null si ce n'est pas une date.
     */
    lireDate(texte) {
        const fr = DATE_FR.exec(texte);
        const iso = DATE_ISO.exec(texte);
        if (!fr && !iso) {
            return null;
        }
        const [, a, b, c, heure, minute] = fr || iso;
        const [annee, mois, jour] = fr ? [c.length === 2 ? '20' + c : c, b.padStart(2, '0'), a.padStart(2, '0')] : [a, b, c];
        const date = annee + '-' + mois + '-' + jour;
        const valide = new Date(date + 'T00:00:00Z');
        /* Le 31/02 passe à mars : la date relue n'est plus la même. */
        if (Number.isNaN(valide.getTime()) || valide.toISOString().slice(0, 10) !== date) {
            return null;
        }
        return heure ? date + ' ' + heure.padStart(2, '0') + ':' + minute : date;
    },

    /**
     * Type d'une colonne et valeurs converties.
     *
     * @param {string[]} cases - Cases de la colonne, '' pour une case vide.
     * @returns {{type: string, ignorees: string[], valeurs: Array<number|string|null>}}
     */
    typerColonne(cases) {
        const notes = cases.filter(c => c && !sansValeur(c));
        for (const motif of notes.length ? NOMBRES : []) {
            if (notes.every(c => this.lireNombre(c, motif) !== null)) {
                return {
                    type: 'nombre',
                    ignorees: [...new Set(cases.filter(c => c && sansValeur(c)))],
                    valeurs: cases.map(c => (c && !sansValeur(c) ? this.lireNombre(c, motif) : null))
                };
            }
        }
        const remplies = cases.filter(Boolean);
        const date = remplies.length > 0 && remplies.every(c => this.lireDate(c) !== null);
        return { type: date ? 'date' : 'texte', ignorees: [], valeurs: cases.map(c => (c && date ? this.lireDate(c) : c || null)) };
    },

    /**
     * Table typée, ou null si le tableau est vide.
     *
     * L'en-tête est la première ligne remplie au moins à moitié : un titre au-dessus est sauté.
     *
     * @param {string} nom - Nom de la table.
     * @param {string[][]} brutes - Cases, ligne par ligne.
     * @returns {?{nom: string, colonnes: {nom: string, type: string, ignorees: string[]}[], lignes: Array[]}}
     */
    typer(nom, brutes) {
        const pleines = brutes.map(l => l.map(c => c.trim())).filter(l => l.some(Boolean));
        const largeur = pleines.reduce((max, l) => Math.max(max, l.findLastIndex(Boolean) + 1), 0);
        if (!largeur) {
            return null;
        }
        const debut = Math.max(0, pleines.findIndex(l => l.filter(Boolean).length >= largeur / 2));
        const entetes = [];
        for (let i = 0; i < largeur; i++) {
            entetes.push(this.nomLibre(pleines[debut][i] || 'colonne ' + (i + 1), entetes));
        }
        const donnees = pleines.slice(debut + 1);
        const colonnes = entetes.map((entete, i) => ({ nom: entete, ...this.typerColonne(donnees.map(l => l[i] || '')) }))
            /* Colonne de mise en page, sans nom ni valeur. */
            .filter((c, i) => pleines[debut][i] || c.valeurs.some(v => v !== null));
        return {
            nom: nom,
            colonnes: colonnes.map(({ valeurs, ...c }) => c),
            lignes: donnees.map((_, n) => colonnes.map(c => c.valeurs[n]))
        };
    },

    /**
     * Nom suivi d'un numéro s'il est déjà pris, sans tenir compte de la casse ni des accents.
     *
     * @param {string} nom - Nom voulu.
     * @param {string[]} pris - Noms déjà donnés.
     * @returns {string}
     */
    nomLibre(nom, pris) {
        const occupes = new Set(pris.map(simplifier));
        let libre = nom;
        for (let n = 2; occupes.has(simplifier(libre)); n++) {
            libre = nom + ' (' + n + ')';
        }
        return libre;
    },

    /** Feuilles déjà lues : { texte, feuilles } par document. La jauge et chaque question les relisent. */
    lues: new WeakMap(),

    /**
     * Feuilles remplies d'un tableur, gardées tant que son texte ne change pas.
     *
     * @param {{nom: string, texte: string}} doc - Tableur de la bibliothèque.
     * @returns {Object[]} Tables de typer.
     */
    feuilles(doc) {
        const gardees = this.lues.get(doc);
        if (gardees && gardees.texte === doc.texte) {
            return gardees.feuilles;
        }
        const base = doc.nom.replace(/\.[^.]+$/, '');
        /* Classeur : [avant la première feuille, nom, texte, nom, texte...]. */
        const [seul, ...suite] = doc.texte.split(/^=== Feuille : (.*) ===$/m);
        const parties = suite.length ? [] : [[base, this.lireCsv(seul)]];
        for (let i = 0; i < suite.length; i += 2) {
            parties.push([suite.length > 2 ? base + ' (' + suite[i] + ')' : base, this.lireCsv(suite[i + 1], ',')]);
        }
        const feuilles = parties.map(([nom, lignes]) => this.typer(nom, lignes)).filter(Boolean);
        this.lues.set(doc, { texte: doc.texte, feuilles: feuilles });
        return feuilles;
    },

    /**
     * Tables de plusieurs tableurs : une par CSV, une par feuille d'un classeur.
     *
     * @param {{nom: string, texte: string}[]} documents - Tableurs de la bibliothèque.
     * @returns {Object[]} Tables de typer, aux noms distincts.
     */
    tables(documents) {
        const tables = [];
        for (const table of documents.flatMap(d => this.feuilles(d))) {
            tables.push({ ...table, nom: this.nomLibre(table.nom, tables.map(x => x.nom)) });
        }
        return tables;
    },

    /**
     * Indique si un format de nombre d'un .xlsx est une date ou une heure.
     *
     * @param {number} id - Identifiant du format.
     * @param {string} [code] - Son code, pour un format propre au classeur.
     * @returns {boolean}
     */
    formatDate(id, code) {
        if (code === undefined) {
            return (id >= 14 && id <= 22) || id === 45 || id === 47;
        }
        /* Hors des textes entre guillemets, des couleurs entre crochets et des caractères échappés. */
        return code !== 'General' && /[ydhs]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''));
    },

    /**
     * Date d'un .xlsx, comptée en jours.
     *
     * @param {number} jours - Valeur de la case.
     * @param {number} origine - ORIGINE_1900 ou ORIGINE_1904.
     * @returns {string} AAAA-MM-JJ, AAAA-MM-JJ HH:MM ou HH:MM pour une heure seule.
     */
    dateExcel(jours, origine) {
        const minutes = Math.round(jours * MINUTES_PAR_JOUR);
        const iso = new Date((minutes - origine * MINUTES_PAR_JOUR) * 60000).toISOString();
        const heure = minutes % MINUTES_PAR_JOUR ? iso.slice(11, 16) : '';
        return jours < 1 ? iso.slice(11, 16) : [iso.slice(0, 10), heure].filter(Boolean).join(' ');
    },

    /** Nombre d'un classeur, sans les décimales parasites du calcul binaire (0.30000000000000004). */
    nombreClasseur(valeur, pourcentage = false) {
        const net = String(Number((Number(valeur) * (pourcentage ? 100 : 1)).toPrecision(CHIFFRES_MAX)));
        return pourcentage ? net + '%' : net;
    },

    /**
     * Feuilles d'un .xlsx.
     *
     * @param {function(string): Promise<Document>} xml - Lit un fichier XML de l'archive.
     * @returns {Promise<{nom: string, lignes: string[][]}[]>}
     */
    async feuillesXlsx(xml) {
        const enfants = (noeud, balise) => [...noeud.getElementsByTagNameNS('*', balise)];
        const classeur = await xml('xl/workbook.xml');
        const liens = new Map(enfants(await xml('xl/_rels/workbook.xml.rels'), 'Relationship').map(r => [r.getAttribute('Id'), r]));
        /* Absents d'un classeur sans texte ou sans mise en forme. */
        const chaines = await xml('xl/sharedStrings.xml').catch(() => null);
        const styles = await xml('xl/styles.xml').catch(() => null);
        /* Textes d'une case : ses <t>, sauf la prononciation du japonais (rPh). */
        const texte = noeud => enfants(noeud, 't').filter(x => x.parentNode.localName !== 'rPh').map(x => x.textContent).join('');
        const textes = chaines ? enfants(chaines, 'si').map(texte) : [];
        const codes = new Map(styles ? enfants(styles, 'numFmt').map(f => [f.getAttribute('numFmtId'), f.getAttribute('formatCode')]) : []);
        const formats = (styles ? enfants(styles, 'cellXfs').flatMap(x => enfants(x, 'xf')) : []).map((xf) => {
            const id = xf.getAttribute('numFmtId') || '0';
            const code = codes.get(id);
            return { date: this.formatDate(Number(id), code), pourcentage: code === undefined ? ['9', '10'].includes(id) : code.includes('%') };
        });
        const reglages = enfants(classeur, 'workbookPr')[0];
        const origine = reglages && ['1', 'true'].includes(reglages.getAttribute('date1904')) ? ORIGINE_1904 : ORIGINE_1900;
        const valeur = (c) => {
            const type = c.getAttribute('t');
            const v = enfants(c, 'v')[0];
            if (type === 'inlineStr') {
                return texte(c);
            }
            if (!v) {
                return '';
            }
            if (type === 's') {
                return textes[Number(v.textContent)] || '';
            }
            if (type && type !== 'n') {
                return type === 'b' ? String(v.textContent === '1') : v.textContent;
            }
            const format = formats[Number(c.getAttribute('s') || 0)] || {};
            return format.date ? this.dateExcel(Number(v.textContent), origine) : this.nombreClasseur(v.textContent, format.pourcentage);
        };
        const feuilles = [];
        for (const feuille of enfants(classeur, 'sheet')) {
            const lien = liens.get(feuille.getAttributeNS(XML_RELATION, 'id'));
            /* Une feuille de graphique n'a pas de cases. */
            if (!lien || !lien.getAttribute('Type').endsWith('/worksheet')) {
                continue;
            }
            const cible = lien.getAttribute('Target');
            const page = await xml(cible.startsWith('/') ? cible.slice(1) : 'xl/' + cible);
            const lignes = enfants(page, 'row').map((row) => {
                const ligne = [];
                for (const c of enfants(row, 'c')) {
                    /* "AB12" : colonne 28. Sans adresse, la case suit la précédente. */
                    const lettres = /^[A-Z]+/.exec(c.getAttribute('r') || '');
                    const rang = lettres ? [...lettres[0]].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : ligne.length;
                    const contenu = valeur(c);
                    if (contenu) {
                        ligne[rang] = contenu;
                    }
                }
                return Array.from(ligne, x => x || '');
            });
            feuilles.push({ nom: feuille.getAttribute('name'), lignes: lignes });
        }
        return feuilles;
    },

    /**
     * Feuilles d'un .ods.
     *
     * Une case ou une ligne répétée n'est recopiée que si elle est remplie ou suivie d'une
     * case remplie : LibreOffice complète chaque feuille par un million de lignes vides.
     *
     * @param {function(string): Promise<Document>} xml - Lit un fichier XML de l'archive.
     * @returns {Promise<{nom: string, lignes: string[][]}[]>}
     */
    async feuillesOds(xml) {
        const valeur = (c) => {
            const brut = c.getAttributeNS(XML_BUREAU, 'value');
            const type = c.getAttributeNS(XML_BUREAU, 'value-type');
            if (type === 'float' || type === 'currency' || type === 'percentage') {
                return this.nombreClasseur(brut, type === 'percentage');
            }
            if (type === 'date') {
                return c.getAttributeNS(XML_BUREAU, 'date-value').replace('T', ' ');
            }
            if (type === 'time') {
                const duree = /^PT(\d+)H(\d+)M/.exec(c.getAttributeNS(XML_BUREAU, 'time-value'));
                return duree ? duree[1].padStart(2, '0') + ':' + duree[2].padStart(2, '0') : '';
            }
            /* Paragraphes de la case seulement : un commentaire a les siens, plus bas. */
            return [...c.children].filter(p => p.localName === 'p').map(p => p.textContent).join('\n');
        };
        const repetition = (noeud, sens) => Number(noeud.getAttributeNS(XML_TABLE, 'number-' + sens + '-repeated') || 1);
        const racine = await xml('content.xml');
        return [...racine.getElementsByTagNameNS(XML_TABLE, 'table')].map((feuille) => {
            const lignes = [];
            for (const row of feuille.getElementsByTagNameNS(XML_TABLE, 'table-row')) {
                const ligne = [];
                let vides = 0;
                for (const c of row.children) {
                    if (!['table-cell', 'covered-table-cell'].includes(c.localName)) {
                        continue;
                    }
                    const contenu = valeur(c);
                    if (contenu) {
                        ligne.push(...Array(vides).fill(''), ...Array(repetition(c, 'columns')).fill(contenu));
                        vides = 0;
                    } else {
                        vides += repetition(c, 'columns');
                    }
                }
                /* Une ligne vide ne sert pas : typer les saute. */
                for (let n = ligne.length ? repetition(row, 'rows') : 0; n > 0; n--) {
                    lignes.push(ligne);
                }
            }
            return { nom: feuille.getAttributeNS(XML_TABLE, 'name'), lignes: lignes };
        });
    },

    /**
     * Texte CSV d'un classeur, chaque feuille remplie sous sa ligne "=== Feuille : Nom ===".
     *
     * @param {File} fichier - Classeur .xlsx ou .ods.
     * @returns {Promise<string>} Cases séparées par des virgules, point décimal, dates ISO ; vide s'il n'y a rien.
     * @throws {Error} Si l'archive est illisible.
     */
    async lireClasseur(fichier) {
        const donnees = await fichier.arrayBuffer();
        const xml = async nom => new DOMParser().parseFromString(await lireDansZip(donnees, nom), 'application/xml');
        const feuilles = /\.ods$/i.test(fichier.name) ? await this.feuillesOds(xml) : await this.feuillesXlsx(xml);
        const ecrire = c => (/[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c);
        return feuilles.filter(f => f.lignes.some(l => l.some(Boolean)))
            .map(f => '=== Feuille : ' + f.nom + ' ===\n' + f.lignes.map(l => l.map(ecrire).join(',')).join('\n')).join('\n');
    }
};

/* Export pour les tests Node ; ignoré dans le navigateur. */
if (typeof module !== 'undefined') {
    const { Statistiques } = require('../calcul/nombres.js');
    Object.assign(globalThis, { Tableur, Statistiques, simplifier, sansValeur, NOMBRES });
    require('./tableur.js');
    module.exports = Tableur;
}
