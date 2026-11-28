/*
 * socle/stockage.js
 * Garde contre le cadrage, stockage, état partagé : premier des scripts qui
 * lisent l'état de l'interface.
 *
 * Les scripts de l'interface sont des scripts classiques qui partagent
 * leurs variables globales. Leur ordre de chargement est la liste SCRIPTS
 * de socle/chargement.js.
 * Ce fichier définit $, lire, ecrire, reglages, conversation et historique.
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Septembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

/**
 * Raccourci pour document.getElementById.
 *
 * @param {string} id - Identifiant de l'élément.
 * @returns {?HTMLElement} L'élément, ou null.
 */
const $ = (id) => document.getElementById(id);

/* Dernière action : toucher ou clic, ou clavier. Sur iPad, WebKit montrait le contour de focus après un toucher,
   sur le premier lien d'une boîte qui s'ouvre (DINUM dans À propos) : base.css le retire hors clavier. */
document.addEventListener('pointerdown', () => {
    document.documentElement.dataset.saisie = 'pointeur';
}, true);
document.addEventListener('keydown', () => {
    document.documentElement.dataset.saisie = 'clavier';
}, true);

/**
 * Ouvre un volet en colonne sans lui laisser le focus, que show() lui donne.
 *
 * @param {HTMLDialogElement} volet - Menu ou bibliothèque.
 */
function montrerSansFocus(volet) {
    const avant = document.activeElement;
    volet.show();
    if (avant && avant !== document.body) {
        avant.focus();
    }
    /* L'élément d'avant a pu être masqué entre-temps (le bouton Saisir de l'accueil) : sur iPad, le focus
       restait dans le volet, et la boîte de bienvenue l'y rendait en fermant, cerclé d'orange. */
    if (volet.contains(document.activeElement)) {
        document.activeElement.blur();
    }
}

/* Langue de l'interface, avant le premier texte affiché : celle du
   navigateur au premier lancement, puis celle choisie dans les réglages. */
try {
    I18n.definir(localStorage.getItem('albert-go.langue') || I18n.defaut());
} catch (err) {
    I18n.definir(I18n.defaut());
}

/*
Dans le cadre d'un autre site : un lien seul, puis arrêt (docs/SECURITE.md, E2).
Pages ne permet pas l'en-tête X-Frame-Options.
Les scripts suivants échouent alors dès leur premier accès au DOM.
*/
if (window.top !== window.self) {
    const lien = document.createElement('a');
    lien.href = location.href;
    lien.target = '_top';
    lien.textContent = t('erreur.hors-cadre');
    const paragraphe = document.createElement('p');
    paragraphe.className = 'hors-cadre';
    paragraphe.append(lien);
    document.body.replaceChildren(paragraphe);
    throw new Error('Albert Go ne s\'affiche pas dans le cadre d\'un autre site.');
}

/* Données effacées à la fermeture de l'onglet en mode partagé. */
const SENSIBLES = ['cle', 'cle-recherche', 'historique', 'conversations', 'bibliotheque'];

/** Mode partagé : clé, questions et conversations en sessionStorage. */
let partage = false;

/**
 * Stockage à utiliser pour une donnée.
 *
 * @param {string} nom - Nom de la donnée, sans préfixe.
 * @returns {Storage} sessionStorage pour une donnée sensible en mode partagé, sinon localStorage.
 */
function stockage(nom) {
    if (partage && SENSIBLES.includes(nom)) {
        return sessionStorage;
    }
    return localStorage;
}

/**
 * Lit une donnée enregistrée.
 *
 * @param {string} nom - Nom de la donnée, sans le préfixe "albert-go.".
 * @param {?string} defaut - Valeur si rien n'est enregistré.
 * @returns {?string} Valeur lue, ou defaut.
 */
function lire(nom, defaut) {
    /* Le stockage peut être bloqué (navigation privée). */
    try {
        const valeur = stockage(nom).getItem('albert-go.' + nom);
        if (valeur === null) {
            return defaut;
        }
        return valeur;
    } catch (err) {
        return defaut;
    }
}

/**
 * Enregistre une donnée, ou l'efface si la valeur est null.
 *
 * @param {string} nom - Nom de la donnée, sans le préfixe "albert-go.".
 * @param {?string} valeur - Valeur à enregistrer, ou null pour effacer.
 * @returns {boolean} false si le stockage est bloqué ou plein.
 */
