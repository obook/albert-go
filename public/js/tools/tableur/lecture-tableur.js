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

/** Nombre français ou anglais : milliers séparés par une espace, virgule ou point décimal, unité facultative. */
const NOMBRES = [',', '.'].map(d => new RegExp('^([+-]?)(\\d{1,3}(?: \\d{3})+|\\d+)(?:\\' + d + '(\\d+))?(?: ?([€%h]))?$'));

/** Date jj/mm/aaaa, jj/mm/aa ou ISO, avec une heure facultative. */
const DATE_FR = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?:[ T](\d{1,2}):(\d{2})(?::\d{2})?)?$/;
const DATE_ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?$/;

/** Cases sans note dans une colonne de nombres, sans casse, ni accents, ni point final. */
const SANS_VALEUR = new Set(['abs', 'absent', 'absente', 'disp', 'dispense', 'dispensee', 'nn', 'n.n', 'n/a', '-']);

/** Formule enregistrée sans son résultat : la case n'est pas vide, elle est inconnue. */
const FORMULE_SANS_VALEUR = '#SANS-VALEUR!';

/**
 * Erreurs d'Excel et de LibreOffice, dans les quatre langues. Liste fermée : la description les cite,
 * une consigne écrite comme une erreur (#IGNORE LES RÈGLES!) ne doit pas y entrer.
 */
const ERREURS_FORMULE = new Set([FORMULE_SANS_VALEUR, '#n/a', '#nv', '#n/d', '#div/0!', '#¡div/0!', '#value!', '#valeur!', '#¡valor!', '#wert!', '#ref!', '#¡ref!',
    '#bezug!', '#name?', '#nom?', '#¿nombre?', '#num!', '#nombre!', '#¡num!', '#zahl!', '#null!', '#nul!', '#¡nulo!', '#spill!', '#propagation!', '#calc!'].map(x => x.toLowerCase()));
const ERREUR_CALC = /^err:\d{3}$/;

/**
 * Ligne de total, de moyenne ou de réglage (coefficients, barème, pourcentages d'un export de notes),
 * d'après sa première case ; "Moyenne section" est une classe.
 */
const LIGNE_TOTAL = new RegExp([
    '^(sous|sub)[- ]?total', '^total\\b', '^totaux\\b', '^%', '^pourcentages?\\b',
    '^moyennes?( generales?)?( (du|de la|des) .*)?( ?:)?$',
    '^moyennes? (classe|groupe|mini|maxi|min|max|minimale|maximale|haute|basse|annuelle|ponderee)( ?:)?$',
    '^(grand total|mediane|minimum|maximum|ecart[- ]type|somme|ensemble|average|mean|sum|promedio|media|suma|summe|gesamt|durchschnitt|mittelwert)( ?:)?$',
    '^(coefficients?|coeffs?\\.?|coefs?\\.?|notee? sur|bareme)( ?:)?$'
].join('|'));

/** Total en bas de tableau seulement : ailleurs, Max et Mini sont des prénoms. */
const TOTAL_EN_BAS = /^(min|mini|max|maxi)( ?:)?$/;

/** Pied de page écrit dans une case : date d'édition ou source. */
const PIED_DE_PAGE = /^(edite|imprime|genere|exporte) le \d|^(source|nb|n\.b\.) ?:/;

/** Titre de plus de deux lignes au-dessus des noms : l'en-tête du document (professeur, groupe, période), pas celui de la colonne. */
const LIGNES_TITRE_MAX = 2;

/** Durée ou heure H:MM ; au-delà de 24 h, la colonne compte des heures. */
const DUREE = /^(\d+):([0-5]\d)(?::([0-5]\d))?$/;

/** Années courtes : jusqu'à 29, les années 2000 ; ensuite 1900, comme Excel. */
const PIVOT_ANNEE = 30;

/** Notation scientifique, exposant signé : "3E1" et "5E2" sont des classes, pas des nombres. */
const SCIENTIFIQUE = /^[+-]?\d+(?:[.,]\d+)?E[+-]\d+$/i;

