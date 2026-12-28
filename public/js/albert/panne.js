/*
 * albert/panne.js
 * Messages d'un modèle indisponible, saturé ou muet, d'après les seules réponses de l'API.
 *
 * Aucun autre appel : l'API n'a pas de route qui annonce une panne (/health répond 200
 * pendant celle du 28 décembre 2026). Un modèle muet n'est donc jamais dit en panne :
 * il peut aussi rédiger une longue réponse.
 * repondre, erreurAppel (albert.js) et vecteurs (albert/passages.js) appellent ces fonctions.
 * Complète l'objet Albert d'albert.js, chargé avant lui.
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

Object.assign(Albert, {
    /**
     * L'utilisateur peut changer de modèle : l'invité d'un kiosque suit celui du poste maître.
     *
     * @returns {boolean} false pour l'invité d'un kiosque.
     */
    choixModele() {
        return !(typeof SERVEUR !== 'undefined' && SERVEUR.kiosque && SERVEUR.kiosque.role === 'eleve');
    },

    /**
     * Nom affiché du modèle demandé.
     *
     * @param {Object} requete - Corps envoyé à Albert.
     * @returns {string} Nom des réglages, ou l'alias d'un modèle qui n'y est pas.
     */
    nomModele(requete) {
        /* modelesDispo : stockage.js, absent des tests. */
        const modeles = typeof modelesDispo !== 'undefined' ? modelesDispo : this.MODELES;
        const modele = modeles.find(m => m.id === requete.model);
        return modele ? modele.nom : requete.model;
    },

    /**
     * La requête contient une image : changer de modèle dans les réglages n'y ferait rien.
     *
     * @param {Object} requete - Corps envoyé à Albert.
     * @returns {boolean} true si un message porte une image.
     */
    contientImage(requete) {
        const parts = (requete.messages || []).flatMap(m => (Array.isArray(m.content) ? m.content : []));
        return parts.some(part => part.type === 'image_url');
    },

    /**
     * Erreur d'un modèle qu'Albert dit lui-même indisponible ou saturé.
     *
     * Un 502, 503 ou 504 sans ce texte peut venir du relais ou du serveur : le modèle n'est pas accusé.
     * Erreur sans status : repondreAvecOutils relancerait sinon la demande sans outils.
     *
     * @param {number} status - Code HTTP.
     * @param {?Object} corps - Corps JSON de la réponse, s'il existe.
     * @param {Object} requete - Corps envoyé à Albert.
     * @returns {?Error} Erreur à afficher, ou null si la réponse ne parle pas du modèle.
     */
    erreurModele(status, corps, requete) {
        const texte = JSON.stringify(corps || '');
        const indisponible = status === 500 && texte.includes('503 Service Unavailable');
        const sature = status === 503 && /too busy/i.test(texte);
        if (!indisponible && !sature) {
            return null;
        }
        if (requete.model === this.MODELE_VECTEURS) {
            return new Error(t('erreur.sources-indisponibles'));
        }
        const modele = this.nomModele(requete);
        if (sature) {
            return new Error(t('erreur.modele-sature', { modele: modele }));
        }
        if (this.contientImage(requete)) {
            return new Error(t('erreur.images-indisponibles'));
        }
        return new Error(t(this.choixModele() ? 'erreur.modele-indisponible-choix' : 'erreur.modele-indisponible', { modele: modele }));
    },

    /**
     * Erreur d'un modèle qui n'a rien rendu avant la fin du délai, ou avant la coupure du relais.
     *
     * @param {Object} requete - Corps envoyé à Albert.
     * @returns {Error} Erreur à afficher.
     */
    erreurDelai(requete) {
        if (requete.model === this.MODELE_VECTEURS) {
            return new Error(t('erreur.sources-delai'));
        }
        const conseil = this.choixModele() && !this.contientImage(requete);
        return new Error(t(conseil ? 'erreur.modele-delai-choix' : 'erreur.modele-delai', { modele: this.nomModele(requete) }));
    },

    /**
     * Erreur d'une requête abandonnée : délai dépassé, relais injoignable ou bouton Arrêter.
     *
     * WebKit rejette fetch avec une AbortError à la place de la raison : la page dirait "Question annulée".
     *
     * @param {AbortSignal} signal - Signal de la requête, déjà déclenché.
     * @param {Object} requete - Corps envoyé à Albert.
     * @returns {Error} Erreur à afficher, ou l'AbortError du bouton Arrêter.
     */
    erreurAbandon(signal, requete) {
        return signal.reason.name === 'TimeoutError' ? this.erreurDelai(requete) : signal.reason;
    }
});
