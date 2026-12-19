/*
 * albert/reponses.js
 * Lecture des réponses du modèle : variantes de Reformuler, langue de la réponse
 * pour la lecture à voix haute, trace de la calculatrice, schémas Mermaid à corriger,
 * liens écrits de mémoire.
 *
 * reponse.js affiche les réponses avec ces fonctions, lecture.js choisit la voix et
 * rendu/diagrammes.js fait corriger un schéma refusé.
 * Complète l'objet Albert d'albert.js, chargé avant lui.
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Novembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

Object.assign(Albert, {
    /* Mots outils les plus courants : de quoi reconnaître la langue d'une réponse de Chat. */
    MOTS_OUTILS: {
        fr: 'le la les des est et une un du de que qui dans pour pas vous nous je il au sur avec ce cette sont mais ou votre'.split(' '),
        en: 'the and is are of to in that it you for with this be was have not on will i would an my your'.split(' '),
        de: 'der die das und ist nicht ich sie mit zu den ein eine einen auf für es wir von dem'.split(' '),
        es: 'el la los las de que y es en un una por con para no se del al lo pero su como muy está'.split(' '),
        it: 'il di che è e la per un una non sono con del della gli le ho mi'.split(' '),
        pt: 'o a os as de que e é não um uma para com do da em no na você'.split(' '),
        nl: 'de het een en is van ik je niet dat op te zijn met voor wij u er'.split(' ')
    },

    /**
     * Demande au modèle de corriger un schéma Mermaid refusé.
     *
     * @param {string} modele - Alias du modèle.
     * @param {string} code - Code refusé.
     * @param {string} erreur - Message de Mermaid.
     * @returns {Object} Corps pour repondre.
     */
    demandeCorrectionMermaid(modele, code, erreur) {
        return {
            model: modele,
            temperature: 0,
            messages: [
                { role: 'system', content: t('mermaid.corriger') },
                { role: 'user', content: code + '\n\n' + erreur }
            ]
        };
    },

    /**
     * Code Mermaid d'une réponse, avec ou sans bloc ```mermaid autour.
     *
     * @param {string} texte - Réponse du modèle.
     * @returns {string} Code seul.
     */
    codeMermaid(texte) {
        const bloc = texte.match(/```[a-z]*\n([\s\S]*?)```/i);
        return (bloc ? bloc[1] : texte).trim();
    },

    /** Page d'accueil d'un site de l'État : domaine réservé, sans page précise à inventer. */
    ACCUEIL_ETAT: /^https?:\/\/([^/]+\.)?(gouv|service-public|education)\.fr\/?$/i,

    /**
     * Adresses http(s) d'un texte en Markdown, dans l'ordre.
     *
     * @param {string} texte - Texte où chercher.
     * @returns {string[]} Adresses, sans la ponctuation ni la parenthèse qui les ferment.
     */
    liens(texte) {
        return (texte.match(/https?:\/\/[^\s<>"`\]]+/gi) || []).map((brut) => {
            /* "[a](https://a.fr/x),[b](...)" : l'adresse s'arrête à la parenthèse qu'elle n'a pas ouverte. */
            let ouvertes = 0;
            let fin = 0;
            while (fin < brut.length && (brut[fin] !== ')' || ouvertes > 0)) {
                ouvertes += { '(': 1, ')': -1 }[brut[fin]] || 0;
                fin++;
            }
            return brut.slice(0, fin).replace(/[.,;:!?*_~|'\u2019]+$/, '');
        });
    },

    /** Texte où comparer des adresses : en minuscules, "%C3%89" lu "é". */
    texteLisible(texte) {
        return texte.replace(/(?:%[0-9a-f]{2})+/gi, (code) => {
            try {
                return decodeURIComponent(code);
            } catch (err) {
                /* Encodage coupé : comparé tel quel. */
                return code;
            }
        }).toLowerCase();
    },

    /**
     * Forme d'une adresse pour la comparer : sans protocole, www, ancre ni barre finale.
     *
     * @param {string} adresse - Adresse, avec ou sans protocole.
     * @returns {string}
     */
    formeLien(adresse) {
        return this.texteLisible(adresse).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/#.*$/, '').replace(/\/+$/, '');
    },

    /**
     * Indique si un texte contient une adresse entière, avec ou sans protocole : un annuaire ou
     * un utilisateur écrit souvent "www.lycee-x.fr".
     *
     * Recherche directe : une expression régulière des domaines prenait deux minutes sur une grosse source.
     *
     * @param {string} texte - Texte passé par texteLisible.
     * @param {string} forme - Adresse passée par formeLien.
     * @returns {boolean} false si elle n'y est que le début d'une autre adresse ou la fin d'un autre domaine.
     */
    contientAdresse(texte, forme) {
        for (let i = texte.indexOf(forme); i >= 0; i = texte.indexOf(forme, i + 1)) {
            const debut = texte.slice(Math.max(0, i - 4), i) === 'www.' ? i - 4 : i;
            const apres = texte.slice(i + forme.length, i + forme.length + 10).replace(/^\/+/, '');
            if (!/[a-z0-9.@-]/.test(texte[debut - 1] || '') && /^($|[\s<>"'`\])|*#\u2019]|[.,;:!?_~]+($|[^a-z0-9]))/.test(apres)) {
                return true;
            }
        }
        return false;
    },

    /**
     * Adresses d'une réponse que rien n'a fournies : le modèle les a écrites de mémoire.
     *
     * Le code est ignoré, comme les images de Commons, contrôlées à part (rendu/images.js),
     * et les pages d'accueil de l'État.
     *
     * @param {string} texte - Réponse en Markdown.
     * @param {string[]} connus - Textes qui font foi : consigne, sources, questions, résultats d'outils.
     * @returns {string[]} Adresses sans doublon, telles que le modèle les a écrites.
     */
    liensInconnus(texte, connus) {
        const prose = texte.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/`[^`\n]*`/g, ' ');
        const vus = new Map();
        for (const lien of this.liens(prose)) {
            const image = /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/i.test(lien);
            if (!image && !this.ACCUEIL_ETAT.test(lien) && !vus.has(this.formeLien(lien))) {
                vus.set(this.formeLien(lien), lien);
            }
        }
        if (!vus.size) {
            return [];
        }
        const textes = connus.map(c => this.texteLisible(c));
        for (const forme of [...vus.keys()]) {
            if (textes.some(x => this.contientAdresse(x, forme))) {
                vus.delete(forme);
            }
        }
        return [...vus.values()];
    },

    /**
     * Liens à signaler sous une réponse.
     *
     * Les réponses précédentes font foi, sauf pour les liens déjà signalés : répétés, ils
     * restent inventés, tant que l'utilisateur ou un outil ne les a pas donnés.
     *
     * @param {string} texte - Réponse en Markdown.
     * @param {Object[]} envoyes - Messages de la demande, résultats des outils compris.
     * @param {Object[]} conversation - Messages de la conversation, avec leurs traces (recherches).
     * @returns {string[]} Adresses, les nouvelles d'abord.
     */
    liensNonVerifies(texte, envoyes, conversation) {
        const texteDe = m => (typeof m.content === 'string' ? m.content : (m.content || []).map(p => p.text || '').join('\n'));
        const messages = [...envoyes, ...conversation];
        const surs = messages.filter(m => m.role !== 'assistant').map(texteDe);
        const reponses = messages.filter(m => m.role === 'assistant').map(texteDe);
        const signales = new Set(conversation.flatMap(m => m.recherches || []).flatMap(r => (r && r.liens) || []).map(l => this.formeLien(l)));
        return [...this.liensInconnus(texte, [...surs, ...reponses]),
            ...(signales.size ? this.liensInconnus(texte, surs).filter(l => signales.has(this.formeLien(l))) : [])];
    },

    /**
     * Sépare les variantes d'une réponse de Reformuler ("### Titre" puis le texte).
     *
     * @param {string} texte - Réponse du modèle.
     * @returns {?Array<{titre: string, texte: string}>} Les variantes, ou null
     *     si la réponse n'en contient pas au moins deux (on l'affiche alors d'un bloc).
     */
    decouperVariantes(texte) {
        const variantes = [];
        for (const bloc of texte.split(/^###[ \t]+/m).slice(1)) {
            const fin = bloc.indexOf('\n');
            const titre = (fin < 0 ? bloc : bloc.slice(0, fin)).trim();
            const corps = fin < 0 ? '' : bloc.slice(fin + 1).trim();
            if (titre && corps) {
                variantes.push({ titre: titre, texte: corps });
            }
        }
        if (variantes.length < 2) {
            return null;
        }
        return variantes;
    },

    /**
     * Ligne de l'outil calcul lisible sous la réponse : un tableau de
     * variations garde sa lecture, sans la consigne au modèle ni le LaTeX,
     * déjà affiché sous la réponse.
     *
     * @param {string} ligne - Ligne rendue au modèle, gardée dans les appels d'outils.
     * @returns {string} Texte de la note sous la calculatrice.
     */
    traceCalcul(ligne) {
        const debut = ligne.indexOf('$$');
        if (debut < 0) {
            return ligne;
        }
        /* Format de calcul.tableau : la lecture, la consigne au modèle sur la dernière ligne, puis le tableau. */
        let lecture = ligne.slice(0, debut).trimEnd().split('\n').slice(0, -1).join('\n').replace(/\\infty/g, '∞');
        /* Du plus intérieur vers l'extérieur : \frac{\sqrt{3}}{3}. */
        for (let avant = ''; avant !== lecture;) {
            avant = lecture;
            lecture = lecture.replace(/\\sqrt\{([^{}]*)\}/g, '√$1').replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2');
        }
        return lecture;
    },

    /**
     * Langue d'une réponse, pour la lire avec la bonne voix : par l'écriture,
     * sinon par ses mots outils. Dans le doute, la langue de l'interface.
     *
     * @param {string} texte - Réponse en Markdown ; le code ne compte pas.
     * @param {string} defaut - Langue de l'interface.
     * @returns {string} Code de langue ("es", "ru"...).
     */
    langueDuTexte(texte, defaut) {
        const prose = texte.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
        const lettres = (prose.match(/\p{L}/gu) || []).length;
        if (!lettres) {
            return defaut;
        }
        const part = motif => (prose.match(motif) || []).length / lettres;
        /* Des kana : japonais, même au milieu des idéogrammes. */
        if (part(/[\u3040-\u30ff]/g) > 0.1) {
            return 'ja';
        }
        for (const [code, motif] of [['zh', /\p{Script=Han}/gu], ['ru', /\p{Script=Cyrillic}/gu], ['ar', /\p{Script=Arabic}/gu]]) {
            if (part(motif) > 0.3) {
                return code;
            }
        }
        const mots = prose.toLowerCase().match(/\p{L}+/gu);
        const score = code => mots.filter(m => this.MOTS_OUTILS[code].includes(m)).length;
        let meilleure = defaut;
        for (const code of Object.keys(this.MOTS_OUTILS)) {
            if (score(code) > score(meilleure)) {
                meilleure = code;
            }
        }
        return score(meilleure) >= 2 ? meilleure : defaut;
    }
});
