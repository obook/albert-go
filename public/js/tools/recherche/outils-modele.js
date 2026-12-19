/*
 * tools/recherche/outils-modele.js
 * Boucle d'appels d'outils : le modèle demande une recherche, une image,
 * un service de l'État ou un calcul, la page l'exécute et lui rend le résultat.
 *
 * Utilise Recherche (recherche.js), Services (services.js), OUTILS_LOCAUX (calcul.js) et Albert.
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Septembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

/* Appels d'outil enchaînés avant d'exiger une réponse rédigée. */
const TOURS_MAX = 2;

/**
 * Moteurs cochés qui peuvent répondre : sans clé, ou avec celle de l'utilisateur.
 *
 * @returns {string[]} Clés de Recherche.MOTEURS.
 */
function moteursActifs() {
    return reglages.fournisseurs.filter(id => Recherche.sansCle(id) || Boolean(reglages.cleRecherche));
}

/**
 * Mots cherchés d'un appel d'outil (argument q). Arguments mal écrits par le modèle : aucun mot.
 *
 * @param {Object} appel - Entrée de tool_calls.
 * @returns {string} Les mots, ou '' s'il n'y en a pas.
 */
function motsDemandes(appel) {
    try {
        return JSON.parse(appel.function.arguments || '{}').q || '';
    } catch (err) {
        return '';
    }
}

/**
 * Exécute un appel d'outil demandé par le modèle.
 *
 * Un échec de recherche est rendu au modèle en texte : il répond alors
 * sans les résultats, au lieu de voir la conversation s'arrêter.
 *
 * @param {Object} appel - Entrée de tool_calls renvoyée par le modèle.
 * @param {AbortSignal} signal - Pour annuler avec la question.
 * @param {Array<Object>} faites - Recherches { mots, moteur, sources }, complétées ici pour la trace sous la réponse.
 * @returns {Promise<string>} Contenu du message de rôle "tool".
 */
async function executerOutil(appel, signal, faites) {
    if (appel.function.name === 'image_commons') {
        return chercherImagesOutil(appel, signal, faites);
    }
    const local = OUTILS_LOCAUX[appel.function.name];
    if (local) {
        try {
            const ligne = await local.executer(JSON.parse(appel.function.arguments || '{}'), I18n.langue);
            /* Gardé avec les recherches, jusqu'à l'historique. */
            faites.push({ [appel.function.name]: ligne });
            return ligne;
        } catch (err) {
            /* Hors de faites : un échec n'est pas une lecture, et la réponse doit pouvoir le dire (sansTableur, app.js). */
            return err.pourModele ? err.message : t(appel.function.name + '.invalide');
        }
    }
    const mots = motsDemandes(appel);
    if (!mots) {
        return t('recherche.aucun-mot');
    }
    /* Un service de l'État se cherche et se cite comme une base du moteur. */
    const service = Services.TABLE[appel.function.name];
    const actifs = moteursActifs();
    etat(t('etat.recherche', { mots: mots }));
    try {
        const resultats = service
            ? await Recherche.chercherBase(service, mots, signal)
            : await Recherche.chercherPartout(actifs, reglages.cleRecherche, mots, signal);
        const numerotes = Recherche.numeroter(resultats, faites);
        /* Une page déjà citée garde son numéro : elle n'entre pas deux fois. */
        faites.push({
            mots: mots,
            /* Plusieurs moteurs : leurs clés séparées par des virgules. */
            moteur: service ? appel.function.name : actifs.join(','),
            sources: numerotes.filter(r => !r.connue).map(r => ({ numero: r.numero, titre: r.titre, url: r.url }))
        });
        return Recherche.formater(numerotes) || t('recherche.aucun-resultat');
    } catch (err) {
        /* Sinon le modèle répond de mémoire sans que rien ne le dise. */
        toast(t('recherche.impossible', { message: err.message }));
        return t('recherche.impossible-modele', { message: err.message });
    }
}

