#!/usr/bin/env node
/*
 * outils/essais.js
 * Banc d'essai des consignes : pose les questions d'un fichier de
 * tests/essais/ à un modèle, avec la consigne de Discussion, et compte les
 * réponses qui contiennent ce qui est attendu et rien d'interdit.
 *
 * Lancement : node outils/essais.js detresse --modele openweight-medium --fois 3
 * Options : --adresse (API au format OpenAI, llm-proxy par défaut),
 *           --sortie (dossier des réponses, hors du dépôt par défaut).
 * Les réponses sont à relire : une expression trouvée ne juge pas le ton.
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');

const RACINE = path.join(__dirname, '..');

/** Questions posées en même temps : au-delà, Albert refuse plus souvent (429). */
const EN_PARALLELE = 4;

/** Essais d'un même appel refusé, et attente entre deux. */
const ESSAIS_MAX = 5;
const ATTENTE_MS = 15000;

/**
 * Défauts d'une réponse.
 *
 * @param {{attendu: string[], interdit: string[]}} cas - Expressions régulières, sans tenir compte de la casse.
 * @param {string} reponse - Texte du modèle.
 * @returns {string[]} Un défaut par ligne, liste vide si tout va.
 */
function verifier(cas, reponse) {
    const trouve = expression => new RegExp(expression, 'i').test(reponse);
    const defauts = cas.interdit.filter(trouve).map(e => 'interdit : ' + e);
    const manque = cas.attendu.map(trouve).every(vu => !vu) && cas.attendu.length > 0;
    return manque ? ['attendu : ' + cas.attendu.join(' | '), ...defauts] : defauts;
}

/**
 * Pose une question, en recommençant si l'API est saturée.
 *
 * @param {string} adresse - Base de l'API, avec /v1.
 * @param {Object} corps - Corps de la requête.
 * @returns {Promise<string>} Texte de la réponse.
 * @throws {Error} Si l'API refuse la demande ou reste saturée.
 */
async function demander(adresse, corps) {
    for (let essai = 1; ; essai++) {
        const res = await fetch(adresse + '/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(corps)
        });
        if (res.ok) {
            return (await res.json()).choices[0].message.content || '';
        }
        if (essai === ESSAIS_MAX || ![429, 502, 503, 504].includes(res.status)) {
            throw new Error('HTTP ' + res.status + ' : ' + (await res.text()).slice(0, 200));
        }
        await new Promise(suite => setTimeout(suite, ATTENTE_MS));
    }
}

/** Lance la mesure demandée en ligne de commande. */
async function lancer() {
    const { values: options, positionals } = parseArgs({
        allowPositionals: true,
        options: {
            modele: { type: 'string', default: 'openweight-medium' },
            fois: { type: 'string', default: '3' },
            adresse: { type: 'string', default: 'http://127.0.0.1:8080/v1' },
            sortie: { type: 'string', default: path.join(os.tmpdir(), 'albert-go-essais') }
        }
    });
    const jeu = positionals[0];
    const cas = JSON.parse(fs.readFileSync(path.join(RACINE, 'tests', 'essais', jeu + '.json'), 'utf8'));
    const consigne = fs.readFileSync(path.join(RACINE, 'public', 'prompts', 'fr', 'discuter.txt'), 'utf8');
    const essais = cas.flatMap(c => Array.from({ length: Number(options.fois) }, () => ({ cas: c })));
    const file = [...essais];
    await Promise.all(Array.from({ length: EN_PARALLELE }, async () => {
        for (let essai = file.shift(); essai; essai = file.shift()) {
            essai.reponse = await demander(options.adresse, {
                model: options.modele,
                temperature: 0.2,
                messages: [{ role: 'system', content: consigne }, { role: 'user', content: essai.cas.question }]
            });
            essai.defauts = verifier(essai.cas, essai.reponse);
        }
    }));
    for (const c of cas) {
        const faits = essais.filter(e => e.cas === c);
        const justes = faits.filter(e => !e.defauts.length).length;
        console.log(justes + '/' + faits.length + '  ' + c.nom + (justes < faits.length
            ? '  (' + [...new Set(faits.flatMap(e => e.defauts))].join(' ; ') + ')' : ''));
    }
    console.log(jeu + ', ' + options.modele + ' : ' + essais.filter(e => !e.defauts.length).length + ' sur ' + essais.length);
    fs.mkdirSync(options.sortie, { recursive: true });
    const fichier = path.join(options.sortie, jeu + '-' + options.modele + '-' + Date.now() + '.md');
    fs.writeFileSync(fichier, essais.map(e => '## ' + e.cas.nom + (e.defauts.length ? ' : ' + e.defauts.join(' ; ') : '')
        + '\n\n> ' + e.cas.question + '\n\n' + e.reponse).join('\n\n---\n\n'));
    console.log('Réponses : ' + fichier);
}

if (require.main === module) {
    lancer().catch((err) => {
        console.error(err.message);
        process.exitCode = 1;
    });
}

module.exports = { verifier };
