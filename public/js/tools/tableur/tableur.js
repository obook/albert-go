/*
 * tools/tableur/tableur.js
 * Description d'une table pour la consigne et requêtes du modèle : il remplit
 * des champs (filtres, groupes, calculs, tri), la page calcule.
 *
 * Un modèle compte et additionne mal des lignes lues dans son contexte : il ne
 * les reçoit pas, seulement les colonnes puis les résultats.
 * Complète l'objet Tableur de lecture-tableur.js, chargé avant lui.
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

/** Ordre de deux valeurs de même type ; "3e 2" avant "3e 10". */
const ORDRE_TEXTE = new Intl.Collator('fr', { numeric: true });
const comparer = (a, b) => (typeof a === 'number' ? a - b : ORDRE_TEXTE.compare(a, b));

/** Période d'une date ISO. */
const PERIODES = {
    annee: date => date.slice(0, 4),
    trimestre: date => date.slice(0, 4) + '-T' + Math.ceil(Number(date.slice(5, 7)) / 3),
    mois: date => date.slice(0, 7)
};

/** Calculs sur les cases remplies d'une colonne ; numerique : seulement sur des nombres. */
const FONCTIONS = {
    compte: { calculer: v => v.length },
    somme: { numerique: true, calculer: v => v.reduce((a, b) => a + b, 0) },
    moyenne: { numerique: true, calculer: v => v.reduce((a, b) => a + b, 0) / v.length },
    mediane: { numerique: true, calculer: v => Statistiques.calculer(v).mediane },
    min: { calculer: v => v.reduce((a, b) => (comparer(b, a) < 0 ? b : a)) },
    max: { calculer: v => v.reduce((a, b) => (comparer(b, a) > 0 ? b : a)) },
    distincts: { calculer: v => new Set(v.map(simplifier)).size }
};

/** Filtres : case remplie c, valeur voulue v, toutes deux comparables. */
const OPERATEURS = {
    '=': (c, v) => c === v,
    '!=': (c, v) => c !== v,
    '>': (c, v) => comparer(c, v) > 0,
    '>=': (c, v) => comparer(c, v) >= 0,
    '<': (c, v) => comparer(c, v) < 0,
    '<=': (c, v) => comparer(c, v) <= 0,
    parmi: null,
    contient: null,
    vide: null,
    rempli: null
};