/**
 * Exécute l'outil image_commons : les vrais fichiers trouvés, pour que le
 * modèle cite un lien qui existe au lieu d'en inventer un.
 *
 * @param {Object} appel - Entrée de tool_calls.
 * @param {AbortSignal} signal - Pour annuler avec la question.
 * @param {Array<Object>} faites - Traces, complétées ici.
 * @returns {Promise<string>} Contenu du message de rôle "tool".
 */
async function chercherImagesOutil(appel, signal, faites) {
    const mots = motsDemandes(appel);
    if (!mots) {
        return t('recherche.aucun-mot');
    }
    etat(t('etat.images', { mots: mots }));
    try {
        const images = Recherche.garderNomsPropres(await Recherche.chercherImages(mots, signal), mots);
        faites.push({ image_commons: mots });
        return images.map((i) => '- ' + i.url + (i.desc ? ' : ' + i.desc : '')).join('\n') || t('images.aucune');
    } catch (err) {
        toast(t('recherche.impossible', { message: err.message }));
        return t('recherche.impossible-modele', { message: err.message });
    }
}

/**
 * Ajoute sous la réponse les tableaux rendus par l'outil calcul (bloc $$...$$
 * de sa ligne) et les graphiques de l'outil tableur (bloc Mermaid). Les modèles
 * les recopient mal : la page les affiche elle-même, à la place de leur version.
 *
 * @param {string} texte - Réponse du modèle.
 * @param {Array<Object>} faites - Appels d'outils de cette réponse.
 * @param {string} [avant] - Messages de la demande : un graphique qui s'y trouve déjà n'est pas une copie.
 * @returns {string} Réponse suivie des tableaux qu'elle ne contient pas déjà.
 */
function avecTableaux(texte, faites, avant = '') {
    const serre = s => s.replace(/\s+/g, '');
    const tableaux = faites.map(f => (/\$\$[\s\S]+\$\$/.exec(f.calcul || '') || [])[0])
        .filter(tableau => tableau && !serre(texte).includes(serre(tableau).slice(2, -2)));
    const graphiques = faites.map(f => (/```mermaid\n[\s\S]+\n```$/.exec(f.tableur || '') || [])[0]).filter(Boolean);
    /* Copie d'un graphique tracé ici : mêmes étiquettes, ou aucune. Les autres graphiques d'un document restent. */
    const axe = bloc => serre((/^\s*x-axis.*$/m.exec(bloc) || [''])[0]);
    const axes = new Set(graphiques.map(axe));
    /* Recopié à l'identique : il reste à sa place, et n'est pas ajouté une seconde fois. */
    const dejaLa = new Set(graphiques.filter(bloc => serre(texte).includes(serre(bloc))).map(serre));
    const copie = bloc => (!axe(bloc) || axes.has(axe(bloc))) && !serre(avant).includes(serre(bloc)) && !dejaLa.has(serre(bloc));
    const net = graphiques.length ? texte.replace(/```mermaid\s*\n\s*xychart-beta[\s\S]*?```\s*/g, bloc => (copie(bloc) ? '' : bloc)).trimEnd() : texte;
    return [net, ...new Set(tableaux), ...new Set(graphiques.filter(bloc => !dejaLa.has(serre(bloc))))].join('\n\n');
}

/** Textes des messages d'une demande, sans les images. */
const textesMessages = messages => messages.map(m => (typeof m.content === 'string' ? m.content : '')).join('\n');

/**
 * Ajoute à la consigne système le rappel que l'outil est disponible.
 *
 * Interrogé sur ses capacités, un modèle répond souvent qu'il ne sait pas
 * chercher, sans regarder les outils qu'on lui a passés.
 *
 * @param {Array<Object>} messages - Messages de la demande.
 * @param {boolean} cherche - true si l'outil de recherche fait partie des outils passés.
 * @returns {Array<Object>} Copie avec le rappel, sans toucher l'original.
 */
