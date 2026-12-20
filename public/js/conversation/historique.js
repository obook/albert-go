/*
 * historique.js
 * Conversations passées : enregistrement et réouverture depuis le menu.
 *
 * Chaque conversation est enregistrée après chaque réponse d'Albert
 * (app.js), questions et réponses comprises. Un clic dans le menu la
 * rouvre et permet de la poursuivre. Les flèches de la saisie rappellent,
 * elles, les questions seules (variable historique, stockage.js).
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Septembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

/** Conversations enregistrées, la plus récente en premier. */
let conversations = [];
try {
    conversations = JSON.parse(lire('conversations', '[]'));
} catch (err) {
    /* Données illisibles : on repart de zéro. */
}
if (!Array.isArray(conversations)) {
    conversations = [];
}

/** Identifiant de la conversation affichée, ou null si elle n'est pas encore enregistrée. */
let conversationId = null;

/* Propre à l'onglet (sessionStorage) : retrouver la conversation après un rechargement. */
const CLE_COURANTE = 'albert-go.conversation-courante';

/**
 * Retient l'identifiant de la conversation affichée dans cet onglet.
 *
 * @param {?string} id - Identifiant, ou null quand on repart d'une conversation vide.
 */
function retenirCourante(id) {
    try {
        if (id === null) {
            sessionStorage.removeItem(CLE_COURANTE);
        } else {
            sessionStorage.setItem(CLE_COURANTE, id);
        }
    } catch (err) {
        /* Stockage bloqué : la conversation ne sera pas réaffichée. */
    }
}

/**
 * Réaffiche la conversation de cet onglet après un rechargement.
 */
function rouvrirCourante() {
    let id = null;
    try {
        id = sessionStorage.getItem(CLE_COURANTE);
    } catch (err) {
        return;
    }
    const entree = conversations.find(c => c.id === id);
    if (entree) {
        rouvrirConversation(entree);
    }
}

/**
 * Écrit une liste de conversations dans le stockage.
 *
 * Stockage plein (environ 5 millions de caractères, mesuré dans Chrome
 * et Firefox) : les plus anciennes sont retirées une à une, la première
 * (la conversation en cours) est toujours gardée.
 *
 * @param {Object[]} liste - Conversations, la plus récente en premier.
 * @returns {?Object[]} Liste réellement écrite, ou null si la première seule ne tient pas.
 * @throws {Error} Si le stockage est bloqué (navigation privée).
 */
function ecrireConversations(liste) {
    /* Plus rien à garder : la clé est effacée, sinon la dernière entrée supprimée resterait dans le stockage. */
    if (!liste.length) {
        stockage('conversations').removeItem('albert-go.conversations');
        return [];
    }
    const aEcrire = liste.slice();
    while (aEcrire.length > 0) {
        try {
            stockage('conversations').setItem('albert-go.conversations', JSON.stringify(aEcrire));
            return aEcrire;
        } catch (err) {
            if (err.name !== 'QuotaExceededError') {
                throw err;
            }
            if (aEcrire.length === 1) {
                return null;
            }
            aEcrire.pop();
        }
    }
    return null;
}

/**
 * Enregistre la conversation en cours en tête de la liste.
 *
 * Au-delà des plafonds (Albert.limiterConversations), les plus anciennes sont supprimées.
 * Si le stockage est plein, un toast dit ce qui a été supprimé ou perdu.
 */
function sauverConversation() {
    const outil = Albert.OUTILS[outilActuel];
    const projet = outil.documents;
    /* Discussion : des sources cochées sans question ne font pas une conversation. */
    const sources = projet || (outil.sources && conversation.length) ? documentsProjet : [];
    const entree = Albert.entreeConversation(conversationId || Date.now().toString(36), outilActuel, conversation,
        sources, projet ? nomProjet : '', projet ? conversations.find(c => c.id === conversationId) : null);
    if (!entree) {
        return;
    }
    conversationId = entree.id;
    const autres = conversations.filter(c => c.id !== conversationId);
    const voulue = Albert.limiterConversations([entree, ...autres]);
    if (enregistrerListe(voulue)) {
        retenirCourante(conversationId);
    }
    /* Volet ouvert en permanence sur grand écran : la liste suit. */
    afficherHistorique();
    afficherCourante();
}

