/*
 * socle/coffre.js
 * Chiffre la clé Albert (AES-GCM 256) avant de l'écrire dans albert-go.cle.
 * La clé de chiffrement reste dans IndexedDB et le navigateur refuse de l'exporter.
 * Un script lancé dans la page ou une copie du profil retrouve quand même la clé.
 * Utilisé par cle.js et app.js.
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Novembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

/** Uint8Array vers texte base64. */
const versBase64 = octets => btoa(String.fromCharCode(...octets));

/** Texte base64 vers Uint8Array. */
const depuisBase64 = texte => Uint8Array.from(atob(texte), c => c.charCodeAt(0));

/**
 * Rejette la promesse si elle dépasse le délai.
 *
 * @param {Promise<*>} promesse - Promesse à limiter.
 * @param {number} ms - Délai en millisecondes.
 * @returns {Promise<*>} Résultat de la promesse.
 */
function avecDelai(promesse, ms) {
    let minuteur;
    const limite = new Promise((ok, ko) => {
        minuteur = setTimeout(() => ko(new Error('IndexedDB ne répond pas.')), ms);
    });
    return Promise.race([promesse, limite]).finally(() => clearTimeout(minuteur));
}

const Coffre = {
    /** Sans ce préfixe, la valeur est une ancienne clé en clair. */
    PREFIXE: 'v1:',

    /** Si indexedDB.open ne répond pas (bogue signalé sous Safari 14.1, non vérifié ici), la page ne reste pas vide. */
    DELAI_MS: 3000,

    /** Remplacé dans les tests. */
    magasin: {
        lire() {
            return Coffre.idb('readonly', magasin => magasin.get('cle-aes'));
        },
        ajouter(cle) {
            return Coffre.idb('readwrite', magasin => magasin.add(cle, 'cle-aes'));
        }
    },

    /**
     * Une transaction sur le magasin "coffre" de la base IndexedDB "albert-go-coffre".
     *
     * @param {string} mode - "readonly" ou "readwrite".
     * @param {function(IDBObjectStore): IDBRequest} action - Requête à faire.
     * @returns {Promise<*>} Résultat de la requête, une fois la transaction terminée.
     */
    idb(mode, action) {
        return new Promise((ok, ko) => {
            /* projet.js utilise déjà la base "albert-go". */
            const ouverture = indexedDB.open('albert-go-coffre', 1);
            ouverture.onupgradeneeded = () => ouverture.result.createObjectStore('coffre');
            ouverture.onerror = () => ko(ouverture.error);
            ouverture.onsuccess = () => {
                const base = ouverture.result;
                /* Sans ce try, une exception ici bloquerait la promesse. */
                try {
                    const transaction = base.transaction('coffre', mode);
                    const requete = action(transaction.objectStore('coffre'));
                    transaction.oncomplete = () => {
                        base.close();
                        ok(requete.result);
                    };
                    transaction.onerror = transaction.onabort = () => {
                        base.close();
                        ko(transaction.error);
                    };
                } catch (err) {
                    base.close();
                    ko(err);
                }
            };
        });
    },

    /**
     * Clé AES du navigateur, créée au premier appel.
     *
     * @returns {Promise<CryptoKey>} Clé AES-GCM non exportable.
     */
    cleAes() {
        return avecDelai(this.lireOuCreerCle(), this.DELAI_MS);
    },

    /**
     * Lit la clé AES, ou la crée si elle n'existe pas.
     *
     * @returns {Promise<CryptoKey>} Clé AES-GCM non exportable.
     */
    async lireOuCreerCle() {
        const lue = await this.magasin.lire();
        if (lue) {
            return lue;
        }
        const neuve = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        /* Si un autre onglet a rangé sa clé entre-temps, add échoue et on relit la sienne. */
        await this.magasin.ajouter(neuve).catch(() => {});
        const rangee = await this.magasin.lire();
        if (!rangee) {
            throw new Error('Clé AES non conservée.');
        }
        return rangee;
    },

    /**
     * Chiffre un texte.
     *
     * @param {string} clair - Texte à chiffrer.
     * @returns {Promise<string>} "v1:<iv base64>:<chiffré base64>".
     */
    async chiffrer(clair) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const chiffre = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await this.cleAes(), new TextEncoder().encode(clair));
        return this.PREFIXE + versBase64(iv) + ':' + versBase64(new Uint8Array(chiffre));
    },

    /**
     * Déchiffre un texte produit par chiffrer.
     *
     * @param {string} stocke - "v1:<iv base64>:<chiffré base64>".
     * @param {?CryptoKey} [cle] - Clé AES déjà lue.
     * @returns {Promise<string>} Texte clair.
     */
    async dechiffrer(stocke, cle = null) {
        const [iv, chiffre] = stocke.slice(this.PREFIXE.length).split(':').map(depuisBase64);
        const clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, cle || await this.cleAes(), chiffre);
        return new TextDecoder().decode(clair);
    },

    /**
     * Garde la clé en mémoire et l'enregistre chiffrée.
     *
     * @param {string} clair - Clé Albert.
     * @returns {Promise<boolean>} false si rien n'est enregistré : la clé ne sert que pour cette session.
     */
    async enregistrerCle(clair) {
        Albert.cle = clair;
        try {
            if (ecrire('cle', await this.chiffrer(clair))) {
                return true;
            }
        } catch (err) {
            /* http hors localhost ou IndexedDB refusé. */
        }
        /* Stockage plein compris : une ancienne clé en clair ne doit pas rester. */
        ecrire('cle', null);
        return false;
    },

    /**
     * Déchiffre la clé enregistrée dans Albert.cle. Chiffre une ancienne clé en clair.
     *
     * @returns {Promise<boolean>} false si une ancienne clé en clair n'a pas pu être chiffrée. Ne rejette jamais.
     */
    async chargerCle() {
        if (!Albert.CLE_PAGE) {
            return true;
        }
        const stocke = lire('cle', null);
        if (stocke === null) {
            return true;
        }
        if (!stocke.startsWith(this.PREFIXE)) {
            return this.enregistrerCle(stocke);
        }
        let cle;
        try {
            cle = await this.cleAes();
        } catch (err) {
            /* IndexedDB en panne ou muet : on garde le chiffré pour la prochaine ouverture. */
            return true;
        }
        try {
            Albert.cle = await this.dechiffrer(stocke, cle);
        } catch (err) {
            /* IndexedDB vidé ou chiffré abîmé : l'utilisateur saisira sa clé à nouveau. */
            ecrire('cle', null);
        }
        return true;
    }
};

/* Export pour les tests Node ; ignoré dans le navigateur. */
if (typeof module !== 'undefined') {
    module.exports = { Coffre: Coffre };
}