function avecRappel(messages, cherche) {
    const actifs = moteursActifs();
    const source = actifs.every(id => Recherche.sansCle(id))
        ? t('recherche.source-base', { nom: Recherche.noms(actifs) })
        : t('recherche.source-web');
    /* Sans ces rappels, une photo demandée partait en recherche web. */
    const internet = reglages.recherche && globeActif;
    /* Sans le mois, le modèle croit un fait récent à venir et répond de mémoire. Avec les services,
       même sans moteur coché : sinon Mistral cherchait les vacances de son année d'entraînement. */
    const mois = new Date().toLocaleDateString(I18n.langue, { month: 'long', year: 'numeric' });
    const rappel = [cherche ? t('recherche.rappel', { source: source }) : '',
        t(internet ? 'images.rappel' : 'images.absent'),
        internet ? t('services.rappel', { mois: mois }) : ''].filter(Boolean).join('\n');
    const suite = avecRappelsQuestion(messages);
    if (suite[0] && suite[0].role === 'system') {
        return [{ role: 'system', content: suite[0].content + '\n' + rappel }, ...suite.slice(1)];
    }
    return [{ role: 'system', content: rappel }, ...suite];
}

/**
 * Ajoute à la dernière question les rappels d'appeler la calculatrice, le calendrier et le tableur ouvert.
 *
 * Dans la consigne, ils ne suffisent pas : à partir de la troisième question, Medium imitait ses réponses
 * précédentes, qui ne montrent pas l'appel, et inventait les chiffres (0 appel sur 12, contre 12 sur 12
 * avec le rappel dans la question ; tool_choice n'y change rien). Mesuré le 19/12/2026.
 * Entre crochets et nommés comme des consignes : "Traduis ce texte" ne doit pas les traduire.
 *
 * @param {Array<Object>} messages - Messages de la demande.
 * @returns {Array<Object>} Copie avec les rappels, ou les messages tels quels.
 */
function avecRappelsQuestion(messages) {
    const rang = messages.findLastIndex(m => m.role === 'user');
    const tableur = reglages.tableur && typeof Tableur !== 'undefined' && Tableur.ouvertes.length > 0;
    const rappels = [reglages.calcul ? t('calcul.rappel') : '', reglages.calendrier ? t('calendrier.rappel') : '', tableur ? t('tableur.rappel') : ''].filter(Boolean);
    if (rang < 0 || !rappels.length) {
        return messages;
    }
    const question = messages[rang];
    const bloc = '[' + t('outils.rappels', { rappels: rappels.join('\n') }) + ']';
    /* Question avec une image : son contenu est une liste de parties. */
    const content = typeof question.content === 'string' ? question.content + '\n\n' + bloc : [...question.content, { type: 'text', text: bloc }];
    return messages.map((m, i) => (i === rang ? { ...m, content } : m));
}

/**
 * Remet la date et l'heure dans la consigne d'une demande repartie sans outil :
 * Calendrier actif, la consigne ne les porte pas (voir consigne, modules.js).
 *
 * @param {Array<Object>} messages - Messages de la demande.
 * @returns {Array<Object>} Copie avec la date, ou les messages tels quels.
 */
function avecDate(messages) {
    if (!reglages.calendrier || !messages[0] || messages[0].role !== 'system') {
        return messages;
    }
    const date = t('consigne.date', Calendrier.maintenant(I18n.langue));
    return [{ role: 'system', content: messages[0].content + '\n' + date }, ...messages.slice(1)];
}

/**
 * Envoie la demande à Albert avec les outils activés dans les réglages.
 *
 * Un modèle qui refuse le champ `tools` fait échouer le premier appel :
 * on repart alors sans outil plutôt que de perdre la question.
 *
 * Le premier tour impose la recherche (`tool_choice`), sinon les modèles
 * ouverts répondent de mémoire sans jamais appeler l'outil. Les tours
 * suivants laissent le modèle libre, pour qu'il rédige sa réponse.
 *
 * @param {Object} requete - Corps de la demande (model, messages...).
 * @param {AbortSignal} signal - Pour annuler avec la question.
 * @returns {Promise<Object>} Réponse d'Albert.repondre ; avec des outils, plus recherches
 *     et appels ({usage, duree} de chaque appel à Albert).
 */
