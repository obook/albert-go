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

/**
 * Titres des colonnes qui classent, dans les quatre langues : seules leurs valeurs sont citées à Albert.
 * Liste fermée : sous un titre inconnu (Gestionnaire, Professeur...), elles peuvent être des noms de personnes.
 */
const MOTS_CLASSANTS = [
    'classe', 'groupe', 'section', 'niveau', 'filiere', 'serie', 'option', 'specialite', 'matiere', 'discipline', 'regime',
    'statut', 'etat', 'type', 'categorie', 'genre', 'sexe', 'mention', 'resultat', 'decision', 'avis', 'priorite',
    'service', 'direction', 'pole', 'site', 'etablissement', 'departement', 'region', 'corps', 'grade', 'contrat',
    'paye', 'payee', 'present', 'presence', 'absence', 'annee', 'trimestre', 'semestre', 'periode', 'mois', 'jour',
    'class', 'group', 'level', 'subject', 'status', 'state', 'category', 'gender', 'sex', 'result', 'priority', 'department',
    'paid', 'year', 'term', 'month', 'day',
    'clase', 'grupo', 'nivel', 'asignatura', 'materia', 'estado', 'tipo', 'categoria', 'sexo', 'resultado', 'prioridad', 'servicio',
    'departamento', 'pagado', 'ano', 'mes', 'dia',
    'klasse', 'gruppe', 'stufe', 'fach', 'zustand', 'typ', 'art', 'kategorie', 'geschlecht', 'ergebnis', 'prioritat', 'abteilung',
    'bezahlt', 'jahr', 'monat', 'tag'
].join('|');
/* Le titre entier : "Classe 2", "Statut du dossier", mais pas "Classe 3A - Professeur". */
const CLASSANTE = new RegExp('^(' + MOTS_CLASSANTS + ')s?( ?\\d+)?( (de|du|des|of|del|der|des) .*| d\\W.*)?$');

/** Mots d'une question sur un tableur, dans les quatre langues et sans accent. Pas "sommes", "media" ni "mean", trop courants ailleurs. */
const MOTS_TABLEUR = new RegExp('(^|[^a-z])(' + [
    'combien', 'moyennes?', 'medianes?', 'somme', 'total', 'totaux', 'effectifs?', 'tableurs?', 'tableaux?', 'colonnes?', 'fichiers?',
    'how many', 'average', 'median', 'sum', 'spreadsheets?', 'columns?',
    'cuant[oa]s', 'promedio', 'mediana', 'suma', 'hojas?', 'tablas?', 'columnas?',
    'wie viele', 'durchschnitt', 'mittelwert', 'summe', 'gesamt', 'tabellen?', 'spalten?', 'datei'
].join('|') + ')([^a-z]|$)');

/** Mots d'un texte, sans accent ni s final : au moins taille lettres, ou un code comme 3B. */
const motsDe = (texte, taille) => (simplifier(texte).match(/[\p{L}\p{N}]+/gu) || [])
    .filter(mot => (mot.length >= taille && /\p{L}/u.test(mot)) || /^\d+\p{L}+$|^\p{L}+\d+$/u.test(mot))
    .map(mot => mot.replace(/s$/, ''));

/** Moyenne au centième, ou à trois chiffres sous 1 : le modèle recopie toutes les décimales qu'il reçoit. */
const arrondir = v => Number(Math.abs(v) >= 1 ? v.toFixed(2) : v.toPrecision(3));

/** Calculs sur les cases remplies d'une colonne ; numerique : seulement sur des nombres. */
const FONCTIONS = {
    /* Compte des lignes, des cases remplies ou d'une valeur : voir grouper. */
    compte: {},
    somme: { numerique: true, calculer: v => v.reduce((a, b) => a + b, 0) },
    moyenne: { numerique: true, calculer: v => arrondir(v.reduce((a, b) => a + b, 0) / v.length) },
    mediane: { numerique: true, calculer: v => Statistiques.calculer(v).mediane },
    min: { calculer: v => v.reduce((a, b) => (comparer(b, a) < 0 ? b : a)) },
    max: { calculer: v => v.reduce((a, b) => (comparer(b, a) > 0 ? b : a)) },
    distincts: { calculer: v => new Set(v.map(simplifier)).size }
};