/**
 * Suit la conversation ouverte : titre de l'en-tête sur grand écran (la
 * conversation enregistrée, sinon le module) et invite de la saisie.
 * Composition garde le module : le nom du document est déjà au-dessus du fil.
 * Dans le menu, sa ligne est marquée comme le module actif.
 */
function afficherCourante() {
    const entree = conversations.find(c => c.id === conversationId);
    $('titre-entete').textContent = entree && !Albert.estProjet(entree) ? Albert.libelleConversation(entree) : t('module.' + outilActuel);
    /* Composition, document commencé : on demande une modification. */
    const commence = Albert.OUTILS[outilActuel].documents && conversation.some(m => m.role === 'assistant');
    $('saisie').placeholder = t(commence ? 'invite.modifier' : 'invite.' + outilActuel);
    /* Document sans nom : son titre dans la liste (première source, puis première demande). */
    $('nom-projet').placeholder = entree && Albert.estProjet(entree) ? entree.titre : t('documents.nom');
    for (const ligne of document.querySelectorAll('.liste-historique .titre-conversation')) {
        marquerLigne(ligne);
    }
}

/**
 * Marque une ligne du menu si sa conversation est celle qui est ouverte.
 *
 * @param {HTMLButtonElement} ligne - Bouton du titre (ligneHistorique).
 */
function marquerLigne(ligne) {
    if (ligne.dataset.id === conversationId) {
        ligne.setAttribute('aria-current', 'true');
    } else {
        ligne.removeAttribute('aria-current');
    }
}

/**
 * Écrit la liste des conversations, en disant ce que le stockage a refusé.
 *
 * @param {Array<Object>} voulue - Liste à enregistrer.
 * @returns {boolean} true si le stockage a pris la liste.
 */
function enregistrerListe(voulue) {
    let ecrite;
    try {
        ecrite = ecrireConversations(voulue);
    } catch (err) {
        /* Stockage bloqué : l'historique ne vit que le temps de la page. */
        conversations = voulue;
        return false;
    }
    if (ecrite === null) {
        /* Rien n'a changé dans le stockage : on garde l'ancienne liste. */
        toast(t('toast.conversation-longue'));
        return false;
    }
    const supprimees = voulue.length - ecrite.length;
    if (supprimees > 0) {
        toast(tn('toast.memoire-pleine', supprimees, { nombre: supprimees }));
    }
    conversations = ecrite;
    return true;
}

/**
 * Rouvre une conversation enregistrée pour la relire ou la poursuivre.
 *
 * @param {Object} entree - Conversation enregistrée { id, titre, date, messages }.
 */
function rouvrirConversation(entree) {
    nouvelleConversation();
    /* Les conversations enregistrées avant les outils n'ont pas de champ outil. */
    outilActuel = entree.outil || 'discuter';
    ecrire('outil', outilActuel);
    afficherOutil();
    afficher();
    conversation = entree.messages.slice();
    if (Albert.estProjet(entree)) {
        /* Document enregistré avant que le gras soit retiré à la réception, ou avant les numéros de version. */
        conversation = Albert.numeroterVersions(conversation.map(m => (m.role === 'assistant' ? { ...m, content: Albert.sansGras(m.content) } : m)));
    }
    choisirSources(entree.sources || []);
    nomProjet = entree.nom || '';
    afficherDocuments();
    conversationId = entree.id;
    retenirCourante(conversationId);
    afficherCourante();
    afficherReglages();
    if (outilActuel === 'rediger') {
        rouvrirRedaction(conversation);
        return;
    }
    afficherFil();
}

/**
 * Réaffiche dans le fil les messages de la conversation en cours.
 */
function afficherFil() {
    $('fil').replaceChildren();
    for (const message of conversation) {
        /* Traduction enregistrée avant qu'on garde la langue : on prend la langue cible actuelle. */
        let langue = message.langue;
        if (!langue && outilActuel === 'traduire') {
            langue = langueCible;
        }
        ajouter(message.role, message.affiche || message.content, langue, false, message.recherches);
    }    boutonsEchange();
}