Object.assign(Tableur, {
    /** Lignes rendues au plus au modèle. */
    LIMITE: 50,

    /** Valeurs d'une colonne de texte citées dans la description, au plus. */
    VALEURS_MAX: 10,

    /**
     * Champ de la requête ramené à une liste : les modèles écrivent parfois un objet seul,
     * un nom de colonne ou la liste en texte JSON.
     *
     * @param {*} champ - Valeur reçue.
     * @returns {Object[]} Objets ; un texte devient { colonne: texte }.
     */
    enListe(champ) {
        let valeur = champ ?? [];
        if (typeof valeur === 'string' && /^\s*[[{]/.test(valeur)) {
            valeur = JSON.parse(valeur);
        }
        return (Array.isArray(valeur) ? valeur : [valeur]).filter(x => x !== '').map(x => (typeof x === 'string' ? { colonne: x } : x));
    },

    /**
     * Entrée nommée d'une liste, sans tenir compte de la casse ni des accents.
     *
     * @param {string} nom - Nom écrit par le modèle.
     * @param {string[]} noms - Noms valables.
     * @param {string} cle - Message si le nom n'existe pas, avec {nom} et {noms}.
     * @returns {number} Rang dans noms.
     * @throws {Error} Si aucun ne correspond.
     */
    trouver(nom, noms, cle) {
        const rang = noms.findIndex(n => simplifier(n) === simplifier(nom ?? ''));
        if (rang < 0) {
            throw new Error(t(cle, { nom: String(nom ?? ''), noms: noms.map(n => '"' + n + '"').join(', ') }));
        }
        return rang;
    },

    /**
     * Table visée par la requête : la seule, ou celle qu'elle nomme.
     *
     * @param {Object[]} tables - Tables de Tableur.tables.
     * @param {string} [nom] - Nom écrit par le modèle, avec ou sans extension.
     * @returns {Object}
     */
    choisirTable(tables, nom) {
        if (tables.length === 1) {
            return tables[0];
        }
        return tables[this.trouver(String(nom ?? '').replace(/\.(csv|tsv|xlsx|ods)$/i, ''), tables.map(x => x.nom), 'tableur.table-inconnue')];
    },

    /**
     * Valeur d'un filtre, convertie au type de la colonne.
     *
     * @param {*} valeur - Valeur écrite par le modèle.
     * @param {{nom: string, type: string}} colonne - Colonne filtrée.
     * @returns {number|string}
     * @throws {Error} Si elle n'a pas le type de la colonne.
     */
    valeurFiltre(valeur, colonne) {
        const texte = String(valeur ?? '').trim();
        if (colonne.type === 'nombre') {
            const nombre = NOMBRES.map(motif => this.lireNombre(texte, motif)).find(n => n !== null);
            if (nombre === undefined) {
                throw new Error(t('tableur.pas-nombre', { valeur: texte, colonne: colonne.nom }));
            }
            return nombre;
        }
        if (colonne.type === 'date') {
            /* Une année ou un mois seuls visent toute la période. */
            const date = /^\d{4}(-\d{2})?$/.test(texte) ? texte : this.lireDate(texte);
            if (!date) {
                throw new Error(t('tableur.pas-date', { valeur: texte, colonne: colonne.nom }));
            }
            return date;
        }
        return simplifier(texte);
    },

    /**
     * Test d'un filtre sur une ligne.
     *
     * @param {{colonne: string, op: string, valeur: *}} filtre - Filtre du modèle.
     * @param {Object} table - Table filtrée.
     * @returns {function(Array): boolean}
     */
    filtre({ colonne, op = '=', valeur }, table) {
        const rang = this.trouver(colonne, table.colonnes.map(c => c.nom), 'tableur.colonne-inconnue');
        const { type } = table.colonnes[rang];
        const nom = Object.keys(OPERATEURS)[this.trouver(op === '==' ? '=' : op, Object.keys(OPERATEURS), 'tableur.mot-inconnu')];
        if (nom === 'vide' || nom === 'rempli') {
            return ligne => (ligne[rang] === null) === (nom === 'vide');
        }
        if (nom === 'contient') {
            const morceau = simplifier(valeur ?? '');
            return ligne => ligne[rang] !== null && simplifier(ligne[rang]).includes(morceau);
        }
        const voulues = (Array.isArray(valeur) ? valeur : [valeur]).map(v => this.valeurFiltre(v, table.colonnes[rang]));
        /* Une date se compare sur la précision demandée : le jour, même si la case a une heure. */
        const lue = (c, v) => (type === 'date' ? c.slice(0, v.length) : type === 'texte' ? simplifier(c) : c);
        const egale = OPERATEURS['='];
        return (ligne) => {
            const c = ligne[rang];
            if (c === null) {
                return nom === '!=';
            }
            return nom === 'parmi' ? voulues.some(v => egale(lue(c, v), v)) : OPERATEURS[nom](lue(c, voulues[0]), voulues[0]);
        };
    },

    /**
     * Lignes triées ; les cases vides en dernier dans les deux sens.
     *
     * @param {Array[]} lignes - Lignes à trier.
     * @param {{rang: number, decroissant: boolean}[]} cles - Colonnes de tri, la première l'emporte.
     * @returns {Array[]}
     */
    trier(lignes, cles) {
        return [...lignes].sort((x, y) => {
            for (const { rang, decroissant } of cles) {
                const [a, b] = [x[rang], y[rang]];
                if (a === null || b === null) {
                    if (a !== b) {
                        return a === null ? 1 : -1;
                    }
                } else if (comparer(a, b) !== 0) {
                    return decroissant ? comparer(b, a) : comparer(a, b);
                }
            }
            return 0;
        });
    },

    /**
     * Lignes d'un résultat groupé : les clés des groupes, puis les calculs.
     *
     * @param {Object} table - Table interrogée.
     * @param {Array[]} retenues - Lignes qui passent les filtres.
     * @param {Object} requete - Requête du modèle.
     * @returns {{entetes: string[], lignes: Array[], ignorees: string[]}} ignorees : cases sans valeur des colonnes calculées.
     */
    grouper(table, retenues, requete) {
        const noms = table.colonnes.map(c => c.nom);
        const groupes = this.enListe(requete.groupes).map(({ colonne, periode }) => {
            const rang = this.trouver(colonne, noms, 'tableur.colonne-inconnue');
            if (!periode) {
                return { rang, entete: noms[rang], cle: v => v };
            }
            const nom = Object.keys(PERIODES)[this.trouver(periode, Object.keys(PERIODES), 'tableur.mot-inconnu')];
            if (table.colonnes[rang].type !== 'date') {
                throw new Error(t('tableur.colonne-date', { colonne: noms[rang] }));
            }
            return { rang, entete: noms[rang] + ' (' + nom + ')', cle: PERIODES[nom] };
        });
        const demandes = this.enListe(requete.calculs);
        const calculs = (demandes.length ? demandes : [{ fonction: 'compte' }]).map(({ fonction, colonne }) => {
            const nom = Object.keys(FONCTIONS)[this.trouver(fonction, Object.keys(FONCTIONS), 'tableur.mot-inconnu')];
            if (!colonne && nom === 'compte') {
                return { entete: nom, rang: null, calculer: FONCTIONS.compte.calculer };
            }
            const rang = this.trouver(colonne, noms, 'tableur.colonne-inconnue');
            if (FONCTIONS[nom].numerique && table.colonnes[rang].type !== 'nombre') {
                throw new Error(t('tableur.colonne-nombre', { colonne: noms[rang], fonction: nom }));
            }
            return { entete: nom + ' ' + noms[rang], rang, calculer: FONCTIONS[nom].calculer };
        });
        const paquets = new Map(groupes.length ? [] : [['', { cles: [], lignes: retenues }]]);
        for (const ligne of groupes.length ? retenues : []) {
            const cles = groupes.map(g => (ligne[g.rang] === null ? null : g.cle(ligne[g.rang])));
            /* "3A" et "3a" : même groupe, sous la première écriture rencontrée. */
            const id = JSON.stringify(cles.map(c => (typeof c === 'string' ? simplifier(c) : c)));
            if (!paquets.has(id)) {
                paquets.set(id, { cles, lignes: [] });
            }
            paquets.get(id).lignes.push(ligne);
        }
        const lignes = [...paquets.values()].map(({ cles, lignes: membres }) => [...cles, ...calculs.map(({ rang, calculer }) => {
            const valeurs = rang === null ? membres : membres.map(l => l[rang]).filter(v => v !== null);
            return valeurs.length || calculer === FONCTIONS.compte.calculer ? calculer(valeurs) : null;
        })]);
        return {
            entetes: [...groupes, ...calculs].map(x => x.entete),
            lignes: this.trier(lignes, groupes.map((_, rang) => ({ rang, decroissant: false }))),
            ignorees: [...new Set(calculs.flatMap(c => (c.rang === null ? [] : table.colonnes[c.rang].ignorees)))]
        };
    },

    /**
     * Exécute une requête du modèle.
     *
     * @param {Object[]} tables - Tables de Tableur.tables.
     * @param {Object} requete - { table, filtres, groupes, calculs, colonnes, tri, limite }, tous facultatifs.
     * @param {string} langue - Langue de l'interface, pour les nombres de la phrase.
     * @returns {{phrase: string, entetes: string[], lignes: Array[]}} Phrase : ce qui a été lu, gardé et ignoré.
     * @throws {Error} Si la requête est fausse ; le message nomme ce qui est valable.
     */
    interroger(tables, requete, langue) {
        const table = this.choisirTable(tables, requete.table);
        const noms = table.colonnes.map(c => c.nom);
        const filtres = this.enListe(requete.filtres).map(f => this.filtre(f, table));
        const retenues = table.lignes.filter(l => filtres.every(f => f(l)));
        const tris = this.enListe(requete.tri);
        let resultat;
        if (this.enListe(requete.groupes).length || this.enListe(requete.calculs).length) {
            resultat = this.grouper(table, retenues, requete);
            const cles = tris.map(({ colonne, decroissant }) => {
                /* "Note" vise "moyenne Note" s'il n'y a pas d'autre colonne de ce nom. */
                const proche = resultat.entetes.findIndex(e => simplifier(e).endsWith(' ' + simplifier(colonne ?? '')));
                const exact = resultat.entetes.some(e => simplifier(e) === simplifier(colonne ?? ''));
                return { rang: !exact && proche >= 0 ? proche : this.trouver(colonne, resultat.entetes, 'tableur.colonne-inconnue'), decroissant };
            });
            resultat.lignes = this.trier(resultat.lignes, cles);
        } else {
            const cles = tris.map(({ colonne, decroissant }) => ({ rang: this.trouver(colonne, noms, 'tableur.colonne-inconnue'), decroissant }));
            const voulues = this.enListe(requete.colonnes).map(({ colonne }) => this.trouver(colonne, noms, 'tableur.colonne-inconnue'));
            const rangs = voulues.length ? voulues : noms.map((_, i) => i);
            resultat = { entetes: rangs.map(i => noms[i]), lignes: this.trier(retenues, cles).map(l => rangs.map(i => l[i])), ignorees: [] };
        }
        const limite = Math.min(Math.max(Math.trunc(Number(requete.limite)) || this.LIMITE, 1), this.LIMITE);
        const nombre = n => n.toLocaleString(langue);
        const phrase = [t('tableur.phrase', { table: table.nom, retenues: nombre(retenues.length), total: nombre(table.lignes.length) })];
        if (resultat.ignorees.length) {
            phrase.push(t('tableur.ignorees', { valeurs: resultat.ignorees.join(', ') }));
        }
        if (resultat.lignes.length > limite) {
            phrase.push(t('tableur.coupe', { limite: nombre(limite), total: nombre(resultat.lignes.length) }));
        }
        return { phrase: phrase.join(' '), entetes: resultat.entetes, lignes: resultat.lignes.slice(0, limite) };
    },

    /**
     * Valeur écrite pour le lecteur : entier exact, dix chiffres au plus pour un décimal.
     *
     * @param {number|string|null} valeur - Case d'un résultat.
     * @param {string} langue - Langue de l'interface.
     * @returns {string}
     */
    ecrireValeur(valeur, langue) {
        if (typeof valeur !== 'number') {
            return valeur ?? '';
        }
        return Number.isInteger(valeur) ? String(valeur) : valeur.toLocaleString(langue, { maximumSignificantDigits: 10, useGrouping: false });
    },

    /**
     * Résultat en tableau Markdown.
     *
     * @param {{entetes: string[], lignes: Array[]}} resultat - Résultat de interroger.
     * @param {string} langue - Langue de l'interface.
     * @returns {string}
     */
    enMarkdown({ entetes, lignes }, langue) {
        const rang = cases => '| ' + cases.map(c => this.ecrireValeur(c, langue).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|')).join(' | ') + ' |';
        return [rang(entetes), '|' + '---|'.repeat(entetes.length), ...lignes.map(rang)].join('\n');
    },

    /**
     * Description des tables pour la consigne : colonnes, types, bornes et valeurs courantes.
     *
     * Aucune ligne n'est montrée. Les valeurs d'un texte ne sont citées que si elles se
     * répètent (classes, statuts) : une colonne de noms ne donne que leur nombre.
     *
     * @param {Object[]} tables - Tables de Tableur.tables.
     * @param {string} langue - Langue de l'interface.
     * @returns {string}
     */
    decrire(tables, langue) {
        /* Un nom vient du fichier : entre guillemets, sur une seule ligne. */
        const citer = x => JSON.stringify(String(x).slice(0, 100));
        return tables.map((table) => {
            const colonnes = table.colonnes.map((c, i) => {
                const valeurs = table.lignes.map(l => l[i]).filter(v => v !== null);
                const distinctes = [...new Map(valeurs.map(v => [simplifier(v), v]).reverse()).values()].reverse();
                const bornes = valeurs.length ? { min: this.ecrireValeur(FONCTIONS.min.calculer(valeurs), langue), max: this.ecrireValeur(FONCTIONS.max.calculer(valeurs), langue) } : null;
                let detail = t('tableur.type-' + c.type);
                if (c.type !== 'texte' && bornes) {
                    detail += ', ' + t('tableur.bornes', bornes);
                } else if (distinctes.length && distinctes.length <= this.VALEURS_MAX && valeurs.length >= 2 * distinctes.length) {
                    detail += ' : ' + distinctes.sort(comparer).map(citer).join(', ');
                } else {
                    detail += ', ' + t('tableur.distinctes', { nombre: distinctes.length });
                }
                if (c.ignorees.length) {
                    detail += ', ' + t('tableur.sans-valeur', { valeurs: c.ignorees.join(', ') });
                }
                return '- ' + citer(c.nom) + ' : ' + detail;
            });
            return [t('tableur.table-decrite', { nom: citer(table.nom), lignes: table.lignes.length }), ...colonnes].join('\n');
        }).join('\n\n');
    }
});