/** Espaces de noms d'un .ods et des liens d'un .xlsx. */
const XML_TABLE = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';
const XML_BUREAU = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0';
const XML_STYLE = 'urn:oasis:names:tc:opendocument:xmlns:style:1.0';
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
const sansValeur = (c) => {
    const net = simplifier(c);
    return SANS_VALEUR.has(net.replace(/\.$/, '')) || ERREURS_FORMULE.has(net) || ERREUR_CALC.test(net);
};

const Tableur = {
    /** Taille maximale du texte d'un tableur, en caractères : rien ne part au modèle, seul le stockage compte. */
    TEXTE_MAX: 1000000,

    /** Colonnes lues au plus : au-delà, la description remplirait le contexte. */
    COLONNES_MAX: 500,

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
        const [annee, mois, jour] = fr ? [c.length === 2 ? (Number(c) < PIVOT_ANNEE ? '20' : '19') + c : c, b.padStart(2, '0'), a.padStart(2, '0')] : [a, b, c];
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
     * @returns {{type: string, ignorees: string[], unite?: string, ambigue?: boolean, valeurs: Array<number|string|null>}}
     *     unite : "%", "€" ou "h". ambigue : "1,250" partout, peut-être des milliers.
     */
    typerColonne(cases) {
        const notes = cases.filter(c => c && !sansValeur(c));
        const nombres = (lire, plus) => ({
            type: 'nombre',
            ignorees: [...new Set(cases.filter(c => c && sansValeur(c)))],
            ...plus,
            valeurs: cases.map(c => (c && !sansValeur(c) ? lire(c) : null))
        });
        if (notes.length && notes.every(c => DUREE.test(c)) && notes.some(c => Number(DUREE.exec(c)[1]) >= 24)) {
            return nombres((c) => {
                const [, h, m, s] = DUREE.exec(c);
                return Number(h) + Number(m) / 60 + Number(s || 0) / 3600;
            }, { unite: 'h' });
        }
        for (const motif of notes.length ? NOMBRES : []) {
            if (!notes.every(c => this.lireNombre(c, motif) !== null)) {
                continue;
            }
            const parties = notes.map(c => motif.exec(c.replace(/[\u00a0\u202f]/g, ' ')) || []);
            const unites = new Set(parties.map(p => p[4] || ''));
            /* "20%" et "0,3" dans la même colonne : deux échelles, l'addition serait fausse. */
            if (unites.size > 1 && (unites.has('%') || unites.has('h'))) {
                break;
            }
            const decimales = parties.filter(p => p[3]);
            const unite = [...unites].find(Boolean);
            return nombres(c => this.lireNombre(c, motif), {
                ...(unite ? { unite } : {}),
                ...(decimales.length && decimales.every(p => p[3].length === 3 && /^[1-9]\d{0,2}$/.test(p[2])) ? { ambigue: true } : {})
            });
        }
        const remplies = cases.filter(Boolean);
        const date = remplies.length > 0 && remplies.every(c => this.lireDate(c) !== null);
        return { type: date ? 'date' : 'texte', ignorees: [], valeurs: cases.map(c => (c && date ? this.lireDate(c) : c || null)) };
    },

    /** Indique si une case est un nombre ou une date. */
    chiffree(c) {
        return this.lireDate(c) !== null || NOMBRES.some(motif => this.lireNombre(c, motif) !== null);
    },

    /**
     * Indique si la première ligne d'un tableau est déjà une donnée : un nombre ou une date
     * au-dessus de valeurs du même type. Les années, les questions numérotées 1, 2, 3... et les
     * dates d'un cahier d'appel restent des titres.
     *
     * @param {string[]} tete - Première ligne.
     * @param {string[][]} dessous - Lignes suivantes.
     * @returns {boolean}
     */
    sansTitres(tete, dessous) {
        const entiers = tete.filter(c => /^\d+$/.test(c)).map(Number);
        const numerotees = entiers.length >= 3 && entiers.every((n, i) => n === i + 1);
        const annee = c => /^(19|20)\d{2}$/.test(c);
        return tete.some((c, i) => {
            if (!c || !this.chiffree(c) || (numerotees && /^\d+$/.test(c))) {
                return false;
            }
            const colonne = dessous.map(l => l[i] || '');
            const type = this.typerColonne(colonne).type;
            if (annee(c)) {
                return type === 'nombre' && colonne.filter(Boolean).every(annee);
            }
            return type === (this.lireDate(c) === null ? 'nombre' : 'date');
        });
    },

    /**
     * Titres des colonnes et rang de la première donnée.
     *
     * Les titres sont la première ligne remplie à plus de moitié : un titre de tableau au-dessus
     * est sauté. Sur deux lignes ("Trimestre 1" au-dessus de "Maths" et "Français"), ils sont réunis.
     *
     * @param {string[][]} lignes - Lignes non vides.
     * @param {number} largeur - Nombre de colonnes.
     * @returns {{titres: string[], suite: number, sansEntete: boolean}} Un titre vide si la colonne n'en a pas.
     */
    lireTitres(lignes, largeur) {
        const debut = Math.max(0, lignes.findIndex(l => l.filter(Boolean).length > largeur / 2));
        const ligne = l => Array.from({ length: largeur }, (_, i) => l[i] || '');
        const tete = ligne(lignes[debut]);
        if (this.sansTitres(tete, lignes.slice(debut + 1))) {
            return { titres: tete.map((_, i) => 'colonne ' + (i + 1)), suite: debut, sansEntete: true };
        }
        /* Un titre fusionné vaut pour les colonnes vides à sa droite. */
        const reunir = (haut, bas) => {
            let dernier = '';
            return bas.map((c, i) => {
                dernier = haut[i] || dernier;
                return c ? [dernier, c].filter(Boolean).join(' - ') : haut[i];
            });
        };
        const sous = ligne(lignes[debut + 1] || []);
        if (tete[0] && !sous[0] && sous.some((c, i) => c && !tete[i]) && !sous.some(c => c && this.chiffree(c))) {
            return { titres: reunir(tete, sous), suite: debut + 2, sansEntete: false };
        }
        const doublons = new Set(tete.filter(Boolean).map(simplifier)).size < tete.filter(Boolean).length;
        const dessus = debut > 0 && ligne(lignes[debut - 1]);
        return { titres: doublons && dessus && dessus.filter(Boolean).length > 1 ? reunir(dessus, tete) : tete, suite: debut + 1, sansEntete: false };
    },

    /**
     * Met à part les lignes de total : additionnées avec les autres, elles doubleraient le résultat.
     *
     * @param {string[][]} lignes - Données.
     * @returns {{donnees: string[][], ecartees: string[]}} ecartees : première case de chaque ligne retirée.
     */
    separerTotaux(lignes) {
        const derniere = lignes.at(-1);
        /* Dernière ligne sans nom, faite de nombres seulement, sous des lignes toutes nommées. */
        const anonyme = lignes.length > 2 && !derniere[0] && derniere.every(c => !c || this.chiffree(c)) && lignes.slice(0, -1).every(l => l[0]);
        const nommee = (l, motif) => motif.test(simplifier(l.find(Boolean))) && l.some(c => c && this.chiffree(c));
        const sure = l => (l === derniere && anonyme) || PIED_DE_PAGE.test(simplifier(l.find(Boolean))) || nommee(l, LIGNE_TOTAL);
        /* Limite : un élève Max en dernière ligne passe encore pour un total. */
        const derniereDonnee = lignes.findLastIndex(l => !sure(l) && !nommee(l, TOTAL_EN_BAS));
        const total = (l, i) => sure(l) || (i > derniereDonnee && nommee(l, TOTAL_EN_BAS));
        const donnees = lignes.filter((l, i) => !total(l, i));
        return donnees.length ? { donnees, ecartees: [...new Set(lignes.filter(total).map(l => (l[0] || l.find(Boolean)).slice(0, 40)))].slice(0, 10) }
            : { donnees: lignes, ecartees: [] };
    },

    /**
     * Table typée, ou null si le tableau est vide.
     *
     * @param {string} nom - Nom de la table.
     * @param {string[][]} brutes - Cases, ligne par ligne.
     * @returns {?Object} { nom, colonnes: { nom, type, ignorees, unite?, ambigue? }[], lignes }, plus, s'il y a lieu :
     *     ecartees (lignes de total retirées), sansEntete, largeur (colonnes du fichier, quand toutes ne sont pas lues).
     */
    typer(nom, brutes) {
        const pleines = brutes.map(l => l.map(c => c.trim())).filter(l => l.some(Boolean));
        const entiere = pleines.reduce((max, l) => Math.max(max, l.findLastIndex(Boolean) + 1), 0);
        if (!entiere) {
            return null;
        }
        const largeur = Math.min(entiere, this.COLONNES_MAX);
        const coupees = pleines.map(l => l.slice(0, largeur)).filter(l => l.some(Boolean));
        const { titres, suite, sansEntete } = this.lireTitres(coupees, largeur);
        const brutesUtiles = coupees.slice(suite);
        const { donnees, ecartees } = brutesUtiles.length ? this.separerTotaux(brutesUtiles) : { donnees: [], ecartees: [] };
        const pris = new Set();
        const colonnes = titres.map((titre, i) => {
            const colonne = this.typerColonne(donnees.map(l => l[i] || ''));
            const entete = colonne.type === 'texte' && titre.split('\n').length > LIGNES_TITRE_MAX;
            /* Sur une seule ligne : le modèle doit pouvoir le recopier. */
            const voulu = entete ? 'Nom' : titre.replace(/\s+/g, ' ');
            const libre = this.nomLibre(voulu || 'colonne ' + (i + 1), pris);
            pris.add(simplifier(libre));
            return { nom: libre, ...colonne };
        /* Colonne de mise en page, sans nom ni valeur. */
        }).filter((c, i) => titres[i] || c.valeurs.some(v => v !== null));
        return {
            nom: nom,
            colonnes: colonnes.map(({ valeurs, ...c }) => c),
            lignes: donnees.map((_, n) => colonnes.map(c => c.valeurs[n])),
            ...(ecartees.length ? { ecartees } : {}),
            ...(sansEntete ? { sansEntete } : {}),
            ...(entiere > largeur ? { largeur: entiere } : {})
        };
    },

    /**
     * Nom suivi d'un numéro s'il est déjà pris, sans tenir compte de la casse ni des accents.
     *
     * @param {string} nom - Nom voulu.
     * @param {Set<string>} occupes - Noms déjà donnés, passés par simplifier.
     * @returns {string}
     */
    nomLibre(nom, occupes) {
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
            tables.push({ ...table, nom: this.nomLibre(table.nom, new Set(tables.map(x => simplifier(x.nom)))) });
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

    /** Indique si un format compte des heures au-delà de 24 : [h]:mm. */
    formatDuree(id, code) {
        return code === undefined ? id === 46 : /\[(h+|m+|s+)\]/i.test(code);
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
            return { duree: this.formatDuree(Number(id), code), date: this.formatDate(Number(id), code), pourcentage: code === undefined ? ['9', '10'].includes(id) : code.includes('%') };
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
                return enfants(c, 'f').length ? FORMULE_SANS_VALEUR : '';
            }
            if (type === 's') {
                return textes[Number(v.textContent)] || '';
            }
            if (type && type !== 'n') {
                return type === 'b' ? String(v.textContent === '1') : v.textContent;
            }
            const format = formats[Number(c.getAttribute('s') || 0)] || {};
            if (format.duree) {
                return this.nombreClasseur(Number(v.textContent) * 24) + ' h';
            }
            return format.date ? this.dateExcel(Number(v.textContent), origine) : this.nombreClasseur(v.textContent, format.pourcentage);
        };
        const feuilles = [];
        for (const feuille of enfants(classeur, 'sheet')) {
            const lien = liens.get(feuille.getAttributeNS(XML_RELATION, 'id'));
            /* Une feuille de graphique n'a pas de cases. Une feuille masquée peut contenir ce qu'on ne sait pas envoyer. */
            if (!lien || !lien.getAttribute('Type').endsWith('/worksheet') || ['hidden', 'veryHidden'].includes(feuille.getAttribute('state'))) {
                continue;
            }
            const cible = lien.getAttribute('Target');
            const page = await xml(cible.startsWith('/') ? cible.slice(1) : 'xl/' + cible);
            /* "AB12" : colonne 28, ligne 12. */
            const colonne = lettres => [...lettres].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;
            const numeros = [];
            const lignes = enfants(page, 'row').map((row) => {
                numeros.push(Number(row.getAttribute('r')) || (numeros.at(-1) || 0) + 1);
                const ligne = [];
                for (const c of enfants(row, 'c')) {
                    /* Sans adresse, la case suit la précédente. */
                    const lettres = /^[A-Z]+/.exec(c.getAttribute('r') || '');
                    const rang = lettres ? colonne(lettres[0]) : ligne.length;
                    const contenu = valeur(c);
                    if (contenu) {
                        ligne[rang] = contenu;
                    }
                }
                return Array.from(ligne, x => x || '');
            });
            /* Cases fusionnées vers le bas : "3A" au-dessus de deux élèves vaut pour les deux. */
            for (const fusion of enfants(page, 'mergeCell')) {
                const [, lettres, haut, , bas] = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(fusion.getAttribute('ref')) || [];
                const premiere = numeros.indexOf(Number(haut));
                const contenu = premiere >= 0 && (lignes[premiere][colonne(lettres)] || '');
                for (let n = premiere + 1; contenu && numeros[n] <= Number(bas); n++) {
                    const ligne = lignes[n];
                    while (ligne.length <= colonne(lettres)) {
                        ligne.push('');
                    }
                    ligne[colonne(lettres)] = ligne[colonne(lettres)] || contenu;
                }
            }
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
            if (!type && c.getAttributeNS(XML_TABLE, 'formula')) {
                return FORMULE_SANS_VALEUR;
            }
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
        const masques = new Set([...racine.getElementsByTagNameNS(XML_STYLE, 'table-properties')]
            .filter(p => p.getAttributeNS(XML_TABLE, 'display') === 'false').map(p => p.parentNode.getAttributeNS(XML_STYLE, 'name')));
        /* Ni feuille masquée, ni copie gardée d'un autre fichier (table-source). */
        const visibles = [...racine.getElementsByTagNameNS(XML_TABLE, 'table')].filter(f => !masques.has(f.getAttributeNS(XML_TABLE, 'style-name'))
            && ![...f.children].some(x => x.localName === 'table-source'));
        return visibles.map((feuille) => {
            const lignes = [];
            /* Cases fusionnées vers le bas, par colonne : leur contenu et le nombre de lignes qu'elles couvrent encore. */
            const fusions = new Map();
            for (const row of feuille.getElementsByTagNameNS(XML_TABLE, 'table-row')) {
                const ligne = [];
                let vides = 0;
                for (const c of row.children) {
                    if (!['table-cell', 'covered-table-cell'].includes(c.localName)) {
                        continue;
                    }
                    const rang = ligne.length + vides;
                    const fusion = c.localName === 'covered-table-cell' && fusions.get(rang);
                    const contenu = valeur(c) || (fusion && fusion.reste > 0 ? fusion.contenu : '');
                    const couvertes = Number(c.getAttributeNS(XML_TABLE, 'number-rows-spanned') || 1);
                    if (contenu && couvertes > 1) {
                        fusions.set(rang, { contenu, reste: couvertes });
                    }
                    if (contenu) {
                        ligne.push(...Array(vides).fill(''), ...Array(repetition(c, 'columns')).fill(contenu));
                        vides = 0;
                    } else {
                        vides += repetition(c, 'columns');
                    }
                }
                fusions.forEach((f) => { f.reste -= repetition(row, 'rows'); });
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