/** Filtres. Ceux qui ont une fonction comparent une case remplie c à une valeur v ; les autres sont dans filtre. */
const OPERATEURS = {
    '=': null,
    '!=': null,
    '>': (c, v) => comparer(c, v) > 0,
    '>=': (c, v) => comparer(c, v) >= 0,
    '<': (c, v) => comparer(c, v) < 0,
    '<=': (c, v) => comparer(c, v) <= 0,
    entre: null,
    parmi: null,
    contient: null,
    vide: null,
    rempli: null
};

Object.assign(Tableur, {
    /** Tables que le modèle peut interroger pendant la demande en cours, posées par demanderReponse (app.js). */
    ouvertes: [],

    /**
     * Met à part les tableurs que l'outil interroge ; les autres sources partent en texte.
     *
     * @param {{nom: string, texte: string}[]} sources - Sources cochées, sans les skills.
     * @returns {{tableurs: Object[], autres: Object[]}} Tout dans autres si l'outil est éteint dans Réglages.
     */
    separer(sources) {
        const tableurs = reglages.tableur ? sources.filter(d => this.estTableur(d.nom)) : [];
        return { tableurs, autres: sources.filter(d => !tableurs.includes(d)) };
    },

    /**
     * Sources au poids de ce qui part : la description d'un tableur à la place de ses lignes.
     *
     * @param {{nom: string, texte: string}[]} sources - Sources cochées.
     * @returns {Object[]} Copies, dans le même ordre.
     */
    allegees(sources) {
        const { tableurs } = this.separer(sources);
        return sources.map(d => (tableurs.includes(d) ? { ...d, texte: this.decrire(this.tables([d]), I18n.langue) } : d));
    },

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
        const voulu = simplifier(nom ?? '');
        let rang = noms.findIndex(n => simplifier(n) === voulu);
        /* Titre long recopié en partie : accepté s'il n'en désigne qu'un. */
        const debuts = noms.filter(n => voulu.length > 2 && simplifier(n).startsWith(voulu));
        if (rang < 0 && debuts.length === 1) {
            rang = noms.indexOf(debuts[0]);
        }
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
     * Filtre du modèle, prêt à servir.
     *
     * @param {{colonne: string, op: string, valeur: *}} filtre - Filtre du modèle.
     * @param {Object} table - Table filtrée.
     * @returns {{rang: number, surVides: boolean, garde: function(Array): boolean}} surVides : il porte sur les cases
     *     vides ou remplies, pas sur une valeur.
     * @throws {Error} Si la colonne, l'opérateur ou la valeur ne conviennent pas.
     */
    filtre({ colonne, op = '=', valeur }, table) {
        const rang = this.trouver(colonne, table.colonnes.map(c => c.nom), 'tableur.colonne-inconnue');
        const { nom: titre, type } = table.colonnes[rang];
        let nom = Object.keys(OPERATEURS)[this.trouver(op === '==' ? '=' : op, Object.keys(OPERATEURS), 'tableur.mot-inconnu')];
        /* "Abs" face à des notes : les cases sans valeur. */
        if (type === 'nombre' && ['=', '!='].includes(nom) && !Array.isArray(valeur) && sansValeur(String(valeur ?? ''))) {
            nom = nom === '=' ? 'vide' : 'rempli';
        }
        if (nom === 'vide' || nom === 'rempli') {
            return { rang, surVides: true, garde: ligne => (ligne[rang] === null) === (nom === 'vide') };
        }
        const valeurs = (Array.isArray(valeur) ? valeur : [valeur]).filter(v => v !== null && v !== undefined && String(v).trim() !== '');
        if (!valeurs.length) {
            throw new Error(t('tableur.valeur-manquante', { colonne: titre, op: nom }));
        }
        if (nom === 'entre' && valeurs.length !== 2) {
            throw new Error(t('tableur.deux-bornes', { colonne: titre }));
        }
        if (valeurs.length > 1 && !['=', '!=', 'parmi', 'entre'].includes(nom)) {
            throw new Error(t('tableur.valeur-seule', { colonne: titre, op: nom }));
        }
        if (nom === 'contient') {
            const morceau = simplifier(valeurs[0]);
            return { rang, surVides: false, garde: ligne => ligne[rang] !== null && simplifier(ligne[rang]).includes(morceau) };
        }
        const voulues = valeurs.map(v => this.valeurFiltre(v, table.colonnes[rang]));
        /* Une date se compare sur la précision demandée : le jour, même si la case a une heure. */
        const lire = { date: (c, v) => c.slice(0, v.length), texte: c => simplifier(c), nombre: c => c }[type];
        const egale = c => voulues.some(v => lire(c, v) === v);
        const tests = {
            '=': egale,
            parmi: egale,
            '!=': c => !egale(c),
            entre: c => comparer(lire(c, voulues[0]), voulues[0]) >= 0 && comparer(lire(c, voulues[1]), voulues[1]) <= 0
        };
        const test = tests[nom] || (c => OPERATEURS[nom](lire(c, voulues[0]), voulues[0]));
        return { rang, surVides: false, garde: ligne => (ligne[rang] === null ? nom === '!=' : test(ligne[rang])) };
    },

    /**
     * Lignes triées ; les cases vides en dernier dans les deux sens.
     *
     * @param {Array[]} lignes - Lignes à trier.
     * @param {{rang: number, decroissant: *}[]} cles - Colonnes de tri, la première l'emporte.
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
                    /* Des modèles écrivent "false" en texte. */
                    return decroissant && decroissant !== 'false' ? comparer(b, a) : comparer(a, b);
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
     * @param {Set<number>} videsVisees - Colonnes qu'un filtre "vide" ou "rempli" vise.
     * @returns {{groupes: number, entetes: string[], lignes: Array[], lues: number[]}} groupes : nombre de colonnes de
     *     groupe, en tête. lues : rangs des colonnes groupées ou calculées.
     */
    grouper(table, retenues, requete, videsVisees) {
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
        const calculs = (demandes.length ? demandes : [{ fonction: 'compte' }]).map(({ fonction, colonne, valeur }) => {
            const nom = Object.keys(FONCTIONS)[this.trouver(fonction, Object.keys(FONCTIONS), 'tableur.mot-inconnu')];
            const lignes = { entete: nom, rang: null, calculer: membres => membres.length };
            if (nom === 'compte' && (!colonne || colonne === '*')) {
                return lignes;
            }
            const rang = this.trouver(colonne, noms, 'tableur.colonne-inconnue');
            if (nom === 'compte') {
                /* Nombre de lignes qui ont cette valeur ; sans valeur, les cases remplies, et l'en-tête le dit. */
                const voulu = (valeur ?? '') !== '';
                /* Toutes remplies, ou visées par un filtre "vide" : c'est le nombre de lignes qui est demandé.
                   Toutes vides sans ce filtre, ce sont des absents : zéro case remplie. */
                if (!voulu && (videsVisees.has(rang) || retenues.every(ligne => ligne[rang] !== null))) {
                    return lignes;
                }
                const garde = voulu ? this.filtre({ colonne, op: '=', valeur }, table).garde : ligne => ligne[rang] !== null;
                return {
                    entete: nom + ' ' + noms[rang] + (voulu ? ' = ' + valeur : ' (' + t('tableur.remplies') + ')'),
                    rang: null,
                    calculer: membres => membres.filter(garde).length
                };
            }
            if (FONCTIONS[nom].numerique && table.colonnes[rang].type !== 'nombre') {
                throw new Error(t('tableur.colonne-nombre', { colonne: noms[rang], fonction: nom }));
            }
            return { entete: nom + ' ' + noms[rang], rang, calculer: FONCTIONS[nom].calculer };
        }).filter((c, i, tous) => tous.findIndex(x => x.entete === c.entete) === i);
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
            return rang === null || valeurs.length ? calculer(valeurs) : null;
        })]);
        return {
            groupes: groupes.length,
            entetes: [...groupes, ...calculs].map(x => x.entete),
            lignes: this.trier(lignes, groupes.map((_, rang) => ({ rang, decroissant: false }))),
            lues: [...groupes, ...calculs].map(x => x.rang).filter(rang => rang !== null)
        };
    },

    /** Nombre de lignes à rendre : celui du modèle, entre 1 et LIMITE. */
    limite(voulue) {
        return Math.min(Math.max(Math.trunc(Number(voulue)) || this.LIMITE, 1), this.LIMITE);
    },

    /**
     * Exécute une requête du modèle.
     *
     * @param {Object[]} tables - Tables de Tableur.tables.
     * @param {Object} requete - { table, filtres, groupes, calculs, colonnes, tri, limite }, tous facultatifs.
     * @param {string} langue - Langue de l'interface, pour les nombres de la phrase.
     * @returns {{phrase: string, groupes: ?number, entetes: string[], lignes: Array[]}} phrase : ce qui a été lu, gardé
     *     et ignoré ; groupes : nombre de colonnes de groupe, absent pour une liste de lignes.
     * @throws {Error} Si la requête est fausse ; le message nomme ce qui est valable.
     */
    interroger(tables, requete, langue) {
        const table = this.choisirTable(tables, requete.table);
        const noms = table.colonnes.map(c => c.nom);
        const filtres = this.enListe(requete.filtres).map(f => this.filtre(f, table));
        const retenues = table.lignes.filter(l => filtres.every(f => f.garde(l)));
        const tris = this.enListe(requete.tri);
        const colonnes = this.enListe(requete.colonnes);
        const calcule = this.enListe(requete.groupes).length > 0 || this.enListe(requete.calculs).length > 0;
        const borne = this.limite(requete.limite);
        let resultat;
        let cles;
        if (calcule || !colonnes.length) {
            resultat = this.grouper(table, retenues, requete, new Set(filtres.filter(f => f.surVides).map(f => f.rang)));
            /* Sans colonnes ni calcul : un compte, pas cinquante lignes entières dont la question n'a pas besoin. */
            cles = (calcule ? tris : []).map(({ colonne, decroissant }) => {
                /* "Note" vise "moyenne Note" s'il n'y a pas d'autre colonne de ce nom. */
                const voulu = simplifier(colonne ?? '');
                const proche = resultat.entetes.findIndex(e => simplifier(e).endsWith(' ' + voulu) || simplifier(e).startsWith(voulu + ' (')
                    || voulu.startsWith(simplifier(e) + ' '));
                const exact = resultat.entetes.some(e => simplifier(e) === voulu);
                return { rang: !exact && proche >= 0 ? proche : this.trouver(colonne, resultat.entetes, 'tableur.colonne-inconnue'), decroissant };
            });
            resultat.lignes = this.trier(resultat.lignes, cles);
        } else {
            cles = tris.map(({ colonne, decroissant }) => ({ rang: this.trouver(colonne, noms, 'tableur.colonne-inconnue'), decroissant }));
            const rangs = colonnes.map(({ colonne }) => this.trouver(colonne, noms, 'tableur.colonne-inconnue'));
            resultat = { entetes: rangs.map(i => noms[i]), lignes: this.trier(retenues, cles), lues: [], rangs };
        }
        /* Le meilleur et ses ex aequo : couper entre deux lignes de même rang en cacherait un. */
        const { lignes } = resultat;
        const pareil = ligne => cles.length > 0 && cles.every(({ rang }) => ligne[rang] === lignes[borne - 1][rang]);
        let fin = Math.min(borne, lignes.length);
        while (fin < Math.min(lignes.length, this.LIMITE) && pareil(lignes[fin])) {
            fin++;
        }
        const nombre = n => n.toLocaleString(langue);
        const phrase = [t('tableur.phrase', { table: table.nom, retenues: nombre(retenues.length), total: nombre(table.lignes.length) }), ...this.avis(table)];
        const lues = [...new Set(resultat.lues)].map(rang => table.colonnes[rang]);
        const ignorees = [...new Set(lues.flatMap(c => c.ignorees))];
        if (ignorees.length) {
            phrase.push(t('tableur.ignorees', { valeurs: ignorees.join(', ') }));
        }
        for (const { nom } of lues.filter(c => c.ambigue)) {
            phrase.push(t('tableur.ambigue', { colonne: nom }));
        }
        /* Un CSV perd les cases fusionnées : une classe vide sort du filtre ou forme un groupe sans nom. */
        const visees = [...filtres.filter(f => !f.surVides).map(f => f.rang), ...resultat.lues.slice(0, resultat.groupes || 0)];
        for (const rang of new Set(visees)) {
            const vides = table.lignes.filter(l => l[rang] === null).length;
            if (vides) {
                phrase.push(t('tableur.vides', { colonne: noms[rang], nombre: nombre(vides) }));
            }
        }
        if (lignes.length > fin) {
            phrase.push(t('tableur.coupe', { limite: nombre(fin), total: nombre(lignes.length) }));
        }
        if (!calcule && !colonnes.length) {
            phrase.push(t('tableur.sans-colonnes'));
        }
        const rendues = lignes.slice(0, fin);
        return {
            phrase: phrase.join(' '),
            groupes: resultat.groupes,
            entetes: resultat.entetes,
            lignes: resultat.rangs ? rendues.map(l => resultat.rangs.map(i => l[i])) : rendues
        };
    },

    /**
     * Ce que la lecture du fichier a changé ou laissé de côté, à dire avec chaque résultat.
     *
     * @param {Object} table - Table de Tableur.typer.
     * @returns {string[]} Une phrase par avis.
     */
    avis(table) {
        return [
            table.ecartees && t('tableur.ecartees', { noms: table.ecartees.map(n => (n && !this.chiffree(n) ? '"' + n + '"' : t('tableur.sans-nom'))).join(', ') }),
            table.sansEntete && t('tableur.sans-entete'),
            table.largeur && t('tableur.trop-large', { total: table.largeur, max: this.COLONNES_MAX })
        ].filter(Boolean);
    },

    /**
     * Valeur écrite pour le lecteur : entier exact, dix chiffres pour un décimal, plus si sa partie entière est longue.
     *
     * @param {number|string|null} valeur - Case d'un résultat.
     * @param {string} langue - Langue de l'interface.
     * @returns {string}
     */
    ecrireValeur(valeur, langue) {
        if (typeof valeur !== 'number') {
            return valeur ?? '';
        }
        const entiers = Math.trunc(Math.abs(valeur)).toString().length;
        return Number.isInteger(valeur) ? String(valeur)
            : valeur.toLocaleString(langue, { maximumSignificantDigits: Math.min(15, Math.max(10, entiers + 4)), useGrouping: false });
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
     * Graphique d'un résultat, en bloc Mermaid : ses valeurs viennent du calcul, jamais du modèle.
     *
     * @param {{groupes: ?number, entetes: string[], lignes: Array[]}} resultat - Résultat de interroger.
     * @param {{type: string, titre?: string}} voulu - "barres" ou "ligne".
     * @returns {?string} null sans groupe suivi d'un nombre, ou sans valeur.
     */
    graphique({ groupes, entetes, lignes }, { type, titre }) {
        const chiffres = entetes.map((_, i) => lignes.some(l => typeof l[i] === 'number') && lignes.every(l => l[i] === null || typeof l[i] === 'number'));
        /* Après les groupes, qui peuvent être des nombres (trimestre 1, 2, 3) ; dans une liste, la dernière colonne de nombres. */
        const y = groupes === undefined ? chiffres.lastIndexOf(true) : chiffres.indexOf(true, groupes);
        if (y < 1 || groupes === 0) {
            return null;
        }
        const texte = x => '"' + String(x ?? '').replace(/"/g, '\'').replace(/\s+/g, ' ').trim() + '"';
        const points = lignes.filter(l => l[y] !== null);
        const valeurs = points.map(l => Number(l[y].toPrecision(15)));
        /* Sans bornes, Mermaid part de la plus petite valeur : sa barre serait vide. */
        const bornes = type === 'ligne' ? '' : ' ' + Math.min(0, ...valeurs) + ' --> ' + Math.max(0, ...valeurs);
        return ['```mermaid', 'xychart-beta', ...(titre ? ['title ' + texte(titre)] : []),
            'x-axis [' + points.map(l => texte(l.slice(0, groupes ?? 1).map(c => c ?? '').join(' '))).join(', ') + ']',
            'y-axis ' + texte(entetes[y]) + bornes,
            (type === 'ligne' ? 'line' : 'bar') + ' [' + valeurs.join(', ') + ']', '```'].join('\n');
    },

    /**
     * Description des tables pour la consigne : colonnes, types, bornes et valeurs courantes.
     *
     * Aucune ligne n'est montrée. Les valeurs d'un texte ne sont citées que si elles se répètent
     * sous un titre connu pour classer (classe, statut).
     *
     * @param {Object[]} tables - Tables de Tableur.tables.
     * @param {string} langue - Langue de l'interface.
     * @returns {string}
     */
    decrire(tables, langue) {
        /* Un nom vient du fichier : entre guillemets, sur une seule ligne. */
        const citer = x => JSON.stringify(String(x).slice(0, 200));
        return tables.map((table) => {
            const colonnes = table.colonnes.map((c, i) => {
                const valeurs = table.lignes.map(l => l[i]).filter(v => v !== null);
                const distinctes = this.distinctes(table, i);
                const bornes = valeurs.length ? { min: this.ecrireValeur(FONCTIONS.min.calculer(valeurs), langue), max: this.ecrireValeur(FONCTIONS.max.calculer(valeurs), langue) } : null;
                let detail = t('tableur.type-' + c.type) + (c.unite ? ' (' + c.unite + ')' : '');
                if (c.type !== 'texte' && bornes) {
                    detail += ', ' + t('tableur.bornes', bornes);
                } else if (this.repetee(table, i)) {
                    detail += ' : ' + distinctes.sort(comparer).map(citer).join(', ');
                } else {
                    detail += ', ' + t('tableur.distinctes', { nombre: distinctes.length });
                }
                if (c.ignorees.length) {
                    detail += ', ' + t('tableur.sans-valeur', { valeurs: c.ignorees.join(', ') });
                }
                return '- ' + citer(c.nom) + ' : ' + detail;
            });
            return [t('tableur.table-decrite', { nom: citer(table.nom), lignes: table.lignes.length }), ...this.avis(table), ...colonnes].join('\n');
        }).join('\n\n');
    },

    /** Valeurs différentes d'une colonne, chacune sous sa première écriture. */
    distinctes(table, rang) {
        const vues = new Map();
        for (const ligne of table.lignes) {
            if (ligne[rang] !== null && !vues.has(simplifier(ligne[rang]))) {
                vues.set(simplifier(ligne[rang]), ligne[rang]);
            }
        }
        return [...vues.values()];
    },

    /**
     * Indique si une colonne de texte sert à classer (classe, statut) : peu de valeurs, courtes et
     * répétées, sous un titre connu pour classer (MOTS_CLASSANTS).
     */
    repetee(table, rang) {
        const colonne = table.colonnes[rang];
        if (colonne.type !== 'texte' || !CLASSANTE.test(simplifier(colonne.nom)) || table.sansEntete) {
            return false;
        }
        const valeurs = this.distinctes(table, rang);
        return valeurs.length > 0 && valeurs.length <= this.VALEURS_MAX && valeurs.every(v => v.length <= 40)
            && table.lignes.filter(l => l[rang] !== null).length >= 2 * valeurs.length;
    },

    /**
     * Dit si un échange parle du tableur : mot de calcul, titre, nom de table, courte valeur d'une case,
     * ou réponse qui reprend les mots d'un échange où il a été lu ("Et sous 10 ?").
     *
     * @param {Object[]} tables - Tables de Tableur.tables.
     * @param {string} echange - Question et réponse.
     * @param {string} reponse - Réponse seule.
     * @param {string} dejaLu - Questions et réponses précédentes où le tableur a été lu.
     * @returns {boolean}
     */
    concerne(tables, echange, reponse, dejaLu) {
        if (MOTS_TABLEUR.test(simplifier(echange))) {
            return true;
        }
        const lus = new Set(motsDe(dejaLu, 5));
        if (motsDe(reponse, 5).some(mot => lus.has(mot))) {
            return true;
        }
        const cherches = new Set(motsDe(echange, 3));
        const present = (texte, taille) => motsDe(texte, taille).some(mot => cherches.has(mot));
        /* Case de plus de trois mots : une remarque, dont les mots courants se retrouvent partout. */
        const courte = valeur => typeof valeur === 'string' && valeur.split(/\s+/).length <= 3;
        return tables.some(table => present(table.nom, 4)
            || table.colonnes.some(colonne => present(colonne.nom, 4))
            || table.lignes.some(ligne => ligne.some(valeur => courte(valeur) && present(valeur, 3))));
    },

    /**
     * Fiche de lecture d'un tableur, écrite par la page : rien ne part chez Albert au dépôt du fichier.
     *
     * @param {Object[]} tables - Tables de Tableur.tables.
     * @param {string} langue - Langue de l'interface.
     * @returns {{resume: string, themes: string[], questions: string[]}} Comme Albert.lireGuide.
     */
    fiche(tables, langue) {
        const resume = tables.map(x => [t('tableur.fiche', { nom: x.nom, lignes: x.lignes.length.toLocaleString(langue), colonnes: x.colonnes.length }), ...this.avis(x)].join(' '));
        const [premiere] = tables;
        const nombre = premiere.colonnes.find(c => c.type === 'nombre');
        const groupe = premiere.colonnes.find((_, i) => this.repetee(premiere, i));
        const questions = [
            groupe && t('tableur.question-compte', { groupe: groupe.nom }),
            nombre && groupe && t('tableur.question-moyenne', { nombre: nombre.nom, groupe: groupe.nom }),
            nombre && t('tableur.question-max', { nombre: nombre.nom })
        ];
        return { resume: resume.join('\n'), themes: premiere.colonnes.slice(0, 12).map(c => c.nom), questions: questions.filter(Boolean) };
    }
});