/**
 * Supprime une conversation, après confirmation.
 *
 * La conversation affichée reste à l'écran ; seul son enregistrement part.
 *
 * @param {Object} entree - Conversation enregistrée.
 * @param {string} libelle - Titre affiché dans la boîte de confirmation.
 */
function demanderSuppression(entree, libelle) {
    $('texte-confirmer-suppression').textContent = libelle;
    /* Un document supprimé laisse ses sources dans la bibliothèque : la question le dit. */
    $('titre-confirmer-suppression').textContent = t(Albert.estProjet(entree) ? 'confirmer-suppression.projet' : 'confirmer-suppression.titre');
    /* Sinon Échap reprendrait la réponse précédente. */
    $('confirmer-suppression').returnValue = '';
    $('confirmer-suppression').addEventListener('close', () => {
        if ($('confirmer-suppression').returnValue !== 'oui') {
            return;
        }
        const restantes = conversations.filter(c => c.id !== entree.id);
        try {
            ecrireConversations(restantes);
        } catch (err) {
            /* Stockage bloqué : la liste en mémoire suffit. */
        }
        conversations = restantes;
        if (conversationId === entree.id) {
            conversationId = null;
            retenirCourante(null);
            afficherCourante();
        }
        afficherHistorique();
        toast(t('toast.conversation-supprimee'));
    }, { once: true });
    $('confirmer-suppression').showModal();
}

/** Durée d'un appui long, en millisecondes. */
const APPUI_LONG = 600;

/** Glissement au-delà duquel l'appui devient un défilement de la liste. */
const TOLERANCE_APPUI = 10;

/** Vrai entre le déclenchement d'un appui long et le clic qu'il provoque. */
let appuiLongDeclenche = false;

/*
Enregistré avant celui de menu.js (ordre des scripts d'index.html) : il le
court-circuite, sinon le clic qui suit un appui long fermerait le volet et
rouvrirait la conversation.
*/
/* Sauté sous Node, où le fichier n'est chargé que pour ses tests. */
if (typeof document !== 'undefined') {
    $('menu').addEventListener('click', (e) => {
        if (appuiLongDeclenche) {
            appuiLongDeclenche = false;
            e.stopImmediatePropagation();
            e.preventDefault();
        }
    }, true);
}

/**
 * Arme l'appui long et le clic droit sur un élément.
 *
 * @param {HTMLElement} element - Élément qui reçoit le geste.
 * @param {Function} action - Appelée au bout du délai, ou au clic droit.
 */
function armerAppuiLong(element, action) {
    let minuteur = null;
    let depart = null;
    const arreter = () => {
        clearTimeout(minuteur);
        minuteur = null;
    };
    element.addEventListener('pointerdown', (e) => {
        appuiLongDeclenche = false;
        depart = { x: e.clientX, y: e.clientY };
        minuteur = setTimeout(() => {
            appuiLongDeclenche = true;
            action();
        }, APPUI_LONG);
    });
    element.addEventListener('pointermove', (e) => {
        if (!depart) {
            return;
        }
        const ecart = Math.hypot(e.clientX - depart.x, e.clientY - depart.y);
        if (ecart > TOLERANCE_APPUI) {
            arreter();
        }
    });
    for (const nom of ['pointerup', 'pointercancel', 'pointerleave']) {
        element.addEventListener(nom, arreter);
    }
    /* Clic droit sur ordinateur ; sur téléphone, empêche le menu du système. */
    element.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (!appuiLongDeclenche) {
            action();
        }
    });
}

