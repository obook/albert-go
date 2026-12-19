#!/usr/bin/env node
/*
 * outils/essais.js
 * Banc d'essai des consignes : pose les questions d'un fichier de
 * tests/essais/ à un modèle, avec la consigne de Discussion (et celle
 * de Composition pour squelette), et compte les réponses qui contiennent ce
 * qui est attendu et rien d'interdit.
 *
 * Lancement : node outils/essais.js detresse --modele openweight-medium --fois 3
 * Options : --adresse (API au format OpenAI, llm-proxy par défaut),
 *           --sortie (dossier des réponses, hors du dépôt par défaut),
 *           --essais et --attente (appel refusé : essais en tout, pause en ms).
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

/** Consignes de public/prompts/fr/ d'un jeu, dans l'ordre où la page les joint ; discuter.txt seul pour les autres. */
const CONSIGNES = { squelette: ['discuter.txt', 'projet.txt'] };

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
 * Pose une question, en recommençant si l'API est saturée ou injoignable.
 *
 * @param {Object} options - { adresse, essais, attente }.
 * @param {Object} corps - Corps de la requête.
 * @returns {Promise<string>} Texte de la réponse.
 * @throws {Error} Si l'API refuse la demande ou échoue à chaque essai.
 */
async function demander(options, corps) {
    for (let essai = 1; ; essai++) {
        let erreur;
        let definitive = false;
        try {
            const res = await fetch(options.adresse + '/chat/completions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(corps)
            });
            if (res.ok) {
                return (await res.json()).choices[0].message.content || '';
            }
            erreur = new Error('HTTP ' + res.status + ' : ' + (await res.text()).slice(0, 200));
            definitive = ![429, 502, 503, 504].includes(res.status);
        } catch (err) {
            erreur = err;
        }
        if (definitive || essai >= options.essais) {
            throw erreur;
        }
        await new Promise(suite => setTimeout(suite, options.attente));
    }
}

/**
 * Nombre entier d'une option, au moins 1.
 *
 * @param {Object} valeurs - Options de la ligne de commande.
 * @param {string} nom - Option à lire.
 * @returns {number} Sa valeur.
 * @throws {Error} Si ce n'est pas un entier d'au moins 1.
 */
function entier(valeurs, nom) {
    const nombre = Number(valeurs[nom]);
    if (!Number.isInteger(nombre) || nombre < 1) {
        throw new Error('--' + nom + ' attend un entier, 1 au moins : ' + valeurs[nom]);
    }
    return nombre;
}

/** Lance la mesure demandée en ligne de commande. */
async function lancer() {
    const { values: valeurs, positionals } = parseArgs({
        allowPositionals: true,
        options: {
            modele: { type: 'string', default: 'openweight-medium' },
            fois: { type: 'string', default: '3' },
            adresse: { type: 'string', default: 'http://127.0.0.1:8080/v1' },
            essais: { type: 'string', default: '5' },
            attente: { type: 'string', default: '15000' },
            sortie: { type: 'string', default: path.join(os.tmpdir(), 'albert-go-essais') }
        }
    });
    const options = { ...valeurs, fois: entier(valeurs, 'fois'), essais: entier(valeurs, 'essais'), attente: entier(valeurs, 'attente') };
    const dossier = path.join(RACINE, 'tests', 'essais');
    const jeux = fs.readdirSync(dossier).map(f => path.basename(f, '.json'));
    const jeu = positionals[0];
    if (!jeux.includes(jeu)) {
        throw new Error('Jeu inconnu, au choix : ' + jeux.join(', '));
    }
    const cas = JSON.parse(fs.readFileSync(path.join(dossier, jeu + '.json'), 'utf8'));
    const consigne = (CONSIGNES[jeu] || ['discuter.txt'])
        .map(nom => fs.readFileSync(path.join(RACINE, 'public', 'prompts', 'fr', nom), 'utf8')).join('\n\n');
    const essais = cas.flatMap(c => Array.from({ length: options.fois }, () => ({ cas: c })));
    const file = [...essais];
    await Promise.all(Array.from({ length: EN_PARALLELE }, async () => {
        for (let essai = file.shift(); essai; essai = file.shift()) {
            try {
                essai.reponse = await demander(options, {
                    model: options.modele,
                    temperature: 0.2,
                    messages: [{ role: 'system', content: consigne }, { role: 'user', content: essai.cas.question }]
                });
                essai.defauts = verifier(essai.cas, essai.reponse);
            } catch (err) {
                /* Les autres réponses restent utiles : l'échec compte comme un défaut. */
                essai.reponse = '';
                essai.defauts = ['appel impossible : ' + err.message];
            }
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
    const fichier = path.join(options.sortie, jeu + '-' + options.modele.replaceAll('/', '_') + '-' + Date.now() + '.md');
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
