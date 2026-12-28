/*
 * albert/panne.test.js
 * Tests de public/js/albert/panne.js : messages d'un modèle indisponible, saturé
 * ou muet, d'après les seules réponses de l'API.
 *
 * i18n.js d'abord : albert.js lit ses textes avec t, variable globale.
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
require('../../public/js/socle/i18n.js');
const Albert = require('../../public/js/albert.js');

const ORIGINE = { fetch: globalThis.fetch, DELAI_MS: Albert.DELAI_MS };
/* Corps relevé le 28 décembre 2026, avec un code 500. */
const INDISPONIBLE = { detail: '503 Service Unavailable' };
const IMAGE = [{ type: 'image_url', image_url: { url: 'data:,' } }];
const jamais = () => new AbortController().signal;
const demande = (content = 'Bonjour') => ({ model: 'openweight-medium', messages: [{ role: 'user', content }] });

let adresses;

/** Albert rend toujours ce code et ce corps. */
function rendre(status, corps) {
    globalThis.fetch = async (url) => {
        adresses.push(url);
        return { ok: status === 200, status, json: async () => corps };
    };
}

/** Albert muet. Comme WebKit, rejette avec une AbortError au lieu de la raison de l'abandon. */
function seTaire() {
    globalThis.fetch = (url, { signal }) => new Promise((ok, ko) => {
        adresses.push(url);
        /* AbortSignal.timeout ne garde pas Node en vie : une vraie requête le ferait. */
        const requeteOuverte = setTimeout(() => {}, 5000);
        const rejeter = () => {
            clearTimeout(requeteOuverte);
            ko(new DOMException('Fetch is aborted', 'AbortError'));
        };
        signal.addEventListener('abort', rejeter);
        if (signal.aborted) {
            rejeter();
        }
    });
}

beforeEach(() => {
    adresses = [];
    /* Sans serveur.js, la page se croit en ligne. */
    Albert.EN_LIGNE = false;
});

afterEach(() => {
    globalThis.fetch = ORIGINE.fetch;
    Albert.DELAI_MS = ORIGINE.DELAI_MS;
    delete globalThis.SERVEUR;
});

test('modèle indisponible : le message le nomme, sans autre appel ni code HTTP', async () => {
    rendre(500, INDISPONIBLE);
    await assert.rejects(Albert.repondre(demande(), jamais()), (err) => {
        assert.strictEqual(err.message, 'Le modèle Medium est indisponible chez Albert. Essayez un autre modèle dans les réglages.');
        /* Sans status, repondreAvecOutils ne relance pas la demande sans outils. */
        assert.strictEqual(err.status, undefined);
        return true;
    });
    assert.deepStrictEqual(adresses, ['/v1/chat/completions']);
});

test('modèle saturé : réessayer, sans changer de modèle', async () => {
    rendre(503, { detail: 'Model is too busy, try again later' });
    await assert.rejects(Albert.repondre(demande(), jamais()), {
        message: 'Le modèle Medium est très demandé. Réessayez dans un instant.'
    });
});

test('autres erreurs : le modèle n\'est pas accusé, le relais ou le serveur peut être en cause', async () => {
    for (const [status, corps, message] of [
        [500, { detail: 'oups' }, 'Erreur 500 : oups'],
        [502, null, 'Albert ne répond pas. Réessayez plus tard.'],
        [503, null, 'Albert ne répond pas. Réessayez plus tard.'],
        [504, null, 'Albert ne répond pas. Réessayez plus tard.']
    ]) {
        rendre(status, corps);
        await assert.rejects(Albert.repondre(demande(), jamais()), { status, message });
    }
});

test('modèle muet : le délai dépassé nomme le modèle, même si fetch rend une AbortError', async () => {
    Albert.DELAI_MS = 10;
    seTaire();
    await assert.rejects(Albert.repondre(demande(), jamais()), {
        message: 'Le modèle Medium n\'a pas répondu à temps. Essayez un autre modèle, ou demandez une réponse plus courte.'
    });
    assert.strictEqual(adresses.length, 1);
});

test('Arrêter reste une annulation', async () => {
    seTaire();
    const arret = new AbortController();
    const reponse = Albert.repondre(demande(), arret.signal);
    arret.abort();
    await assert.rejects(reponse, { name: 'AbortError' });
});

test('image : le message ne conseille pas de changer de modèle, seul Medium est utilisé pour les lire', async () => {
    rendre(500, INDISPONIBLE);
    await assert.rejects(Albert.repondre(demande(IMAGE), jamais()), {
        message: 'La lecture des images est indisponible chez Albert. Réessayez plus tard.'
    });
    Albert.DELAI_MS = 10;
    seTaire();
    await assert.rejects(Albert.repondre(demande(IMAGE), jamais()), {
        message: 'Le modèle Medium n\'a pas répondu à temps. Réessayez plus tard.'
    });
});

test('invité d\'un kiosque : il ne choisit pas le modèle', async () => {
    globalThis.SERVEUR = { kiosque: { role: 'eleve' } };
    rendre(500, INDISPONIBLE);
    await assert.rejects(Albert.repondre(demande(), jamais()), {
        message: 'Le modèle Medium est indisponible chez Albert. Réessayez plus tard.'
    });
    assert.strictEqual(Albert.choixModele(), false);
});

test('recherche dans les sources : service indisponible ou muet, Arrêter reste une annulation', async () => {
    Albert.DELAI_MS = 10;
    seTaire();
    await assert.rejects(Albert.vecteurs(['texte'], jamais()), { message: 'ce service d\'Albert n\'a pas répondu à temps' });
    await assert.rejects(Albert.vecteurs(['texte'], AbortSignal.abort()), { name: 'AbortError' });
    rendre(500, INDISPONIBLE);
    await assert.rejects(Albert.vecteurs(['texte'], jamais()), { message: 'ce service d\'Albert est indisponible' });
    rendre(500, { detail: 'oups' });
    await assert.rejects(Albert.vecteurs(['texte'], jamais()), { message: 'Erreur 500 : oups' });
});