function ecrire(nom, valeur) {
    try {
        if (valeur === null) {
            stockage(nom).removeItem('albert-go.' + nom);
        } else {
            stockage(nom).setItem('albert-go.' + nom, valeur);
        }
        return true;
    } catch (err) {
        /* Stockage bloqué ou plein : la valeur est perdue au rechargement. */
        return false;
    }
}

/* Clé conservée par défaut ; le mode partagé se coche à la connexion ou dans les réglages. Le kiosque l'impose. */
partage = lire('partage', 'non') === 'oui';

/* Une ancienne version rangeait la clé dans localStorage : on l'efface. */
if (partage) {
    for (const nom of SENSIBLES) {
        try {
            localStorage.removeItem('albert-go.' + nom);
        } catch (err) {
            /* Stockage bloqué. */
        }
    }
}

/*
Mode partagé. Le navigateur restaure sessionStorage quand on rouvre un onglet
fermé : il faut effacer. Mais pagehide ne distingue pas fermeture et
rechargement. Donc pagehide pose seulement une marque, et le chargement
suivant décide : rechargement, on garde tout ; sinon, on efface.
Onglet masqué au pagehide : sans doute gelé par une extension, pas de marque.
*/
const MARQUE_FERMETURE = 'albert-go.fermeture';

window.addEventListener('pagehide', () => {
    if (partage && document.visibilityState === 'visible') {
        try {
            sessionStorage.setItem(MARQUE_FERMETURE, 'oui');
        } catch (err) {
            /* Stockage bloqué : rien à effacer plus tard. */
        }
    }
});

/**
 * Indique si la page vient d'être rechargée (F5, Ctrl+R, tirer pour rafraîchir).
 *
 * @returns {boolean} true pour un rechargement.
 */
function estRechargement() {
    const navigation = performance.getEntriesByType('navigation')[0];
    return !!navigation && navigation.type === 'reload';
}

try {
    if (sessionStorage.getItem(MARQUE_FERMETURE)) {
        sessionStorage.removeItem(MARQUE_FERMETURE);
        if (partage && !estRechargement()) {
            for (const nom of SENSIBLES) {
                ecrire(nom, null);
            }
        }
    }
} catch (err) {
    /* Stockage bloqué. */
}

/**
 * Active ou désactive le mode partagé, en déplaçant les données sensibles.
 *
 * Écrit dans la cible avant d'effacer la source : un historique volumineux
 * peut dépasser le quota de sessionStorage, et il serait alors perdu.
 *
 * @param {boolean} actif - true pour le mode partagé.
 * @returns {boolean} false si la cible a refusé les données, rien n'ayant bougé.
 */
function changerPartage(actif) {
    const valeurs = SENSIBLES.map(nom => lire(nom, null));
    const sources = SENSIBLES.map(nom => stockage(nom));
    partage = actif;
    const ecrites = [];
    for (const [i, nom] of SENSIBLES.entries()) {
        if (valeurs[i] === null) {
            continue;
        }
        if (!ecrire(nom, valeurs[i])) {
            /* Retour en arrière : la source a tout, la cible ne garde rien. */
            ecrites.forEach(rang => ecrire(SENSIBLES[rang], null));
            partage = !actif;
            return false;
        }
        ecrites.push(i);
    }
    SENSIBLES.forEach((nom, i) => {
        if (valeurs[i] !== null && sources[i] !== stockage(nom)) {
            sources[i].removeItem('albert-go.' + nom);
        }
    });
    ecrire('partage', actif ? 'oui' : 'non');
    return true;
}

/**
 * Température enregistrée, ramenée aux bornes du curseur.
 *
 * @returns {number} Température entre 0 et Albert.TEMPERATURE_MAX, ou la valeur conseillée.
 */
function temperatureLue() {
    const valeur = parseFloat(lire('temperature', ''));
    if (!Number.isFinite(valeur)) {
        return Albert.CONSEILLES.temperature;
    }
    return Math.min(Albert.TEMPERATURE_MAX, Math.max(0, valeur));
}

/**
 * Top-k enregistré, ramené aux bornes du curseur.
 *
 * @returns {number} Entier de 1 à Albert.TOP_K_SANS_LIMITE, ou la valeur conseillée.
 */