async function repondreAvecOutils(requete, signal) {
    /* Internet autorisé dans Réglages et globe activé : recherche (si un
       moteur coché peut répondre), images Wikimedia et services de l'État. */
    const internet = reglages.recherche && globeActif;
    const cherche = internet && moteursActifs().length > 0;
    const outils = Object.keys(OUTILS_LOCAUX).filter(nom => reglages[nom] && (!OUTILS_LOCAUX[nom].disponible || OUTILS_LOCAUX[nom].disponible())).map(nom => OUTILS_LOCAUX[nom].outil());
    if (internet) {
        outils.unshift(Recherche.outilImages(), ...Services.outils());
    }
    if (cherche) {
        outils.unshift(Recherche.outil(moteursActifs()));
    }
    if (!outils.length) {
        return Albert.repondre(requete, signal);
    }
    const messages = [...requete.messages];
    /* Recherches faites, rendues avec la réponse pour la trace sous la bulle. */
    const faites = [];
    /* Extraits trouvés, pour le dernier tour. */
    const extraits = [];
    /* Chaque appel à Albert, son usage et sa durée : la mesure de la réponse les additionne. */
    const appelsAlbert = [];
    const demander = async (corps) => {
        const reponse = await Albert.repondre(corps, signal);
        appelsAlbert.push({ usage: reponse.usage, duree: reponse.duree });
        return reponse;
    };
    const rendre = (reponse) => ({
        ...reponse,
        texte: avecTableaux(Recherche.citations(reponse.texte), faites, textesMessages(requete.messages)),
        /* Texte du modèle seul : une suite de Composition le coupe et le recolle (poursuivreDocument, app.js). */
        brut: reponse.texte,
        messagesSansOutils: messagesSansOutils(),
        recherches: faites,
        appels: appelsAlbert
    });
    /* Demande sans outil ni message "tool" : gpt-oss rappellerait l'outil et ne rédigerait rien,
       et une API refuse des messages "tool" sans le champ tools. Les extraits repartent en texte ;
       sans recherche, pas de sources à citer, d'où un texte neutre. */
    const messagesSansOutils = () => {
        if (!extraits.length) {
            return requete.messages;
        }
        const consigne = faites.some(f => f.mots) ? 'recherche.resultats' : 'outils.resultats';
        return [...requete.messages, { role: 'user', content: t(consigne, { extraits: extraits.join('\n') }) }];
    };
    for (let tour = 0; tour < TOURS_MAX; tour++) {
        let reponse;
        try {
            reponse = await demander({
                ...requete,
                messages: avecRappel(messages, cherche),
                tools: outils,
                tool_choice: cherche && tour === 0 ? 'required' : 'auto'
            });
        } catch (err) {
            /* Repli sans outils pour un modèle qui les refuse. Réseau, relais, délai, arrêt, clé
               ou quota échoueraient pareil : l'erreur remonte telle quelle. */
            if (!err.status || [401, 403, 429, 502, 503, 504].includes(err.status)) {
                throw err;
            }
            if (cherche) {
                toast(t('toast.recherche-indisponible'));
            }
            /* Au premier tour, messages ne contient encore aucun appel d'outil. */
            const repli = tour === 0 ? avecDate(messages) : messagesSansOutils();
            if (tour === 0 && outils.some(o => o.function.name === 'tableur')) {
                /* Sans l'outil, le modèle n'a aucune ligne du tableur : il doit le dire, pas inventer. */
                repli.push({ role: 'user', content: t('tableur.indisponible') });
            }
            return rendre(await demander({ ...requete, messages: repli }));
        }
        const appels = (reponse.message && reponse.message.tool_calls) || [];
        if (!appels.length) {
            return rendre(reponse);
        }
        messages.push(reponse.message);
        for (const appel of appels) {
            const trouve = await executerOutil(appel, signal, faites);
            extraits.push(trouve);
            messages.push({ role: 'tool', tool_call_id: appel.id, content: trouve });
        }
        etat(t('etat.reflechit'));
    }
    /* Dernier tour : réponse rédigée sans outil. */
    return rendre(await demander({ ...requete, messages: messagesSansOutils() }));
}

/* Export pour les tests Node ; ignoré dans le navigateur. */
if (typeof module !== 'undefined') {
    module.exports = { avecRappel, avecTableaux, executerOutil, repondreAvecOutils };
}