/** Minuscules sans accents : "Élysée" et "elysee" se valent. */
function sansAccents(texte) {
    return texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * Conversations dont le titre, le nom ou un message contient le texte cherché.
 *
 * @param {Object[]} liste - Conversations enregistrées.
 * @param {string} texte - Texte saisi dans la recherche.
 * @returns {Object[]} Conversations trouvées, dans le même ordre.
 */
function filtrerConversations(liste, texte) {
    const cherche = sansAccents(texte.trim());
    if (!cherche) {
        return liste;
    }
    return liste.filter(c => [c.titre, c.nom, ...c.messages.map(m => m.affiche || m.content)]
        .some(x => typeof x === 'string' && sansAccents(x).includes(cherche)));
}

/**
 * Remplit les listes du menu, discussions et documents, chacune filtrée par sa recherche.
 */
function afficherHistorique() {
    const discussions = conversations.filter(c => !Albert.estProjet(c));
    const trouvees = filtrerConversations(discussions, $('recherche-historique').value);
    $('liste-historique').replaceChildren(...trouvees.map(ligneHistorique));
    $('historique-vide').hidden = trouvees.length > 0;
    $('historique-vide').textContent = t(discussions.length > 0 ? 'historique.aucune' : 'historique.vide');
    const documents = conversations.filter(c => Albert.estProjet(c));
    const documentsTrouves = filtrerConversations(documents, $('recherche-projets').value);
    $('liste-projets').replaceChildren(...documentsTrouves.map(ligneHistorique));
    $('projets-vide').hidden = documents.length === 0 || documentsTrouves.length > 0;
    /* Liste vide : rien à chercher. */
    for (const [nom, liste] of [['historique', discussions], ['projets', documents]]) {
        $('loupe-' + nom).hidden = liste.length === 0;
        if (!liste.length && !$('recherche-' + nom).hidden) {
            montrerRecherche(nom, false);
        }
    }
}

/**
 * Montre ou cache le champ de recherche d'une liste du menu ; caché, il est vidé et la liste revient entière.
 *
 * @param {string} nom - "historique" (discussions) ou "projets" (documents).
 * @param {boolean} montrer - true pour montrer le champ.
 */
function montrerRecherche(nom, montrer) {
    const champ = $('recherche-' + nom);
    champ.hidden = !montrer;
    $('loupe-' + nom).setAttribute('aria-expanded', String(montrer));
    if (!montrer) {
        champ.value = '';
        afficherHistorique();
    }
}

/* Sauté sous Node. */
if (typeof document !== 'undefined') {
    for (const nom of ['historique', 'projets']) {
        const champ = $('recherche-' + nom);
        champ.addEventListener('input', afficherHistorique);
        champ.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                /* Sinon Échap fermerait aussi le menu. */
                e.preventDefault();
                montrerRecherche(nom, false);
                $('loupe-' + nom).focus();
            }
        });
        $('loupe-' + nom).addEventListener('click', () => {
            montrerRecherche(nom, champ.hidden);
            if (!champ.hidden) {
                champ.focus();
            }
        });
    }
}

/**
 * Ligne de la liste : le titre qui rouvre, et le bouton qui supprime.
 *
 * @param {Object} entree - Conversation enregistrée.
 * @returns {HTMLLIElement} La ligne.
 */
function ligneHistorique(entree) {
    const libelle = Albert.libelleConversation(entree);
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'titre-conversation';
    bouton.dataset.id = entree.id;
    marquerLigne(bouton);
    bouton.textContent = libelle;
    bouton.title = libelle + '\n' + I18n.dateHeure(entree.date);
    bouton.addEventListener('click', () => {
        rouvrirConversation(entree);
        viderSaisie();
    });
    /* Appui long ou clic droit : même menu que le bouton de suppression. */
    armerAppuiLong(bouton, () => {
        demanderSuppression(entree, libelle);
    });
    const supprimer = document.createElement('button');
    supprimer.type = 'button';
    supprimer.className = 'supprimer-conversation';
    supprimer.innerHTML = ICONES.points;
    supprimer.setAttribute('aria-label', t(Albert.estProjet(entree) ? 'projets.supprimer-aria' : 'historique.supprimer-aria', { titre: libelle }));
    supprimer.title = t('historique.supprimer');
    supprimer.addEventListener('click', () => {
        demanderSuppression(entree, libelle);
    });
    const li = document.createElement('li');
    li.append(bouton, supprimer);
    return li;
}

/* Export pour les tests Node ; ignoré dans le navigateur. */
if (typeof module !== 'undefined') {
    module.exports = { ecrireConversations: ecrireConversations, filtrerConversations: filtrerConversations };
}
