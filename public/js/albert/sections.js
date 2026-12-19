/*
 * albert/sections.js
 * Document de l'Imprimerie découpé en sections, remplacées ou ajoutées une à une.
 *
 * Une section va d'un titre ## au titre # ou ## suivant. Albert n'en rend qu'une, la page
 * la remet à sa place : le reste du document ne change pas d'un caractère. Une réponse
 * douteuse donne null, et le document reste tel quel.
 * Complète l'objet Albert d'albert.js, chargé avant lui.
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

Object.assign(Albert, {
    /** Points entre parenthèses dans un titre : "(4 points)", "(4,5 pts)", "(3 marks)". */
    POINTS_TITRE: /\s*\([^()]*\d[^()]*\b(?:points?|pts?|marks?|puntos?|punkten?|punkt)\b[^()]*\)/i,

    /** Nombre de points écrit dans un titre ou en tête du document. */
    NOMBRE_POINTS: /(\d+(?:[.,]\d+)?)\s*(?:points?|pts?|marks?|puntos?|punkten?|punkt)\b/i,

    /** Début de la ligne d'une section vide (prompts/<langue>/projet.txt), écrit comme le rend texteSimple. */
    A_REMPLIR: /^(?:a remplir|to fill in|por completar|auszufullen) ?:/,

    /** Corrigé, dans les quatre langues. L'accent compte : "corrige les fautes" n'en demande pas un. */
    MOT_CORRIGE: /(?:^|[^\p{L}])(?:corrigés?|answer key|correcci(?:ó|o)n|soluci(?:ó|o)n(?:es)?|solucionario|(?:muster)?lösung(?:en)?)(?!\p{L})/iu,

    /**
     * Texte sans accents ni majuscules, aux espaces simples, pour comparer deux noms.
     *
     * @param {string} texte - Nom de section ou demande.
     * @returns {string} Texte à comparer.
     */
    texteSimple(texte) {
        return texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
    },

    /**
     * Nom d'une section : son titre sans ses points.
     *
     * @param {string} titre - Titre, sans ses #.
     * @returns {string} "Exercice 1" pour "Exercice 1 (4 points)".
     */
    nomSection(titre) {
        return titre.replace(this.POINTS_TITRE, '').trim() || titre;
    },

    /**
     * Titres # et ## d'un document, hors blocs de code.
     *
     * @param {string} texte - Document en Markdown.
     * @returns {{niveau: number, titre: string, debut: number}[]} Titres, avec leur position dans le texte.
     */
    titresDocument(texte) {
        const titres = [];
        let bloc = false;
        let debut = 0;
        for (const ligne of texte.split('\n')) {
            const titre = /^ {0,3}(##?)\s+(.*?\S)(?:\s+#+)?\s*$/.exec(ligne);
            if (/^\s*(```|~~~)/.test(ligne)) {
                bloc = !bloc;
            } else if (titre && !bloc) {
                titres.push({ niveau: titre[1].length, titre: titre[2], debut: debut });
            }
            debut += ligne.length + 1;
        }
        return titres;
    },

    /**
     * Découpe un document par ses titres ##.
     *
     * @param {string} texte - Document en Markdown.
     * @returns {{rang: number, titre: string, nom: string, partie: string, vide: boolean, debut: number, fin: number}[]}
     *     Sections dans l'ordre. partie : titre # qui les précède ("Corrigé"), '' sous le titre du document.
     *     vide : section encore "À remplir". debut et fin : positions dans le texte.
     */
    sectionsDocument(texte) {
        const sections = [];
        let partie = '';
        this.titresDocument(texte).forEach((titre, i, titres) => {
            if (titre.niveau === 1) {
                /* Seul un # placé avant tout autre titre est le titre du document. */
                partie = i ? titre.titre : '';
                return;
            }
            const fin = i + 1 < titres.length ? titres[i + 1].debut : texte.length;
            sections.push({
                rang: sections.length,
                titre: titre.titre,
                nom: this.nomSection(titre.titre),
                partie: partie,
                vide: this.A_REMPLIR.test(this.texteSimple(this.corpsSection(texte.slice(titre.debut, fin)).split('\n')[0])),
                debut: titre.debut,
                fin: fin
            });
        });
        return sections;
    },

    /**
     * Contenu d'une section, sans sa ligne de titre.
     *
     * @param {string} section - Section, titre compris.
     * @returns {string} Contenu, '' si la section n'a que son titre.
     */
    corpsSection(section) {
        return section.trim().split('\n').slice(1).join('\n').trim();
    },

    /**
     * Réponse d'Albert sans le bloc de code où il met parfois tout son texte.
     *
     * @param {string} reponse - Réponse d'Albert.
     * @returns {string} Markdown à placer dans le document ; '' si un bloc de code reste ouvert, il avalerait la suite.
     */
    reponseNue(reponse) {
        const texte = reponse.trim();
        const enveloppe = /^(?:```|~~~)(?:markdown|md)?\s*\n(#{1,3} [\s\S]*)\n(?:```|~~~)$/.exec(texte);
        const nue = enveloppe ? enveloppe[1].trim() : texte;
        return (nue.match(/^\s*(?:```|~~~)/gm) || []).length % 2 ? '' : nue;
    },

    /**
     * Section à garder dans une réponse d'Albert, qui peut rendre plus que demandé.
     *
     * @param {Object[]} sections - Sections du document.
     * @param {number} rang - Rang de la section visée.
     * @param {Object[]} rendues - Sections de la réponse, une au moins.
     * @returns {?Object} Section rendue, null si ce n'est pas la bonne.
     */
    sectionRendue(sections, rang, rendues) {
        const visee = sections[rang];
        const nom = this.texteSimple(visee.nom);
        const estAutre = autre => sections.some(s => s.rang !== rang && this.texteSimple(s.nom) === autre);
        const candidates = rendues.filter((s) => {
            const rendu = this.texteSimple(s.nom);
            /* "Exercice 2 : Dilution" reste l'exercice 2 ; "Exercice 20" et un "Exercice 2 bis" du document, non. */
            return rendu === nom
                || (rendu.startsWith(nom) && !/^[\p{L}\p{N}]/u.test(rendu.slice(nom.length)) && !estAutre(rendu));
        });
        if (candidates.length) {
            const memePartie = candidates.filter(s => s.partie === visee.partie);
            /* Document entier rendu avec deux sections du même nom : le rang départage. */
            return memePartie.find(s => s.rang === rang) || memePartie[0] || candidates[0];
        }
        /* Une seule section, d'un nom nouveau : son titre a changé à la demande. */
        return rendues.length === 1 && !estAutre(this.texteSimple(rendues[0].nom)) ? rendues[0] : null;
    },

    /**
     * Remplace une section du document par celle qu'Albert a rendue.
     *
     * @param {string} texte - Document en Markdown.
     * @param {number} rang - Rang de la section visée.
     * @param {string} reponse - Réponse d'Albert.
     * @returns {?string} Document, le reste inchangé ; null si la réponse n'a pas cette section.
     */
    remplacerSection(texte, rang, reponse) {
        const sections = this.sectionsDocument(texte);
        const visee = sections[rang];
        const recue = this.reponseNue(reponse);
        const rendues = this.sectionsDocument(recue);
        if (!visee) {
            return null;
        }
        const ancienne = texte.slice(visee.debut, visee.fin);
        let nouvelle;
        if (rendues.length) {
            const rendue = this.sectionRendue(sections, rang, rendues);
            nouvelle = rendue ? recue.slice(rendue.debut, rendue.fin).trim() : '';
        } else {
            /* Réponse sans titre ## : celui d'origine, à la place d'un éventuel # ou ### du même nom. */
            const titre = /^#{1,6}\s+(.*)/.exec(recue);
            const repete = titre && this.texteSimple(this.nomSection(titre[1])) === this.texteSimple(visee.nom);
            const corps = repete ? this.corpsSection(recue) : recue;
            /* Un # restant ouvrirait une nouvelle partie au milieu du document. */
            nouvelle = this.titresDocument(corps).length ? '' : ancienne.split('\n')[0] + '\n\n' + corps;
        }
        if (!this.corpsSection(nouvelle)) {
            return null;
        }
        const separation = ancienne.slice(ancienne.trimEnd().length);
        return texte.slice(0, visee.debut) + nouvelle + separation + texte.slice(visee.fin);
    },

    /**
     * Ajoute à la fin du document ce qu'Albert a rendu : corrigé, annexe.
     *
     * @param {string} texte - Document en Markdown.
     * @param {string} reponse - Réponse d'Albert.
     * @returns {?string} Document complété ; null si la réponse est vide ou recopie le document.
     */
    ajouterSection(texte, reponse) {
        let ajout = this.reponseNue(reponse);
        const premiereLigne = ajout.split('\n')[0].trim();
        if (premiereLigne === texte.trim().split('\n')[0].trim()) {
            return null;
        }
        const titre = /^#\s+(.*)/.exec(premiereLigne);
        if (titre && this.titresDocument(texte).some(t => t.niveau === 1
            && this.texteSimple(t.titre) === this.texteSimple(titre[1]))) {
            ajout = this.corpsSection(ajout);
        }
        return ajout ? texte.trimEnd() + '\n\n' + ajout : null;
    },

    /**
     * Section nommée au début d'une demande : "Exercice 2 : plus simple".
     *
     * @param {string} question - Demande de l'utilisateur.
     * @param {Object[]} sections - Sections du document (sectionsDocument).
     * @returns {?number} Rang de la première section de ce nom, null sans nom suivi de deux points.
     */
    sectionNommee(question, sections) {
        const demande = this.texteSimple(question);
        const nommee = sections.find((s) => {
            const nom = this.texteSimple(s.nom);
            return demande.startsWith(nom) && /^ ?:/.test(demande.slice(nom.length));
        });
        return nommee ? nommee.rang : null;
    },

    /**
     * Demande d'un corrigé, pour un document qui n'en a pas encore.
     *
     * @param {string} question - Demande de l'utilisateur.
     * @param {string} texte - Document en cours.
     * @returns {boolean} true si le corrigé est à ajouter.
     */
    demandeCorrige(question, texte) {
        return this.MOT_CORRIGE.test(question) && !this.titresDocument(texte).some(s => this.MOT_CORRIGE.test(s.titre));
    },

    /**
     * Compte les points d'un sujet : ceux de ses titres ##, corrigé exclu, et le total annoncé en tête.
     *
     * @param {string} texte - Document en Markdown.
     * @returns {?{somme: number, annonce: ?number}} null si aucun titre n'a de points ; annonce : null sans total écrit.
     */
    pointsDocument(texte) {
        const lire = (ligne) => {
            const trouve = this.NOMBRE_POINTS.exec(ligne);
            return trouve ? Number(trouve[1].replace(',', '.')) : null;
        };
        const sections = this.sectionsDocument(texte);
        /* Le corrigé reprend les points du sujet : sous un titre # Corrigé, ou dans un titre ## qui commence par ce mot. */
        const points = sections.filter(s => !this.MOT_CORRIGE.test(s.partie) && !/^(?:corrigé|answer key|lösung|musterlösung|corrección)/i.test(s.titre)).map(s => lire(s.titre)).filter(n => n !== null);
        if (!points.length) {
            return null;
        }
        /* Au centième : 1,2 + 2,4 ne fait pas tout à fait 3,6 en JavaScript. */
        const somme = Math.round(points.reduce((total, n) => total + n, 0) * 100) / 100;
        return { somme: somme, annonce: lire(texte.slice(0, sections[0].debut)) };
    },

    /**
     * Nom d'une section, avec sa partie : deux sections s'appellent "Exercice 1" quand il y a un corrigé.
     *
     * @param {Object} section - Section du document.
     * @returns {string} "Exercice 1" ou "Corrigé - Exercice 1".
     */
    nomComplet(section) {
        return (section.partie ? section.partie + ' - ' : '') + section.nom;
    },

    /**
     * Demande gardée avec la version, précédée du nom de sa section.
     *
     * @param {string} question - Demande de l'utilisateur.
     * @param {Object} section - Section visée.
     * @returns {string} "Exercice 2 : plus simple", sans répéter un nom déjà écrit.
     */
    demandeSection(question, section) {
        if (this.sectionNommee(question, [section]) !== null) {
            return question;
        }
        return this.nomComplet(section) + ' : ' + question;
    },

    /**
     * Rappel qui suit une demande : ce qu'Albert doit rendre.
     *
     * @param {string} texte - Document en cours.
     * @param {?number|string} cible - Rang de la section visée, 'fin' pour un ajout, null pour tout le document.
     * @returns {string} Phrase à mettre après la demande.
     */
    rappelCible(texte, cible) {
        if (cible === null) {
            return t('demande.document-entier');
        }
        if (cible === 'fin') {
            return t('demande.ajout');
        }
        const { titre, partie, vide } = this.sectionsDocument(texte)[cible];
        /* Rédigée, elle le reste ; vide, elle ne se remplit que si la demande donne de quoi l'écrire. */
        return t(vide ? 'demande.section-vide' : 'demande.section', { titre: titre, partie: partie && t('demande.section-partie', { partie: partie }) });
    }
});
