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

/** Au-delà, des chiffres sont un identifiant (SIRET avec clé, numéro de carte), pas une quantité. */
const CHIFFRES_MAX = 15;

/** Texte comparable : sans casse, ni accents, ni espaces autour. */
const simplifier = (texte) => String(texte).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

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
        const absente = c => SANS_VALEUR.has(simplifier(c).replace(/\.$/, ''));
        const notes = cases.filter(c => c && !absente(c));
        for (const motif of notes.length ? NOMBRES : []) {
            if (notes.every(c => this.lireNombre(c, motif) !== null)) {
                return {
                    type: 'nombre',
                    ignorees: [...new Set(cases.filter(c => c && absente(c)))],
                    valeurs: cases.map(c => (c && !absente(c) ? this.lireNombre(c, motif) : null))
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
        const colonnes = entetes.map((entete, i) => ({ nom: entete, ...this.typerColonne(donnees.map(l => l[i] || '')) }));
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

    /**
     * Tables de plusieurs tableurs : une par CSV, une par feuille d'un classeur.
     *
     * @param {{nom: string, texte: string}[]} documents - Tableurs de la bibliothèque.
     * @returns {Object[]} Tables de typer, aux noms distincts.
     */
    tables(documents) {
        const tables = [];
        for (const { nom, texte } of documents) {
            const base = nom.replace(/\.[^.]+$/, '');
            /* Classeur : [avant la première feuille, nom, texte, nom, texte...]. */
            const [seul, ...feuilles] = texte.split(/^=== Feuille : (.*) ===$/m);
            const parties = feuilles.length ? [] : [[base, this.lireCsv(seul)]];
            for (let i = 0; i < feuilles.length; i += 2) {
                parties.push([feuilles.length > 2 ? base + ' (' + feuilles[i] + ')' : base, this.lireCsv(feuilles[i + 1], ',')]);
            }
            for (const [voulu, lignes] of parties) {
                const table = this.typer(this.nomLibre(voulu, tables.map(x => x.nom)), lignes);
                if (table) {
                    tables.push(table);
                }
            }
        }
        return tables;
    }
};

/* Export pour les tests Node ; ignoré dans le navigateur. */
if (typeof module !== 'undefined') {
    module.exports = Tableur;
}