function topKLu() {
    const valeur = parseInt(lire('top-k', ''), 10);
    if (!Number.isFinite(valeur)) {
        return Albert.CONSEILLES.topK;
    }
    return Math.min(Albert.TOP_K_SANS_LIMITE, Math.max(1, valeur));
}

/**
 * Échanges relus, ramenés aux bornes du curseur.
 *
 * L'ancien interrupteur "mémoire" est repris : "non" valait aucun échange.
 *
 * @returns {number} Entier de 0 à Albert.ECHANGES_TOUS, ou la valeur conseillée.
 */
function echangesLus() {
    const valeur = parseInt(lire('echanges', ''), 10);
    if (!Number.isFinite(valeur)) {
        return lire('memoire', 'oui') === 'non' ? 0 : Albert.CONSEILLES.echanges;
    }
    return Math.min(Albert.ECHANGES_TOUS, Math.max(0, valeur));
}

/** Compétences de la carte du même nom, dans l'ordre où leur consigne s'ajoute : nom d'enregistrement, valeur par défaut et, s'il le faut, la propriété de Albert.OUTILS qui la réserve à certains modules. */
const COMPETENCES = {
    ecritureSoignee: { cle: 'ecriture-soignee', defaut: 'oui' },
    styleDirect: { cle: 'style-direct', defaut: 'oui' },
    sansRedite: { cle: 'sans-redite', defaut: 'oui', module: 'documents' }
};

/** Réglages de l'utilisateur, lus au démarrage. */
const reglages = {
    modele: lire('modele', Albert.CONSEILLES.modele),
    /* Une valeur illisible donnerait NaN, envoyé en "temperature": null. */
    temperature: temperatureLue(),
    topK: topKLu(),
    echanges: echangesLus(),
    langue: I18n.langue,
    voixEnLigne: lire('voix-en-ligne', 'non') === 'oui',
    /* Idées de l'accueil de Discussion. */
    idees: lire('idees', 'oui') === 'oui',
    ...Object.fromEntries(Object.entries(COMPETENCES).map(([nom, c]) => [nom, lire(c.cle, c.defaut) === 'oui'])),
    /* Internet, pour la recherche et les images Wikimedia. L'ancien réglage images
       ne sert que tant que celui-ci n'a jamais été écrit : sinon on ne pourrait plus le désactiver. */
    recherche: lire('recherche', lire('images', 'oui')) === 'oui',
    /* Un interrupteur par outil local, activé par défaut. */
    ...Object.fromEntries(Object.keys(OUTILS_LOCAUX).map(nom => [nom, lire(nom, 'oui') === 'oui'])),
    /* Moteurs cochés, séparés par des virgules. "fournisseur" : ancien réglage, un seul moteur. */
    fournisseurs: lire('fournisseurs', lire('fournisseur', '')).split(',').filter(Boolean),
    cx: lire('cx', Recherche.CX),
    cleRecherche: lire('cle-recherche', null)
};

/* Retiré le 28/11/2026 : la clé est chiffrée, Coffre.chargerCle (app.js) la lit.
// En ligne ou serveur sans clé, celle de l'utilisateur ; sinon le serveur garde la sienne.
if (Albert.CLE_PAGE) {
    Albert.cle = lire('cle', null);
}
*/
if (typeof Lecture !== 'undefined') {
    Lecture.enLigne = reglages.voixEnLigne;
}

/** Modèles proposés : liste de secours tant que /v1/models n'a pas répondu. */
let modelesDispo = Albert.MODELES;

/**
 * Modèle choisi dans les réglages.
 *
 * @returns {Object} Le modèle choisi, ou le premier de la liste s'il n'existe plus.
 */
function modeleActuel() {
    return modelesDispo.find(m => m.id === reglages.modele) || modelesDispo[0];
}

/** Messages de la conversation en cours : { role, content, affiche? } (affiche : texte de la bulle). */
let conversation = [];

/** Questions posées, la plus récente en premier. */
let historique = [];
try {
    historique = JSON.parse(lire('historique', '[]'));
} catch (err) {
    /* Historique illisible : on repart de zéro. */
}
if (!Array.isArray(historique)) {
    historique = [];
}

/** Position dans l'historique pendant le rappel : -1 pour la saisie en cours. */
let position = -1;

/** Saisie en cours, gardée pendant qu'on parcourt l'historique. */
let brouillon = '';
